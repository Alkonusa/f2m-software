import Decimal from 'decimal.js';
import { z } from 'zod';

import { formNumberSchema, idString, optionalText } from './common';

/**
 * Validasi modul Operasional Kantor (FPB).
 *
 * Qty dikirim sebagai string desimal agar presisi 4 desimal tetap terjaga.
 * Aturan sumber item per tipe ditegakkan di service karena saat UPDATE tipe
 * tidak dikirim ulang oleh klien.
 */

export const MATERIAL_REQUEST_TYPES = [
  'MATERIAL_UTAMA',
  'MATERIAL_BANTU',
  'NON_PROJECT',
] as const;

export const MATERIAL_REQUEST_STATUSES = [
  'DRAFT',
  'DIAJUKAN',
  'PERLU_KLARIFIKASI',
  'DISETUJUI',
  'DITOLAK',
  'DIBATALKAN',
] as const;

export const MATERIAL_REQUEST_ACTIONS = [
  'submit',
  'approve',
  'reject',
  'clarify',
  'answer',
  'cancel',
  'resetDraft',
] as const;

/** Cakupan picker Master Material: BANTU untuk FPB-MB, ALL untuk FPB-NP. */
export const MATERIAL_SOURCE_SCOPES = ['BANTU', 'ALL'] as const;

export const MAX_MATERIAL_REQUEST_ITEMS = 200;
export const MATERIAL_REQUEST_PAGE_SIZE = 10;

const qtyInput = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim())
  .transform((value) => (value === '' ? '0' : value))
  .refine(
    (value) => /^\d{1,15}(\.\d+)?$/u.test(value),
    'QTY harus berupa angka non-negatif.',
  )
  .refine(
    (value) => new Decimal(value).decimalPlaces() <= 4,
    'QTY maksimal 4 desimal.',
  )
  .refine((value) => new Decimal(value).gt(0), 'QTY harus lebih dari 0.');

export const materialRequestItemInputSchema = z.object({
  estimationBudgetItemId: idString.optional(),
  materialMasterId: idString.optional(),
  materialName: optionalText(160, 'Nama material').optional(),
  specification: optionalText(200, 'Spesifikasi').nullish(),
  deskripsiTarikan: optionalText(500, 'Deskripsi tarikan').optional().default(''),
  uom: z.string().trim().min(1, 'UOM wajib diisi.').max(16, 'UOM maksimal 16 karakter.').optional(),
  qtyRequested: qtyInput,
});

export type MaterialRequestItemInput = z.infer<typeof materialRequestItemInputSchema>;

function refineUniqueSources(
  items: readonly MaterialRequestItemInput[],
  ctx: z.RefinementCtx,
): void {
  const seen = new Set<string>();

  items.forEach((item, index) => {
    const key = item.estimationBudgetItemId
      ? `estimation:${item.estimationBudgetItemId}`
      : item.materialMasterId
        ? `material:${item.materialMasterId}`
        : item.materialName?.trim() || item.uom?.trim()
          ? `manual:${(item.materialName ?? '').trim().toLowerCase()}|${(item.uom ?? '').trim().toLowerCase()}`
          : null;

    if (!key) {
      return;
    }

    if (seen.has(key)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Item yang sama dikirim lebih dari sekali.',
        path: ['items', index],
      });
    }

    seen.add(key);
  });
}

const itemsPayload = z
  .array(materialRequestItemInputSchema)
  .min(1, 'FPB minimal memiliki satu item.')
  .max(MAX_MATERIAL_REQUEST_ITEMS, `Maksimal ${MAX_MATERIAL_REQUEST_ITEMS} item per FPB.`);

export const materialRequestCreateSchema = z
  .object({
    type: z.enum(MATERIAL_REQUEST_TYPES),
    projectId: idString.optional(),
    formNumber: formNumberSchema,
    notes: optionalText(500, 'Catatan').optional(),
    items: itemsPayload,
  })
  .superRefine((value, ctx) => {
    if (!value.projectId) {
      ctx.addIssue({
        code: 'custom',
        message: 'Proyek wajib dipilih untuk semua tipe FPB.',
        path: ['projectId'],
      });
    }

    value.items.forEach((item, index) => {
      if (value.type === 'MATERIAL_UTAMA' && !item.estimationBudgetItemId) {
        ctx.addIssue({
          code: 'custom',
          message: 'Item FPB Material Utama wajib memilih item Estimation Budget.',
          path: ['items', index, 'estimationBudgetItemId'],
        });
      }

      if (value.type === 'MATERIAL_BANTU' && !item.materialMasterId) {
        ctx.addIssue({
          code: 'custom',
          message: 'Item FPB Material Bantu wajib memilih Master Material.',
          path: ['items', index, 'materialMasterId'],
        });
      }

      if (value.type === 'NON_PROJECT' && !item.materialMasterId) {
        ctx.addIssue({
          code: 'custom',
          message: 'Item FPB Non Project wajib memilih Master Material.',
          path: ['items', index, 'materialMasterId'],
        });
      }
    });

    refineUniqueSources(value.items, ctx);
  });

export type MaterialRequestCreateInput = z.infer<typeof materialRequestCreateSchema>;

