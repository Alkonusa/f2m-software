import { format } from 'date-fns';
import { Workbook, type Worksheet } from 'exceljs';

import { FINANCE_BILLING_STATUS_LABELS } from '../../lib/roles';
import {
  collectFinanceBillings,
  type FinanceBillingDatasetDTO,
} from '../services';

/**
 * Laporan Excel halaman Finance → Semua Tagihan.
 *
 * Sumber data sama dengan tabel layar (`collectFinanceBillings`), sehingga
 * nominal identik dan tetap presisi desimal. Dua sheet: rincian tagihan dan
 * ringkasan per proyek.
 */
export interface FinanceBillingExcelReport {
  fileName: string;
  buffer: Buffer;
  generatedAt: string;
}

const BILLING_SHEET_NAME = 'Semua Tagihan';
const PROJECT_SHEET_NAME = 'Ringkasan per Proyek';
const MONEY_FORMAT = '#,##0.00;[Red]-#,##0.00';

interface TableColumn {
  header: string;
  key: string;
  width: number;
  money?: boolean;
}

const BILLING_COLUMNS: TableColumn[] = [
  { header: 'No. Invoice', key: 'invoiceNumber', width: 20 },
  { header: 'Proyek', key: 'project', width: 34 },
  { header: 'Kontrak', key: 'contractName', width: 28 },
  { header: 'Periode', key: 'period', width: 12 },
  { header: 'Tanggal Ajukan', key: 'submittedDate', width: 14 },
  { header: 'Jatuh Tempo', key: 'dueDate', width: 14 },
  { header: 'Tanggal Bayar', key: 'paidDate', width: 14 },
  { header: 'Nominal', key: 'amountNetto', width: 18, money: true },
  { header: 'Progres Ditagih (%)', key: 'billedProgressPct', width: 16 },
  { header: 'Status', key: 'status', width: 12 },
  { header: 'Hari ke Jatuh Tempo', key: 'daysUntilDue', width: 16 },
  { header: 'Catatan', key: 'notes', width: 28 },
];

const PROJECT_COLUMNS: TableColumn[] = [
  { header: 'Proyek', key: 'project', width: 38 },
  { header: 'Jumlah Tagihan', key: 'count', width: 14 },
  { header: 'Belum Dibayar', key: 'notPaidCount', width: 14 },
  { header: 'Total Nilai', key: 'totalAmount', width: 18, money: true },
  { header: 'Sudah Dibayar', key: 'paidAmount', width: 18, money: true },
  { header: 'Outstanding', key: 'outstandingAmount', width: 18, money: true },
  { header: 'Overdue (jumlah)', key: 'overdueCount', width: 14 },
  { header: 'Nominal Overdue', key: 'overdueAmount', width: 18, money: true },
];

function addKpiRow(sheet: Worksheet, label: string, value: string): void {
  const row = sheet.addRow([label, value]);
  row.getCell(1).font = { bold: true, color: { argb: 'FF334155' } };
  row.getCell(2).numFmt = MONEY_FORMAT;
  row.getCell(2).font = { bold: true, color: { argb: 'FF0F172A' } };
}

function styleHeaderRow(row: ReturnType<Worksheet['addRow']>): void {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } } };
  });
}

function setupSheet(
  sheet: Worksheet,
  columns: TableColumn[],
  titleText: string,
  generatedAt: Date,
  today: string,
  kpiRows: Array<[string, string]>,
): number {
  sheet.columns = columns.map((column) => ({
    header: column.header,
    key: column.key,
    width: column.width,
  }));

  const title = sheet.addRow([titleText]);
  title.font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
  sheet.addRow([
    `Dibuat: ${format(generatedAt, 'dd MMM yyyy HH:mm')} • Tanggal acuan: ${today} (WIB)`,
  ]).font = { italic: true, color: { argb: 'FF64748B' } };
  sheet.addRow([]);

  for (const [label, value] of kpiRows) {
    addKpiRow(sheet, label, value);
  }

  sheet.addRow([]);
  const headerRow = sheet.addRow(columns.map((column) => column.header));
  styleHeaderRow(headerRow);

  return headerRow.number;
}

