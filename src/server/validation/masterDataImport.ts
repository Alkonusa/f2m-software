import { Workbook } from 'exceljs';

import { ValidationError } from '../errors';
import { MATERIAL_CATEGORIES, SUPPLIER_CATEGORIES } from './masterData';

export const MASTER_IMPORT_MAX_ROWS = 500;
export const MASTER_IMPORT_MAX_BYTES = 5 * 1024 * 1024;

export type MasterImportEntity = 'supplier' | 'material' | 'subcontractor';

export interface ImportColumn {
  header: string;
  label: string;
  required: boolean;
  example: string;
  note?: string;
}

export interface MasterImportRowError {
  row: number;
  column?: string;
  message: string;
}

export interface MasterImportResult {
  entity: MasterImportEntity;
  imported: number;
  total: number;
  errors: MasterImportRowError[];
}

export const SUPPLIER_IMPORT_COLUMNS: ImportColumn[] = [
  { header: 'nama', label: 'Nama Supplier', required: true, example: 'PT Sumber Makmur' },
  { header: 'kategori', label: 'Kategori', required: true, example: 'MATERIAL', note: 'MATERIAL | JASA | ALAT | LAINNYA' },
  { header: 'kontak_pic', label: 'Kontak PIC', required: true, example: 'Budi Santoso' },
  { header: 'telepon', label: 'Telepon', required: true, example: '081234567890' },
  { header: 'email', label: 'Email', required: false, example: 'budi@sumbermakmur.co.id' },
  { header: 'alamat', label: 'Alamat', required: true, example: 'Jl. Industri No. 10' },
  { header: 'kota', label: 'Kota', required: true, example: 'Bekasi' },
  { header: 'npwp', label: 'NPWP', required: false, example: '01.234.567.8-901.000' },
  { header: 'nama_bank', label: 'Nama Bank', required: true, example: 'BCA' },
  { header: 'nomor_rekening', label: 'Nomor Rekening', required: true, example: '1234567890' },
  { header: 'nama_pemilik_rekening', label: 'Nama Pemilik Rekening', required: true, example: 'PT Sumber Makmur' },
  { header: 'termin_pembayaran_hari', label: 'Termin Pembayaran (Hari)', required: true, example: '30' },
  { header: 'aktif', label: 'Aktif', required: false, example: 'TRUE', note: 'TRUE/FALSE, YA/TIDAK, 1/0 (default: TRUE)' },
  { header: 'catatan', label: 'Catatan', required: false, example: 'Vendor utama besi' },
];

export const MATERIAL_IMPORT_COLUMNS: ImportColumn[] = [
  { header: 'nama', label: 'Nama Material', required: true, example: 'Besi Beton D10' },
  { header: 'kategori', label: 'Kategori', required: true, example: 'UTAMA', note: 'UTAMA | BANTU' },
  { header: 'satuan', label: 'Satuan', required: true, example: 'batang' },
];

export const SUBCONTRACTOR_IMPORT_COLUMNS: ImportColumn[] = [
  { header: 'nama', label: 'Nama Subkon', required: true, example: 'CV Karya Pondasi' },
  { header: 'lingkup_pekerjaan', label: 'Lingkup Pekerjaan', required: true, example: 'Pekerjaan pondasi bored pile' },
  { header: 'kontak_pic', label: 'Kontak PIC', required: true, example: 'Andi Wijaya' },
  { header: 'telepon', label: 'Telepon', required: true, example: '081298765432' },
  { header: 'email', label: 'Email', required: false, example: 'andi@karyapondasi.co.id' },
  { header: 'alamat', label: 'Alamat', required: true, example: 'Jl. Raya Cikarang No. 5' },
  { header: 'kota', label: 'Kota', required: true, example: 'Bekasi' },
  { header: 'npwp', label: 'NPWP', required: false, example: '02.345.678.9-012.000' },
  { header: 'nib', label: 'NIB', required: false, example: '1234567890123' },
  { header: 'nama_bank', label: 'Nama Bank', required: true, example: 'Mandiri' },
  { header: 'nomor_rekening', label: 'Nomor Rekening', required: true, example: '1400012345678' },
  { header: 'nama_pemilik_rekening', label: 'Nama Pemilik Rekening', required: true, example: 'CV Karya Pondasi' },
  { header: 'termin_pembayaran_hari', label: 'Termin Pembayaran (Hari)', required: true, example: '30' },
  { header: 'aktif', label: 'Aktif', required: false, example: 'TRUE', note: 'TRUE/FALSE, YA/TIDAK, 1/0 (default: TRUE)' },
  { header: 'catatan', label: 'Catatan', required: false, example: 'Subkon spesialis pondasi' },
];

