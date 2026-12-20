import Decimal from 'decimal.js';
import { addHours, format } from 'date-fns';

/**
 * Engine murni modul Operasional Kantor (FPB).
 *
 * Semua fungsi di sini bebas I/O, React, Next, dan Prisma. Nominal/qty memakai
 * `decimal.js`; tanggal memakai `date-fns` dan pasangan integer periode WIB.
 */

/** Offset zona waktu WIB (Asia/Jakarta) terhadap UTC. */
export const WIB_OFFSET_HOURS = 7;

/** Kode branch tetap yang selalu muncul pada nomor dokumen. */
export const OPERATIONAL_BRANCH_CODE = 'ATI-SBY';

export type MaterialRequestKind = 'MATERIAL_UTAMA' | 'MATERIAL_BANTU' | 'NON_PROJECT';

export const MATERIAL_REQUEST_TYPE_CODES: Readonly<Record<MaterialRequestKind, string>> =
  Object.freeze({
    MATERIAL_UTAMA: 'FPB-P',
    MATERIAL_BANTU: 'FPB-MB',
    NON_PROJECT: 'FPB-NP',
  });

/**
 * Mengubah tanggal menjadi pasangan periode kalender WIB.
 * Ditambahkan offset 7 jam lalu dibaca dengan getter UTC agar hasil tidak
 * bergantung pada zona waktu mesin server.
 */
export function wibPeriodParts(date: Date): { periodYear: number; periodMonth: number } {
  const shifted = addHours(date, WIB_OFFSET_HOURS);

  return {
    periodYear: shifted.getUTCFullYear(),
    periodMonth: shifted.getUTCMonth() + 1,
  };
}

/** Segmen bulan-tahun nomor dokumen, mis. `01-22` atau `12-26`. */
export function formatDocumentPeriod(periodYear: number, periodMonth: number): string {
  if (
    !Number.isInteger(periodYear) ||
    !Number.isInteger(periodMonth) ||
    periodMonth < 1 ||
    periodMonth > 12
  ) {
    throw new RangeError('Periode dokumen tidak valid.');
  }

  return format(new Date(periodYear, periodMonth - 1, 1), 'MM-yy');
}

/**
 * Membersihkan satu segmen nomor dokumen: huruf besar, tanpa aksen, dan hanya
 * huruf/angka yang dipisahkan tanda hubung. Contoh: `PT. Maju Jaya` → `PT-MAJU-JAYA`.
 */
export function normalizeDocumentSegment(value: string): string {
  const normalized = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');

  return normalized === '' ? 'TANPA-KODE' : normalized;
}

export interface MaterialRequestNumberInput {
  /** Nomor urut global FPB, dimulai dari 1. */
  sequence: number;
  type: MaterialRequestKind;
  /** Segmen utama: kode proyek untuk seluruh tipe FPB. */
  subjectCode: string;
  /**
   * Segmen tambahan setelah kode proyek. Dipakai FPB-NP untuk nama ADMIN,
   * sehingga nomornya menjadi `.../FPB-NP/{kode proyek}/{nama admin}/...`.
   */
  secondarySubjectCode?: string;
  periodYear: number;
  periodMonth: number;
  branch?: string;
}

/**
 * Menyusun nomor FPB:
 * `{urut 4 digit}/{FPB-P|FPB-MB|FPB-NP}/{kode proyek}[/{nama admin}]/{branch}/{MM-yy}`.
 */
export function buildMaterialRequestNumber(input: MaterialRequestNumberInput): string {
  const sequence = Math.trunc(input.sequence);

  if (!Number.isFinite(sequence) || sequence < 1) {
    throw new RangeError('Nomor urut dokumen minimal 1.');
  }

  const typeCode = MATERIAL_REQUEST_TYPE_CODES[input.type];

  if (!typeCode) {
    throw new RangeError('Jenis FPB tidak dikenal.');
  }

  const subjectSegments = [normalizeDocumentSegment(input.subjectCode)];

  if (input.secondarySubjectCode?.trim()) {
    subjectSegments.push(normalizeDocumentSegment(input.secondarySubjectCode));
  }

  return [
    String(sequence).padStart(4, '0'),
    typeCode,
    ...subjectSegments,
    normalizeDocumentSegment(input.branch ?? OPERATIONAL_BRANCH_CODE),
    formatDocumentPeriod(input.periodYear, input.periodMonth),
  ].join('/');
}

/** Sisa qty yang masih boleh diminta; tidak pernah negatif. */
export function remainingBudgetQty(
  budgetQty: Decimal.Value,
  usedQty: Decimal.Value = 0,
): Decimal {
  const remaining = new Decimal(budgetQty).minus(new Decimal(usedQty));

  return remaining.isNegative() ? new Decimal(0) : remaining;
}

/** Apakah qty yang diminta positif dan tidak melebihi sisa yang tersedia. */
export function isQtyWithinRemaining(
  requestedQty: Decimal.Value,
  remainingQty: Decimal.Value,
): boolean {
  const requested = new Decimal(requestedQty);

  return requested.gt(0) && requested.lte(new Decimal(remainingQty));
}

/** Penjumlahan qty/nominal yang tetap presisi. */
export function sumDecimal(values: readonly Decimal.Value[]): Decimal {
  return values.reduce<Decimal>((total, value) => total.plus(new Decimal(value)), new Decimal(0));
}
