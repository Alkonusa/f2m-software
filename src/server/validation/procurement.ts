import { z } from 'zod';

import {
  dayCountSchema,
  idString,
  isNonEmptyObject,
  isoDateString,
  moneyString,
  optionalText,
  percentageString,
} from './common';

export const budgetItemCreateSchema = z.object({
  divisionId: idString,
  itemCode: z.string().trim().min(1, 'Kode item wajib diisi.').max(40),
  description: z.string().trim().min(1, 'Deskripsi item wajib diisi.').max(300),
  specification: optionalText(500, 'Spesifikasi').nullish(),
  pbBudgetValue: moneyString('Nilai PB'),
  pnValue: moneyString('Nilai PN').nullish(),
  sortOrder: z.number().int().min(0).max(100_000).optional(),
});

export type BudgetItemCreateInput = z.infer<typeof budgetItemCreateSchema>;

export const budgetItemUpdateSchema = budgetItemCreateSchema
  .partial()
  .refine(isNonEmptyObject, 'Tidak ada perubahan item anggaran yang dikirim.');

export type BudgetItemUpdateInput = z.infer<typeof budgetItemUpdateSchema>;

const purchaseOrderBaseSchema = z.object({
  poNumber: optionalText(100, 'Nomor PO').nullish(),
  isForecast: z.boolean().optional(),
  brand: optionalText(150, 'Merk').nullish(),
  supplierName: optionalText(150, 'Supplier').nullish(),
  poValue: moneyString('Nilai PO'),
  dpPercentage: percentageString('Persentase DP').optional(),
  settlementTermDays: dayCountSchema.optional(),
  productionLeadDays: dayCountSchema.optional(),
  mosTargetDate: isoDateString.nullish(),
});

export const purchaseOrderCreateSchema = purchaseOrderBaseSchema.extend({
  budgetItemId: idString,
});

export type PurchaseOrderCreateInput = z.infer<typeof purchaseOrderCreateSchema>;

export const purchaseOrderUpdateSchema = purchaseOrderBaseSchema
  .partial()
  .extend({ id: idString })
  .refine(isNonEmptyObject, 'Tidak ada perubahan PO yang dikirim.');

export type PurchaseOrderUpdateInput = z.infer<typeof purchaseOrderUpdateSchema>;

export const purchaseOrderItemSchema = purchaseOrderBaseSchema;
export type PurchaseOrderItemInput = z.infer<typeof purchaseOrderItemSchema>;

export const purchaseOrderUpsertSchema = purchaseOrderBaseSchema
  .partial()
  .extend({
    id: idString.optional(),
    /** Wajib untuk PO baru; boleh dihilangkan saat mengubah PO lewat `id`. */
    budgetItemId: idString.optional(),
    poValue: moneyString('Nilai PO').optional(),
  })
  .refine(
    (value) =>
      value.id !== undefined ||
      (value.budgetItemId !== undefined && value.poValue !== undefined),
    'Item anggaran dan Nilai PO wajib diisi untuk PO baru.',
  );

export type PurchaseOrderUpsertInput = z.infer<typeof purchaseOrderUpsertSchema>;

export const splitPurchaseOrderSchema = z.object({
  budgetItemId: idString,
  purchaseOrders: z
    .array(purchaseOrderBaseSchema)
    .min(1, 'Split PO minimal berisi satu PO.')
    .max(20, 'Split PO maksimal 20 PO dalam satu pengiriman.'),
});

export type SplitPurchaseOrderInput = z.infer<typeof splitPurchaseOrderSchema>;

export const deleteBudgetItemSchema = z.object({
  cascade: z.boolean().optional(),
});