export function importColumnsFor(entity: MasterImportEntity): ImportColumn[] {
  switch (entity) {
    case 'supplier':
      return SUPPLIER_IMPORT_COLUMNS;
    case 'material':
      return MATERIAL_IMPORT_COLUMNS;
    case 'subcontractor':
      return SUBCONTRACTOR_IMPORT_COLUMNS;
  }
}

export function importEntityLabel(entity: MasterImportEntity): string {
  switch (entity) {
    case 'supplier':
      return 'Supplier';
    case 'material':
      return 'Material';
    case 'subcontractor':
      return 'Subkon';
  }
}

export function normalizeImportHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^\uFEFF/, '')
    .replace(/[()\[\]./]/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if ('text' in record && typeof record.text === 'string') return record.text;
    if ('result' in record && record.result !== undefined && record.result !== null) {
      return String(record.result);
    }
    if ('richText' in record && Array.isArray(record.richText)) {
      return record.richText
        .map((part) => (typeof part === 'object' && part && 'text' in part ? String((part as { text?: unknown }).text ?? '') : ''))
        .join('');
    }
  }
  return String(value);
}

export function normalizeCell(value: unknown): string {
  return cellText(value).replace(/\s+/g, ' ').trim();
}

export function parseBooleanCell(value: string, fallback: boolean): { value: boolean; error?: string } {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return { value: fallback };
  if (['true', '1', 'ya', 'y', 'yes', 'aktif'].includes(normalized)) return { value: true };
  if (['false', '0', 'tidak', 't', 'no', 'nonaktif', 'non-aktif'].includes(normalized)) return { value: false };
  return { value: fallback, error: 'Nilai harus TRUE/FALSE, YA/TIDAK, atau 1/0.' };
}

export function parseIntegerCell(value: string, fallback: number): { value: number; error?: string } {
  const normalized = value.trim();
  if (!normalized) return { value: fallback };
  if (!/^-?\d+(\.0+)?$/.test(normalized)) {
    return { value: fallback, error: 'Nilai harus berupa angka bulat.' };
  }
  return { value: Number.parseInt(normalized, 10) };
}

export function normalizeEnumCell(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]+/g, '_');
}

function isRowEmpty(values: string[]): boolean {
  return values.every((value) => value.trim() === '');
}

