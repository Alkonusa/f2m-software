import { PrismaClient, type SystemRole } from '@prisma/client';
import Decimal from 'decimal.js';
import { Workbook, type Worksheet } from 'exceljs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { buildProjectExcelReport } from '../src/server/export/projectExcelExporter';
import { computeProjectCashFlow } from '../src/server/services';

const prisma = new PrismaClient();
const PROJECT_CODE = 'F2M-FMR-001';

interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

const checks: CheckResult[] = [];

function record(name: string, passed: boolean, detail: string): void {
  checks.push({ name, passed, detail });
  console.log(`${passed ? '[LULUS]' : '[GAGAL]'} ${name} - ${detail}`);
}

function cellText(worksheet: Worksheet, rowNumber: number, column: number): string {
  const value = worksheet.getCell(rowNumber, column).value;

  if (value === null || value === undefined) {
    return '';
  }

  if (typeof value === 'object' && 'richText' in value) {
    return value.richText.map((part) => part.text).join('');
  }

  return String(value);
}

function findRow(worksheet: Worksheet, predicate: (text: string) => boolean): number | null {
  for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    if (predicate(cellText(worksheet, rowNumber, 1).trim())) {
      return rowNumber;
    }
  }

  return null;
}

function toMoney(value: unknown): number {
  if (typeof value === 'number') {
    return value;
  }

  if (value === null || value === undefined) {
    return Number.NaN;
  }

  return Number(value);
}

