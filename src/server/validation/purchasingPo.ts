import Decimal from 'decimal.js';
import { z } from 'zod';

import { idString, isoDateString, optionalText } from './common';

/** Validasi modul Purchasing → Purchase Order (PO Master + PO Detail). */

export const PURCHASING_PO_TYPES = ['PROJECT', 'NON_PROJECT'] as const;
export const PURCHASING_PO_STATUSES = ['DRAFT', 'DIAJUKAN', 'DISETUJUI', 'DITOLAK'] as const;
export const PURCHASING_PO_ACTIONS = ['submit', 'approve', 'reject', 'resetDraft'] as const;
export const PURCHASING_BUDGET_KINDS = ['KONTRAK', 'ADDENDUM', 'OVERBUDGET'] as const;
export const PURCHASING_DISCOUNT_TYPES = ['PERCENTAGE', 'AMOUNT'] as const;
export const PURCHASING_TAX_MODES = ['NON_TAX', 'TAXABLE', 'INCLUDE_TAX'] as const;

export const MAX_PURCHASING_PO_LINES = 200;
export const PURCHASING_PO_PAGE_SIZE = 10;
export const PURCHASING_PO_LINES_PAGE_SIZE = 10;

const qtyInput = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim())
  .transform((value) => (value === '' ? '0' : value))
  .refine((value) => /^\d{1,15}(\.\d+)?$/u.test(value), 'QTY harus berupa angka non-negatif.')
  .refine((value) => new Decimal(value).decimalPlaces() <= 4, 'QTY maksimal 4 desimal.')
  .refine((value) => new Decimal(value).gt(0), 'QTY harus lebih dari 0.');

const moneyInput = (label: string) =>
  z
    .union([z.string(), z.number()])
    .transform((value) => String(value).trim())
    .transform((value) => (value === '' ? '0' : value))
    .refine(
      (value) => /^\d{1,15}(\.\d{1,2})?$/u.test(value),
      `${label} harus berupa angka Rupiah non-negatif (maks. 2 desimal).`,
    );

export const purchasingPoLineInputSchema = z.object({
  materialRequestItemId: idString.optional().nullable(),
  materialMasterId: idString.optional().nullable(),
  materialName: z.string().trim().min(1, 'Nama material wajib diisi.').max(160),
  specification: optionalText(200, 'Spesifikasi').nullish(),
  uom: z.string().trim().min(1, 'UOM wajib diisi.').max(16),
  qty: qtyInput,
  unitPrice: moneyInput('Harga satuan'),
  discountAmount: moneyInput('Diskon').optional().default('0'),
  budgetUnitPrice: moneyInput('Harga budget').optional().nullable(),
  budgetKind: z.enum(PURCHASING_BUDGET_KINDS).optional().nullable(),
  budgetFpbItemId: idString.optional().nullable(),
}).refine(
  (line) => !(line.materialRequestItemId && (line as { budgetFpbItemId?: string | null }).budgetFpbItemId),
  { message: 'Baris PO hanya boleh menautkan satu sumber FPB.', path: ['materialRequestItemId'] },
);

export type PurchasingPoLineInput = z.infer<typeof purchasingPoLineInputSchema>;

const taxPercentInput = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim())
  .transform((value) => (value === '' ? '0' : value))
  .refine(
    (value) => /^\d{1,3}(\.\d{1,2})?$/u.test(value),
    'Persentase pajak harus angka non-negatif (maks. 2 desimal).',
  )
  .refine((value) => new Decimal(value).lte(100), 'Persentase pajak maksimal 100.');

export const purchasingPoCreateSchema = z
  .object({
    projectId: idString,
    poType: z.enum(PURCHASING_PO_TYPES).default('PROJECT'),
    poDate: isoDateString,
    supplierName: z.string().trim().min(1, 'Supplier wajib diisi.').max(160),
    brand: z.string().trim().min(1, 'Brand wajib diisi.').max(120),
    note: optionalText(500, 'Catatan').optional(),
    disc1Type: z.enum(PURCHASING_DISCOUNT_TYPES).default('PERCENTAGE'),
    disc1Value: moneyInput('Diskon header 1').optional().default('0'),
    disc2Type: z.enum(PURCHASING_DISCOUNT_TYPES).default('PERCENTAGE'),
    disc2Value: moneyInput('Diskon header 2').optional().default('0'),
    disc3Type: z.enum(PURCHASING_DISCOUNT_TYPES).default('PERCENTAGE'),
    disc3Value: moneyInput('Diskon header 3').optional().default('0'),
    taxMode: z.enum(PURCHASING_TAX_MODES).default('NON_TAX'),
    taxPercent: taxPercentInput.default('11'),
    lines: z
      .array(purchasingPoLineInputSchema)
      .min(1, 'PO minimal memiliki satu baris material.')
      .max(MAX_PURCHASING_PO_LINES, `Maksimal ${MAX_PURCHASING_PO_LINES} baris per PO.`),
  })
  .superRefine((value, ctx) => {
    const discounts = [
      [value.disc1Type, value.disc1Value, 'disc1Value'],
      [value.disc2Type, value.disc2Value, 'disc2Value'],
      [value.disc3Type, value.disc3Value, 'disc3Value'],
    ] as const;

    discounts.forEach(([type, amount, path]) => {
      if (type === 'PERCENTAGE' && new Decimal(amount).gt(100)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Diskon persentase maksimal 100.',
          path: [path],
        });
      }
    });
  });

export type PurchasingPoCreateInput = z.infer<typeof purchasingPoCreateSchema>;

export const purchasingPoUpdateSchema = purchasingPoCreateSchema;

export const purchasingPoActionSchema = z
  .object({
    action: z.enum(PURCHASING_PO_ACTIONS),
    reason: optionalText(500, 'Alasan').optional(),
  })
  .superRefine((value, ctx) => {
    if ((value.action === 'reject' || value.action === 'resetDraft') && !value.reason?.trim()) {
      ctx.addIssue({
        code: 'custom',
        message: 'Alasan penolakan wajib diisi.',
        path: ['reason'],
      });
    }
  });

export type PurchasingPoActionInput = z.infer<typeof purchasingPoActionSchema>;

export const purchasingPoListQuerySchema = z.object({
  q: optionalText(120, 'Pencarian').optional(),
  status: z.enum(PURCHASING_PO_STATUSES).optional(),
  projectId: idString.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(PURCHASING_PO_PAGE_SIZE).default(PURCHASING_PO_PAGE_SIZE),
});

export type PurchasingPoListQueryInput = z.infer<typeof purchasingPoListQuerySchema>;

export const purchasingPoLinesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(PURCHASING_PO_LINES_PAGE_SIZE).default(PURCHASING_PO_LINES_PAGE_SIZE),
});

export type PurchasingPoLinesQueryInput = z.infer<typeof purchasingPoLinesQuerySchema>;

/** Tautan PO Master ke item PO F2M (1:1). */
export const linkPurchaseOrderSchema = z.object({
  purchaseOrderId: idString,
});

export type LinkPurchaseOrderInput = z.infer<typeof linkPurchaseOrderSchema>;