export async function readImportRows(
  buffer: Buffer,
  fileName: string,
): Promise<Record<string, string>[]> {
  if (buffer.length === 0) {
    throw new ValidationError('File impor kosong.');
  }
  if (buffer.length > MASTER_IMPORT_MAX_BYTES) {
    throw new ValidationError(`Ukuran file maksimal ${Math.floor(MASTER_IMPORT_MAX_BYTES / (1024 * 1024))} MB.`);
  }

  const lower = fileName.toLowerCase();
  const workbook = new Workbook();

  if (lower.endsWith('.xlsx')) {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  } else if (lower.endsWith('.csv')) {
    // exceljs csv.read expects a stream/buffer; Node Buffer works at runtime.
    const stream = ReadableFromBuffer(buffer);
    await workbook.csv.read(stream);
  } else {
    throw new ValidationError('Format file tidak didukung. Gunakan file .xlsx atau .csv.');
  }

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new ValidationError('File tidak memiliki lembar data.');
  }

  const headerRow = worksheet.getRow(1);
  const headers: Array<{ index: number; key: string }> = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const key = normalizeImportHeader(normalizeCell(cell.value));
    if (key) headers.push({ index: colNumber, key });
  });

  if (headers.length === 0) {
    throw new ValidationError('Baris header tidak ditemukan. Gunakan template impor yang disediakan.');
  }

  const rows: Record<string, string>[] = [];
  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const values = headers.map((header) => normalizeCell(row.getCell(header.index).value));
    if (isRowEmpty(values)) return;
    const record: Record<string, string> = { __row: String(rowNumber) };
    headers.forEach((header, position) => {
      record[header.key] = values[position] ?? '';
    });
    rows.push(record);
  });

  if (rows.length === 0) {
    throw new ValidationError('Tidak ada baris data pada file impor.');
  }
  if (rows.length > MASTER_IMPORT_MAX_ROWS) {
    throw new ValidationError(`Maksimal ${MASTER_IMPORT_MAX_ROWS} baris data per impor. File ini berisi ${rows.length} baris.`);
  }

  return rows;
}

function ReadableFromBuffer(buffer: Buffer) {
  // Lazy import to avoid bundling issues in edge; this runs in node runtime route.
  const { Readable } = require('stream') as typeof import('stream');
  return Readable.from([buffer]);
}

export async function buildImportTemplateWorkbook(
  entity: MasterImportEntity,
): Promise<Buffer> {
  const columns = importColumnsFor(entity);
  const workbook = new Workbook();
  workbook.creator = 'F2M MOS Cash Flow';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Template');
  sheet.columns = columns.map((column) => ({
    header: column.label,
    key: column.header,
    width: Math.max(18, column.label.length + 4, column.example.length + 2),
  }));

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  headerRow.alignment = { vertical: 'middle' };

  const example = sheet.addRow(Object.fromEntries(columns.map((column) => [column.header, column.example])));
  example.font = { color: { argb: 'FF475569' }, italic: true };

  // Keterangan kolom (baris catatan)
  const noteSheet = workbook.addWorksheet('Petunjuk');
  noteSheet.columns = [
    { header: 'Kolom', key: 'header', width: 28 },
    { header: 'Wajib', key: 'required', width: 10 },
    { header: 'Keterangan', key: 'note', width: 60 },
  ];
  noteSheet.getRow(1).font = { bold: true };
  for (const column of columns) {
    noteSheet.addRow({
      header: column.header,
      required: column.required ? 'Wajib' : 'Opsional',
      note: column.note ?? (column.required ? 'Wajib diisi.' : 'Boleh dikosongkan.'),
    });
  }
  noteSheet.addRow({ header: 'kode', required: 'Otomatis', note: 'Kode dibuat otomatis oleh sistem (SUP/MAT/SUB-0001). Jangan diisi.' });

  const out = await workbook.xlsx.writeBuffer();
  return Buffer.from(out);
}

export function validateImportHeaders(
  rows: Record<string, string>[],
  columns: ImportColumn[],
): MasterImportRowError[] {
  const keys = new Set(Object.keys(rows[0] ?? {}).filter((key) => key !== '__row'));
  const required = columns.filter((column) => column.required).map((column) => column.header);
  const missing = required.filter((header) => !keys.has(header));
  if (missing.length === 0) return [];
  return [
    {
      row: 1,
      message: `Kolom wajib tidak ditemukan: ${missing.join(', ')}. Gunakan template impor yang disediakan.`,
    },
  ];
}

export function isAllowedImportFileName(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith('.xlsx') || lower.endsWith('.csv');
}

export function supplierCategoryValues(): string[] {
  return [...SUPPLIER_CATEGORIES];
}

export function materialCategoryValues(): string[] {
  return [...MATERIAL_CATEGORIES];
}