/** Ubah FPB DRAFT: tipe dan proyek terkunci agar nomor dokumen tetap konsisten. */
export const materialRequestUpdateSchema = z
  .object({
    formNumber: formNumberSchema.optional(),
    notes: optionalText(500, 'Catatan').optional(),
    items: itemsPayload,
  })
  .superRefine((value, ctx) => refineUniqueSources(value.items, ctx));

export type MaterialRequestUpdateInput = z.infer<typeof materialRequestUpdateSchema>;

export const materialRequestActionSchema = z
  .object({
    action: z.enum(MATERIAL_REQUEST_ACTIONS),
    reason: optionalText(500, 'Alasan').optional(),
  })
  .superRefine((value, ctx) => {
    if (
      (value.action === 'reject' || value.action === 'clarify' || value.action === 'answer' || value.action === 'resetDraft') &&
      !value.reason?.trim()
    ) {
      ctx.addIssue({
        code: 'custom',
        message:
          value.action === 'answer'
            ? 'Jawaban klarifikasi wajib diisi.'
            : 'Alasan wajib diisi.',
        path: ['reason'],
      });
    }
  });

export type MaterialRequestActionInput = z.infer<typeof materialRequestActionSchema>;

export const materialRequestListQuerySchema = z.object({
  q: optionalText(150, 'Pencarian').optional(),
  type: z.enum(MATERIAL_REQUEST_TYPES).optional(),
  status: z.enum(MATERIAL_REQUEST_STATUSES).optional(),
  projectId: idString.optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .default(MATERIAL_REQUEST_PAGE_SIZE),
});

export type MaterialRequestListQuery = z.infer<typeof materialRequestListQuerySchema>;

export const materialRequestEstimationSourceQuerySchema = z.object({
  projectId: idString,
  q: optionalText(150, 'Pencarian').optional(),
});

export type MaterialRequestEstimationSourceQuery = z.infer<
  typeof materialRequestEstimationSourceQuerySchema
>;

export const materialRequestMaterialSourceQuerySchema = z.object({
  q: optionalText(150, 'Pencarian').optional(),
  scope: z.enum(MATERIAL_SOURCE_SCOPES).optional().default('BANTU'),
});

export type MaterialRequestMaterialSourceQuery = z.infer<
  typeof materialRequestMaterialSourceQuerySchema
>;

// ---------------------------------------------------------------------------
// FPB Addendum & Overbudget (tabel BudgetFpb)
// ---------------------------------------------------------------------------

export const BUDGET_FPB_KINDS = ['ADDENDUM', 'OVERBUDGET'] as const;

export const BUDGET_FPB_PAGE_SIZE = 10;
export const MAX_BUDGET_FPB_ITEMS = 200;

export const budgetFpbItemInputSchema = z.object({
  materialMasterId: idString,
  specification: optionalText(200, 'Spesifikasi').nullish(),
  qtyRequested: qtyInput,
});

export type BudgetFpbItemInput = z.infer<typeof budgetFpbItemInputSchema>;

export const budgetFpbCreateSchema = z
  .object({
    kind: z.enum(BUDGET_FPB_KINDS),
    projectId: idString,
    formNumber: formNumberSchema,
    notes: optionalText(500, 'Catatan').optional(),
    items: z
      .array(budgetFpbItemInputSchema)
      .min(1, 'FPB minimal memiliki satu item.')
      .max(MAX_BUDGET_FPB_ITEMS, `Maksimal ${MAX_BUDGET_FPB_ITEMS} item per FPB.`),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();

    value.items.forEach((item, index) => {
      if (seen.has(item.materialMasterId)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Material yang sama dikirim lebih dari sekali.',
          path: ['items', index, 'materialMasterId'],
        });
      }

      seen.add(item.materialMasterId);
    });
  });

export type BudgetFpbCreateInput = z.infer<typeof budgetFpbCreateSchema>;

export const budgetFpbActionSchema = z
  .object({
    action: z.enum(MATERIAL_REQUEST_ACTIONS),
    reason: optionalText(500, 'Alasan').optional(),
  })
  .superRefine((value, ctx) => {
    if (
      (value.action === 'reject' || value.action === 'clarify' || value.action === 'answer' || value.action === 'resetDraft') &&
      !value.reason?.trim()
    ) {
      ctx.addIssue({
        code: 'custom',
        message:
          value.action === 'answer'
            ? 'Jawaban klarifikasi wajib diisi.'
            : 'Alasan wajib diisi.',
        path: ['reason'],
      });
    }
  });

export type BudgetFpbActionInput = z.infer<typeof budgetFpbActionSchema>;

export const budgetFpbListQuerySchema = z.object({
  kind: z.enum(BUDGET_FPB_KINDS),
  q: optionalText(150, 'Pencarian').optional(),
  status: z.enum(MATERIAL_REQUEST_STATUSES).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .default(BUDGET_FPB_PAGE_SIZE),
});

export type BudgetFpbListQuery = z.infer<typeof budgetFpbListQuerySchema>;

export const budgetFpbSummaryQuerySchema = z.object({
  kind: z.enum(BUDGET_FPB_KINDS),
});

export type BudgetFpbSummaryQuery = z.infer<typeof budgetFpbSummaryQuerySchema>;
