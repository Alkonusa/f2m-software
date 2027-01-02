import { format } from 'date-fns';
import { Workbook, type Worksheet } from 'exceljs';

import { buildProjectAdminReportData } from '../services/projectAdminService';

/**
 * Export Excel BKK modul Admin Proyek.
 * Satu sheet per perusahaan; di dalam sheet baris dikelompokkan per proyek.
 * Kolom: PRY (kode proyek), Tgl, Uraian, Debet, Kredit, Saldo.
 */
export interface ProjectAdminExcelReport {
  fileName: string;
  buffer: Buffer;
  generatedAt: string;
}

const MONEY_FORMAT = '#,##0.00;[Red]-#,##0.00';
const COLUMNS = [
  { header: 'PRY', key: 'pry', width: 16 },
  { header: 'Tgl', key: 'date', width: 14 },
  { header: 'Uraian', key: 'description', width: 44 },
  { header: 'Debet', key: 'debit', width: 18 },
  { header: 'Kredit', key: 'credit', width: 18 },
  { header: 'Saldo', key: 'balance', width: 18 },
] as const;

function sanitizeSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw.replace(/[\\/?*[\]:]/g, ' ').trim() || 'Tanpa Perusahaan';
  let name = cleaned.slice(0, 31);
  if (!used.has(name)) {
    used.add(name);
    return name;
  }
  let counter = 2;
  while (used.has(`${name.slice(0, 28)} (${counter})`)) {
    counter += 1;
  }
  name = `${name.slice(0, 28)} (${counter})`;
  used.add(name);
  return name;
}

function styleHeaderRow(row: ReturnType<Worksheet['addRow']>): void {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
}

function addCompanySheet(
  workbook: Workbook,
  company: string,
  projects: Awaited<ReturnType<typeof buildProjectAdminReportData>>,
  generatedAt: Date,
  periodLabel: string,
  usedNames: Set<string>,
): void {
  const sheet = workbook.addWorksheet(sanitizeSheetName(company, usedNames));
  sheet.columns = COLUMNS.map((column) => ({ header: column.header, key: column.key, width: column.width }));

  const title = sheet.addRow([`BKK — ${company}`]);
  title.font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
  const subtitle = sheet.addRow([
    `Dibuat: ${format(generatedAt, 'dd MMM yyyy HH:mm')}${periodLabel ? ` • Periode: ${periodLabel}` : ''}`,
  ]);
  subtitle.font = { italic: true, color: { argb: 'FF64748B' } };
  sheet.addRow([]);

  const headerRow = sheet.addRow(COLUMNS.map((column) => column.header));
  styleHeaderRow(headerRow);

  for (const { project, card } of projects) {
    const groupRow = sheet.addRow([project.code, '', `${project.code} — ${project.name}`, '', '', '']);
    groupRow.font = { bold: true, color: { argb: 'FF0F172A' } };
    groupRow.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    });

    for (const row of card.rows) {
      const added = sheet.addRow([
        project.code,
        row.date ?? '',
        row.description,
        Number(row.debit),
        Number(row.credit),
        Number(row.balance),
      ]);
      for (const key of ['debit', 'credit', 'balance'] as const) {
        added.getCell(key).numFmt = MONEY_FORMAT;
      }
    }
    sheet.addRow([]);
  }
}

export async function buildProjectAdminExcelReport(
  userId: string,
  query: { projectId?: string; from?: string; to?: string },
): Promise<ProjectAdminExcelReport> {
  const generatedAt = new Date();
  const data = await buildProjectAdminReportData(userId, query);
  const workbook = new Workbook();
  workbook.creator = 'F2M — Project Cash Flow Management';
  workbook.created = generatedAt;

  const byCompany = new Map<string, typeof data>();
  for (const entry of data) {
    const company = entry.project.companyName?.trim() || 'Tanpa Perusahaan';
    const list = byCompany.get(company) ?? [];
    list.push(entry);
    byCompany.set(company, list);
  }

  const usedNames = new Set<string>();
  const periodLabel =
    query.from || query.to ? `${query.from ?? '…'} s.d. ${query.to ?? '…'}` : '';

  for (const [company, projects] of byCompany) {
    addCompanySheet(workbook, company, projects, generatedAt, periodLabel, usedNames);
  }

  if (byCompany.size === 0) {
    const sheet = workbook.addWorksheet('Tanpa Perusahaan');
    sheet.addRow(['Tidak ada data proyek yang dapat diexport.']);
  }

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const stamp = format(generatedAt, 'yyyyMMdd-HHmm');
  return {
    fileName: `bkk-admin-proyek-${stamp}.xlsx`,
    buffer,
    generatedAt: generatedAt.toISOString(),
  };
}
