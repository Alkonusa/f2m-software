import Decimal from 'decimal.js';
import { z } from 'zod';

import { idString, optionalText } from './common';

/**
 * Validasi modul Estimasi Budget Proyek.
 *
 * Nominal dikirim sebagai string desimal (bukan float) agar presisi Rupiah
 * tetap terjaga dari browser sampai database.
 */

export const MAX_ESTIMATION_HEADERS = 50;
export const MAX_ESTIMATION_ITEMS_PER_HEADER = 500;

const decimalInput = (label: string, maxDecimals: number) =>
  z
    .union([z.string(), z.number()])
    .transform((value) => String(value).trim())
    .refine((value) => value !== '', `${label} wajib diisi dan minimal 1.`)
    .refine(
      (value) => /^\d{1,15}(\.\d+)?$/.test(value),
      `${label} harus berupa angka non-negatif.`,
    )
    .refine(
      (value) => new Decimal(value).greaterThanOrEqualTo(1),
      `${label} wajib diisi dan minimal 1.`,
    )
    .refine(
      (value) => new Decimal(value).decimalPlaces() <= maxDecimals,
      `${label} maksimal ${maxDecimals} desimal.`,
    );

export const estimationItemInputSchema = z.object({
  /** Diisi untuk baris yang sudah tersimpan; kosong berarti baris baru. */
  id: idString.optional(),
  materialMasterId: idString,
  specification: optionalText(200, 'Spesifikasi').nullish(),
  deskripsiTarikan: optionalText(500, 'Deskripsi tarikan').optional().default(''),
  qty: decimalInput('QTY', 4),
  uom: z.string().trim().min(1, 'UOM wajib diisi.').max(16, 'UOM maksimal 16 karakter.'),
  hargaSatuan: decimalInput('Harga satuan', 2),
});

export type EstimationItemInput = z.infer<typeof estimationItemInputSchema>;

function uniqueItemIds(items: EstimationItemInput[], ctx: z.RefinementCtx): void {
  const seen = new Set<string>();

  items.forEach((item, index) => {
    if (!item.id) {
      return;
    }

    if (seen.has(item.id)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Baris item yang sama dikirim lebih dari sekali.',
        path: [index, 'id'],
      });
    }

    seen.add(item.id);
  });
}

export const estimationItemsPayloadSchema = z
  .array(estimationItemInputSchema)
  .max(MAX_ESTIMATION_ITEMS_PER_HEADER, `Maksimal ${MAX_ESTIMATION_ITEMS_PER_HEADER} item per pekerjaan.`)
  .superRefine(uniqueItemIds);

/** Simpan satu Kode Budget aktif. */
export const saveEstimationHeaderSchema = z.object({
  items: estimationItemsPayloadSchema,
});

export type SaveEstimationHeaderInput = z.infer<typeof saveEstimationHeaderSchema>;

/** Simpan seluruh proyek: daftar header beserta item masing-masing. */
export const saveEstimationBudgetSchema = z.object({
  headers: z
    .array(
      z.object({
        headerId: idString,
        items: estimationItemsPayloadSchema,
      }),
    )
    .max(MAX_ESTIMATION_HEADERS, `Maksimal ${MAX_ESTIMATION_HEADERS} kode budget per proyek.`),
});

export type SaveEstimationBudgetInput = z.infer<typeof saveEstimationBudgetSchema>;

/** Tambah Kode Budget baru. Kode dibuat otomatis oleh server. */
export const ESTIMATION_BUDGET_KINDS = ['KONTRAK', 'ADDENDUM', 'OVERBUDGET'] as const;

export const estimationHeaderCreateSchema = z.object({
  namaPekerjaan: z
    .string()
    .trim()
    .min(1, 'Nama pekerjaan wajib diisi.')
    .max(120, 'Nama pekerjaan maksimal 120 karakter.'),
  budgetKind: z.enum(ESTIMATION_BUDGET_KINDS).optional().default('KONTRAK'),
  sourceReference: z.string().trim().max(200, 'Referensi maksimal 200 karakter.').optional(),
});

export type EstimationHeaderCreateInput = z.infer<typeof estimationHeaderCreateSchema>;

/** Aksi approval budget per proyek; alasan wajib saat menolak. */
export const estimationBudgetActionSchema = z
  .object({
    action: z.enum(['submit', 'approve', 'reject', 'resetDraft']),
    reason: z
      .string()
      .trim()
      .min(1, 'Alasan penolakan wajib diisi.')
      .max(500, 'Alasan penolakan maksimal 500 karakter.')
      .optional(),
  })
  .superRefine((value, ctx) => {
    if ((value.action === 'reject' || value.action === 'resetDraft') && !value.reason) {
      ctx.addIssue({
        code: 'custom',
        message: 'Alasan penolakan wajib diisi.',
        path: ['reason'],
      });
    }
  });

export type EstimationBudgetActionInput = z.infer<typeof estimationBudgetActionSchema>;
