import Decimal from 'decimal.js';
import { z } from 'zod';

import { formNumberSchema, idString, isoDateString, optionalText } from './common';

/**
 * Validasi modul Logistik Lapangan: TTM, Gudang Proyek, dan FPMP.
 *
 * Qty dikirim sebagai string desimal (maks. 4 desimal) agar presisi tetap
 * terjaga. Nomor internal dokumen dibuat server; nomor formulir kertas diinput
 * manual dan unik per proyek.
 */

export const MAX_LOGISTICS_ITEMS = 200;
export const LOGISTICS_PAGE_SIZE = 10;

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

const pageSchema = z.coerce.number().int().min(1).optional();
const pageSizeSchema = z.coerce.number().int().min(1).max(50).optional();

function uniqueBy<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  ctx: z.RefinementCtx,
  message: string,
): void {
  const seen = new Set<string>();

  items.forEach((item, index) => {
    const key = keyOf(item);

    if (seen.has(key)) {
      ctx.addIssue({ code: 'custom', message, path: ['items', index] });
    }

    seen.add(key);
  });
}

// ---------------------------------------------------------------------------
// TTM (Tanda Terima Material)
// ---------------------------------------------------------------------------

export const materialReceiptItemInputSchema = z.object({
  purchaseOrderLineId: idString,
  qtyReceived: qtyInput,
});

export const materialReceiptCreateSchema = z
  .object({
    purchaseOrderId: idString,
    formNumber: formNumberSchema,
    receivedDate: isoDateString,
    notes: optionalText(500, 'Catatan').optional(),
    items: z
      .array(materialReceiptItemInputSchema)
      .min(1, 'TTM minimal memiliki satu item material.')
      .max(MAX_LOGISTICS_ITEMS, `Maksimal ${MAX_LOGISTICS_ITEMS} item per TTM.`),
  })
  .superRefine((value, ctx) => {
    uniqueBy(
      value.items,
      (item) => item.purchaseOrderLineId,
      ctx,
      'Baris PO yang sama dikirim lebih dari sekali.',
    );
  });

export const materialReceiptListQuerySchema = z.object({
  q: optionalText(160, 'Pencarian').optional(),
  purchaseOrderId: idString.optional(),
  page: pageSchema,
  pageSize: pageSizeSchema,
});

// ---------------------------------------------------------------------------
// Gudang Proyek
// ---------------------------------------------------------------------------

export const projectStockQuerySchema = z.object({
  q: optionalText(160, 'Pencarian').optional(),
  movementLimit: z.coerce.number().int().min(0).max(200).optional(),
});

// ---------------------------------------------------------------------------
// FPMP (Form Pengeluaran Material Proyek)
// ---------------------------------------------------------------------------

export const materialIssueItemInputSchema = z.object({
  projectStockId: idString,
  qtyIssued: qtyInput,
});

export const materialIssueCreateSchema = z
  .object({
    formNumber: formNumberSchema,
    issueDate: isoDateString,
    notes: optionalText(500, 'Catatan').optional(),
    items: z
      .array(materialIssueItemInputSchema)
      .min(1, 'FPMP minimal memiliki satu item material.')
      .max(MAX_LOGISTICS_ITEMS, `Maksimal ${MAX_LOGISTICS_ITEMS} item per FPMP.`),
  })
  .superRefine((value, ctx) => {
    uniqueBy(
      value.items,
      (item) => item.projectStockId,
      ctx,
      'Baris stok yang sama dikirim lebih dari sekali.',
    );
  });

export const materialIssueListQuerySchema = z.object({
  q: optionalText(160, 'Pencarian').optional(),
  page: pageSchema,
  pageSize: pageSizeSchema,
});

export const fpmpSourceModeSchema = z.enum(['all', 'ttm_software', 'ttm_manual', 'material']);
export const fpmpSourceQuerySchema = z.object({
  q: optionalText(160, 'Pencarian').optional(),
  mode: fpmpSourceModeSchema.optional(),
  page: pageSchema,
  pageSize: pageSizeSchema,
});

export type MaterialReceiptCreateInput = z.infer<typeof materialReceiptCreateSchema>;
export type MaterialReceiptListQuery = z.infer<typeof materialReceiptListQuerySchema>;
export type ProjectStockQuery = z.infer<typeof projectStockQuerySchema>;
export type MaterialIssueCreateInput = z.infer<typeof materialIssueCreateSchema>;
export type MaterialIssueListQuery = z.infer<typeof materialIssueListQuerySchema>;
export type FpmpSourceQuery = z.infer<typeof fpmpSourceQuerySchema>;
export type FpmpSourceMode = z.infer<typeof fpmpSourceModeSchema>;

// ---------------------------------------------------------------------------
// Aksi workflow dokumen logistik & Nota Beli minimal
// ---------------------------------------------------------------------------

export const logisticsDocumentActionSchema = z
  .object({
    action: z.enum([
      'submit',
      'approve',
      'reject',
      'post',
      'resetDraft',
      'requestRevision',
      'approveRevision',
      'rejectRevision',
    ]),
    reason: optionalText(500, 'Alasan').optional(),
  })
  .superRefine((value, ctx) => {
    if (
      (value.action === 'reject' ||
        value.action === 'resetDraft' ||
        value.action === 'requestRevision' ||
        value.action === 'rejectRevision') &&
      !value.reason?.trim()
    ) {
      ctx.addIssue({
        code: 'custom',
        message:
          'Alasan wajib diisi untuk menolak, mengembalikan dokumen ke draft, atau mengajukan revisi.',
        path: ['reason'],
      });
    }
  });

export type LogisticsDocumentActionInput = z.infer<typeof logisticsDocumentActionSchema>;

export const purchaseInvoiceFieldsSchema = z.object({
  invoiceNumber: z.string().trim().min(1, 'Nomor invoice wajib diisi.').max(100),
  invoiceDate: isoDateString,
  paymentDeadline: isoDateString,
  notes: optionalText(500, 'Catatan').optional(),
});

const paymentDeadlineAfterInvoiceDate = (
  value: { invoiceDate: string; paymentDeadline: string },
  ctx: z.RefinementCtx,
) => {
  if (value.paymentDeadline < value.invoiceDate) {
    ctx.addIssue({
      code: 'custom',
      message: 'Payment deadline tidak boleh sebelum tanggal invoice.',
      path: ['paymentDeadline'],
    });
  }
};

export const purchaseInvoiceCreateSchema = purchaseInvoiceFieldsSchema
  .extend({
    receiptIds: z.array(idString).min(1, 'Pilih minimal satu TTM.').max(200),
  })
  .superRefine(paymentDeadlineAfterInvoiceDate);

export const purchaseInvoiceUpdateSchema = purchaseInvoiceFieldsSchema.superRefine(
  paymentDeadlineAfterInvoiceDate,
);

export const purchaseInvoiceVoidSchema = z.object({
  reason: z.string().trim().min(1, 'Alasan pembatalan wajib diisi.').max(500),
});

export type PurchaseInvoiceCreateInput = z.infer<typeof purchaseInvoiceCreateSchema>;
export type PurchaseInvoiceUpdateInput = z.infer<typeof purchaseInvoiceUpdateSchema>;
export type PurchaseInvoiceVoidInput = z.infer<typeof purchaseInvoiceVoidSchema>;