function buildBillingSheet(
  workbook: Workbook,
  dataset: FinanceBillingDatasetDTO,
  generatedAt: Date,
): void {
  const sheet = workbook.addWorksheet(BILLING_SHEET_NAME);
  const headerRowNumber = setupSheet(
    sheet,
    BILLING_COLUMNS,
    'Laporan Semua Tagihan Lintas Proyek',
    generatedAt,
    dataset.today,
    [
      ['Total Nilai Tagihan', dataset.kpis.totalAmount],
      ['Sudah Dibayar', dataset.kpis.paidAmount],
      ['Outstanding', dataset.kpis.outstandingAmount],
      ['Nominal Overdue', dataset.kpis.overdueAmount],
    ],
  );

  for (const row of dataset.rows) {
    const dataRow = sheet.addRow({
      invoiceNumber: row.invoiceNumber,
      project: `${row.projectCode} — ${row.projectName}`,
      contractName: row.contractName,
      period: `${row.periodMonth}/${row.periodYear}`,
      submittedDate: row.submittedDate || '—',
      dueDate: row.dueDate || '—',
      paidDate: row.paidDate ?? '—',
      amountNetto: Number(row.amountNetto),
      billedProgressPct: row.billedProgressPct ?? '—',
      status: FINANCE_BILLING_STATUS_LABELS[row.displayStatus] ?? row.displayStatus,
      daysUntilDue: row.daysUntilDue ?? '—',
      notes: row.notes ?? '',
    });

    for (const column of BILLING_COLUMNS) {
      if (column.money) {
        dataRow.getCell(column.key).numFmt = MONEY_FORMAT;
      }
    }
  }

  sheet.views = [{ state: 'frozen', ySplit: headerRowNumber }];
}

function buildProjectSheet(
  workbook: Workbook,
  dataset: FinanceBillingDatasetDTO,
  generatedAt: Date,
): void {
  const sheet = workbook.addWorksheet(PROJECT_SHEET_NAME);
  const headerRowNumber = setupSheet(
    sheet,
    PROJECT_COLUMNS,
    'Ringkasan Tagihan per Proyek',
    generatedAt,
    dataset.today,
    [
      ['Total Nilai Tagihan', dataset.kpis.totalAmount],
      ['Sudah Dibayar', dataset.kpis.paidAmount],
      ['Outstanding', dataset.kpis.outstandingAmount],
      ['Nominal Overdue', dataset.kpis.overdueAmount],
    ],
  );

  for (const summary of dataset.projectSummaries) {
    const dataRow = sheet.addRow({
      project: `${summary.projectCode} — ${summary.projectName}`,
      count: summary.count,
      notPaidCount: summary.notPaidCount,
      totalAmount: Number(summary.totalAmount),
      paidAmount: Number(summary.paidAmount),
      outstandingAmount: Number(summary.outstandingAmount),
      overdueCount: summary.overdueCount,
      overdueAmount: Number(summary.overdueAmount),
    });

    for (const column of PROJECT_COLUMNS) {
      if (column.money) {
        dataRow.getCell(column.key).numFmt = MONEY_FORMAT;
      }
    }
  }

  sheet.views = [{ state: 'frozen', ySplit: headerRowNumber }];
}

export async function buildFinanceBillingExcelReport(
  userId: string,
  input: unknown,
): Promise<FinanceBillingExcelReport> {
  const dataset = await collectFinanceBillings(userId, input);
  const generatedAt = new Date();

  const workbook = new Workbook();
  workbook.creator = 'F2M Schedule MOS & Cash Flow';
  workbook.created = generatedAt;

  buildBillingSheet(workbook, dataset, generatedAt);
  buildProjectSheet(workbook, dataset, generatedAt);

  const buffer = await workbook.xlsx.writeBuffer();

  return {
    fileName: `F2M_Semua_Tagihan_${format(generatedAt, 'yyyyMMdd_HHmm')}.xlsx`,
    buffer: Buffer.from(buffer),
    generatedAt: generatedAt.toISOString(),
  };
}