async function main(): Promise<void> {
  console.log('Verifikasi Gelombang 4 - Export Excel (.xlsx)');
  console.log('---------------------------------------------');

  const project = await prisma.project.findUnique({ where: { code: PROJECT_CODE } });

  if (!project) {
    record('Proyek demo', false, `${PROJECT_CODE} tidak ditemukan (jalankan prisma db seed)`);
    process.exitCode = 1;
    return;
  }

  const cashFlow = await computeProjectCashFlow(project.id);
  const demoUsers: Array<{ username: string; role: SystemRole }> = [
    { username: 'admin', role: 'ADMIN' },
    { username: 'direksi', role: 'DIREKSI' },
    { username: 'pic', role: 'PIC_PROYEK' },
    { username: 'pm', role: 'PM_PROYEK' },
    { username: 'purchasing', role: 'PURCHASING' },
    { username: 'keuangan', role: 'KEUANGAN' },
  ];

  let adminReport: Awaited<ReturnType<typeof buildProjectExcelReport>> | null = null;

  for (const demo of demoUsers) {
    const user = await prisma.user.findUnique({ where: { username: demo.username } });

    if (!user) {
      record(`Export ${demo.role}`, false, `akun ${demo.username} tidak ditemukan`);
      continue;
    }

    try {
      const report = await buildProjectExcelReport(user.id, project.id, {
        generatedBy: user.name,
      });

      if (demo.role === 'ADMIN') {
        adminReport = report;
      }

      record(
        `Export ${demo.role}`,
        report.buffer.byteLength > 10_000 && report.fileName.endsWith('.xlsx'),
        `${report.fileName} (${report.buffer.byteLength} byte)`,
      );
    } catch (error) {
      record(
        `Export ${demo.role}`,
        false,
        error instanceof Error ? error.message : 'gagal tanpa pesan',
      );
    }
  }

  if (!adminReport) {
    record('Workbook ADMIN', false, 'laporan ADMIN tidak terbentuk');
    process.exitCode = 1;
    return;
  }

  const outputPath = path.join(tmpdir(), adminReport.fileName);

  await writeFile(outputPath, adminReport.buffer);
  console.log(`File contoh: ${outputPath}`);

  const workbook = new Workbook();
  await workbook.xlsx.load(adminReport.buffer as unknown as ArrayBuffer);

  const sheetNames = workbook.worksheets.map((worksheet) => worksheet.name);
  const expectedSheets = ['Ringkasan & Kontrak', 'Schedule MOS & Pengadaan', 'Matriks Cash Flow'];

  record(
    'Struktur 3 sheet',
    sheetNames.length === 3 && expectedSheets.every((name, index) => sheetNames[index] === name),
    sheetNames.join(' | '),
  );

  const summary = workbook.getWorksheet('Ringkasan & Kontrak');
  const procurementSheet = workbook.getWorksheet('Schedule MOS & Pengadaan');
  const cashFlowSheet = workbook.getWorksheet('Matriks Cash Flow');

  if (!summary || !procurementSheet || !cashFlowSheet) {
    record('Sheet wajib', false, 'salah satu sheet tidak ditemukan');
    process.exitCode = 1;
    return;
  }

  const codeRow = findRow(summary, (text) => text === 'Kode Proyek');
  const closingRow = findRow(summary, (text) => text === 'Saldo Kas Akhir');
  const cqRow = findRow(summary, (text) => text.startsWith('Rekonsiliasi Cash Out'));

  record(
    'Ringkasan - identitas & KPI',
    codeRow !== null &&
      cellText(summary, codeRow, 3) === project.code &&
      closingRow !== null &&
      toMoney(summary.getCell(closingRow, 4).value) ===
        new Decimal(cashFlow.totals.closingCashBalance).toNumber(),
    `saldo akhir sel Excel = ${toMoney(closingRow === null ? null : summary.getCell(closingRow, 4).value)} vs service = ${new Decimal(
      cashFlow.totals.closingCashBalance,
    ).toNumber()}`,
  );

  record(
    'Ringkasan - status CQ',
    cqRow !== null && cellText(summary, cqRow, 4).includes('CQ = 0'),
    cqRow === null ? 'baris CQ tidak ditemukan' : cellText(summary, cqRow, 4),
  );

  const grandTotalRow = findRow(procurementSheet, (text) => text === 'TOTAL SELURUH DIVISI');

  record(
    'Pengadaan - total PB & PO',
    grandTotalRow !== null &&
      toMoney(procurementSheet.getCell(grandTotalRow, 6).value) ===
        new Decimal(cashFlow.procurement.totalPbBudgetValue).toNumber() &&
      toMoney(procurementSheet.getCell(grandTotalRow, 12).value) ===
        new Decimal(cashFlow.procurement.totalPoValue).toNumber(),
    grandTotalRow === null
      ? 'baris total tidak ditemukan'
      : `PB=${toMoney(procurementSheet.getCell(grandTotalRow, 6).value)}, PO=${toMoney(
          procurementSheet.getCell(grandTotalRow, 12).value,
        )}`,
  );

  const milestoneColumns = ['Target MOS', 'Max Approval', 'Max PO', 'DP Due', 'Giro', 'Pelunasan Due'];
  const procurementHeaderRow = findRow(procurementSheet, (text) => text === 'No');
  const headerTexts = milestoneColumns.map((label) => {
    if (procurementHeaderRow === null) {
      return false;
    }

    for (let column = 1; column <= procurementSheet.columnCount; column += 1) {
      if (cellText(procurementSheet, procurementHeaderRow, column) === label) {
        return true;
      }
    }

    return false;
  });

  record(
    'Pengadaan - 5 milestone + target MOS',
    procurementHeaderRow !== null && headerTexts.every(Boolean),
    milestoneColumns.join(', '),
  );

  const cashFlowHeaderRow = findRow(cashFlowSheet, (text) => text === 'Komponen');
  const totalColumn = cashFlow.months.length + 2;

  record(
    'Cash flow - header bulanan',
    cashFlowHeaderRow !== null &&
      cellText(cashFlowSheet, cashFlowHeaderRow, totalColumn) === 'Total' &&
      cellText(cashFlowSheet, cashFlowHeaderRow, 2).length > 0,
    `${cashFlow.months.length} bulan, kolom total = ${totalColumn}`,
  );

  const cumulativeRow = findRow(cashFlowSheet, (text) => text === 'CUMULATIVE CASH BALANCE');

  record(
    'Cash flow - cumulative balance',
    cumulativeRow !== null &&
      toMoney(cashFlowSheet.getCell(cumulativeRow, totalColumn).value) ===
        new Decimal(cashFlow.totals.closingCashBalance).toNumber(),
    cumulativeRow === null
      ? 'baris cumulative tidak ditemukan'
      : `closing=${toMoney(cashFlowSheet.getCell(cumulativeRow, totalColumn).value)}`,
  );

  const validationTotalRow = findRow(cashFlowSheet, (text) => text === 'TOTAL');

  record(
    'Cash flow - validasi CQ = 0',
    validationTotalRow !== null &&
      toMoney(cashFlowSheet.getCell(validationTotalRow, 13).value) === 0 &&
      cellText(cashFlowSheet, validationTotalRow, 17).includes('CQ = 0'),
    validationTotalRow === null
      ? 'baris validasi tidak ditemukan'
      : `selisih=${toMoney(cashFlowSheet.getCell(validationTotalRow, 13).value)}, status=${cellText(
          cashFlowSheet,
          validationTotalRow,
          17,
        )}`,
  );

  const balanced = cashFlow.reconciliation.isBalanced && new Decimal(cashFlow.reconciliation.totalVariance).isZero();

  record(
    'Service - rekonsiliasi zero tolerance',
    balanced,
    `isBalanced=${cashFlow.reconciliation.isBalanced}, variance=${cashFlow.reconciliation.totalVariance}`,
  );

  const failed = checks.filter((check) => !check.passed);
  console.log('---------------------------------------------');
  console.log(`${checks.length - failed.length}/${checks.length} pemeriksaan lulus.`);

  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
