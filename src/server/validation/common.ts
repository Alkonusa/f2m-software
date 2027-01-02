import Decimal from 'decimal.js';
import { isValid, parseISO } from 'date-fns';
import { z } from 'zod';

import { normalizeFormNumber, validateFormNumber } from '@/core/engine/documentNumber';

export const SYSTEM_ROLES = [
  'ADMIN',
  'DIREKSI',
  'ESTIMATOR',
  'PIC_PROYEK',
  'QS',
  'PM_PROYEK',
  'PURCHASING',
  'KEUANGAN',
  'ACCOUNTING',
  'ADMIN_PROYEK',
] as const;
export const PROJECT_STATUSES = ['PERENCANAAN', 'AKTIF', 'DITUNDA', 'SELESAI', 'ARSIP'] as const;
export const CONTRACT_TYPES = ['UTAMA', 'ADDENDUM'] as const;

export const idString = z
  .string()
  .trim()
  .min(1, 'ID wajib diisi.')
  .max(64, 'ID tidak valid.');

export const periodYearSchema = z
  .number()
  .int('Tahun harus bilangan bulat.')
  .min(1900, 'Tahun tidak valid.')
  .max(9999, 'Tahun tidak valid.');

export const periodMonthSchema = z
  .number()
  .int('Bulan harus bilangan bulat.')
  .min(1, 'Bulan harus 1–12.')
  .max(12, 'Bulan harus 1–12.');

export const dayCountSchema = z
  .number()
  .int('Jumlah hari harus bilangan bulat.')
  .min(0, 'Jumlah hari tidak boleh negatif.')
  .max(3650, 'Jumlah hari terlalu besar.');

/** Nominal Rupiah wajib dikirim sebagai string (maks. 2 desimal, non-negatif). */
export const moneyString = (label = 'Nominal') =>
  z
    .string()
    .trim()
    .regex(/^\d{1,15}(\.\d{1,2})?$/u, `${label} harus berupa angka Rupiah valid (maks. 2 desimal).`);

/** Persentase 0–100 sebagai string (maks. 4 desimal). */
export const percentageString = (label = 'Persentase') =>
  z
    .string()
    .trim()
    .regex(/^\d{1,3}(\.\d{1,4})?$/u, `${label} harus berupa angka 0–100 (maks. 4 desimal).`)
    .refine((value) => {
      const parsed = new Decimal(value);
      return parsed.gte(0) && parsed.lte(100);
    }, `${label} harus berada di antara 0 dan 100.`);

/** Tanggal `YYYY-MM-DD` yang benar-benar valid. */
export const isoDateString = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/u, 'Tanggal harus berformat YYYY-MM-DD.')
  .refine((value) => isValid(parseISO(value)), 'Tanggal tidak valid.');

export const optionalText = (max: number, label = 'Teks') =>
  z.string().trim().max(max, `${label} maksimal ${max} karakter.`);

/** Teks wajib diisi (tidak boleh kosong/null bila dikirim). */
export const requiredText = (max: number, label = 'Teks') =>
  z
    .string()
    .trim()
    .min(1, `${label} wajib diisi.`)
    .max(max, `${label} maksimal ${max} karakter.`);

/**
 * Nomor formulir kertas yang diinput manual (FPB/TTM/FPMP).
 * Dinormalisasi lalu divalidasi; keunikan per proyek ditegakkan di service/database.
 */
export const formNumberSchema = z
  .string()
  .transform(normalizeFormNumber)
  .superRefine((value, ctx) => {
    const message = validateFormNumber(value);
    if (message) {
      ctx.addIssue({ code: 'custom', message });
    }
  });

export function isNonEmptyObject(value: Record<string, unknown>): boolean {
  return Object.values(value).some((entry) => entry !== undefined);
}

export const periodWithinRange = (
  startYear: number,
  startMonth: number,
  endYear: number,
  endMonth: number,
): { startIndex: number; endIndex: number } => ({
  startIndex: startYear * 12 + startMonth,
  endIndex: endYear * 12 + endMonth,
});
