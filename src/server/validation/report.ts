import { z } from 'zod';

import { idString } from './common';

export const REPORT_BUDGET_FPB_STATUSES = ['SEMUA', 'AMAN', 'MENDEKATI', 'OVER'] as const;
export const REPORT_BUDGET_KINDS = ['KONTRAK', 'ADDENDUM', 'OVERBUDGET'] as const;
export const REPORT_PROJECT_STATUSES = [
  'PERENCANAAN',
  'AKTIF',
  'DITUNDA',
  'SELESAI',
  'ARSIP',
] as const;

export const reportBudgetFpbQuerySchema = z.object({
  projectId: idString.optional(),
  projectStatus: z.enum(REPORT_PROJECT_STATUSES).optional(),
  budgetKind: z.enum(REPORT_BUDGET_KINDS).optional(),
  status: z.enum(REPORT_BUDGET_FPB_STATUSES).default('SEMUA'),
  q: z.string().trim().max(120, 'Pencarian maksimal 120 karakter.').optional(),
});

export type ReportBudgetFpbQueryInput = z.infer<typeof reportBudgetFpbQuerySchema>;

/** Batas Laporan Material Price: material per pencarian & baris harga per hasil. */
export const MATERIAL_PRICE_MATERIAL_LIMIT = 10;
export const MATERIAL_PRICE_ROW_LIMIT = 20;

export const materialPriceSearchSchema = z
  .object({
    category: z.enum(['UTAMA', 'BANTU']).optional(),
    q: z.string().trim().max(120, 'Pencarian maksimal 120 karakter.').optional(),
  })
  .refine((v) => Boolean(v.category || v.q), {
    message: 'Isi kategori atau deskripsi material terlebih dahulu.',
  });

export type MaterialPriceSearchInput = z.infer<typeof materialPriceSearchSchema>;

export const materialPriceQuerySchema = z.object({
  materialIds: z
    .array(idString)
    .min(1, 'Pilih minimal 1 material.')
    .max(MATERIAL_PRICE_MATERIAL_LIMIT, `Maksimal ${MATERIAL_PRICE_MATERIAL_LIMIT} material per pencarian.`)
    .transform((ids) => [...new Set(ids)]),
});

export type MaterialPriceQueryInput = z.infer<typeof materialPriceQuerySchema>;
