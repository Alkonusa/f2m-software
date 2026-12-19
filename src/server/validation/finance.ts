import { z } from 'zod';

import { idString, isoDateString } from './common';

export const FINANCE_PO_FILTER_STATUSES = [
  'SEMUA',
  'FORECAST',
  'LUNAS',
  'SEBAGIAN',
  'BELUM_DIBAYAR',
  'BELUM_BAYAR',
  'GIRO_BEREDAR',
  'JATUH_TEMPO',
  'OVERDUE',
] as const;

export const FINANCE_PO_VIEWS = ['po', 'termin'] as const;
export const FINANCE_PO_METHOD_FILTERS = ['TRANSFER', 'GIRO', 'CASH'] as const;

/** Filter & paginasi halaman Finance → Semua PO (lintas proyek). */
export const financePoQuerySchema = z.object({
  projectId: idString.optional(),
  vendor: z.string().trim().max(120, 'Nama vendor maksimal 120 karakter.').optional(),
  status: z.enum(FINANCE_PO_FILTER_STATUSES).default('SEMUA'),
  view: z.enum(FINANCE_PO_VIEWS).default('po'),
  method: z.enum(FINANCE_PO_METHOD_FILTERS).optional(),
  dateFrom: isoDateString.optional(),
  dateTo: isoDateString.optional(),
  q: z.string().trim().max(120, 'Pencarian maksimal 120 karakter.').optional(),
  page: z.coerce.number().int('Halaman harus bilangan bulat.').min(1).default(1),
  pageSize: z.coerce
    .number()
    .int('Ukuran halaman harus bilangan bulat.')
    .min(1)
    .max(100, 'Ukuran halaman maksimal 100.')
    .default(25),
});

export type FinancePoQueryInput = z.infer<typeof financePoQuerySchema>;

export const FINANCE_BILLING_FILTER_STATUSES = [
  'SEMUA',
  'DRAFT',
  'DIAJUKAN',
  'OVERDUE',
  'LUNAS',
] as const;

/** Filter & paginasi halaman Finance → Semua Tagihan (lintas proyek). */
export const financeBillingQuerySchema = z.object({
  projectId: idString.optional(),
  status: z.enum(FINANCE_BILLING_FILTER_STATUSES).default('SEMUA'),
  dateFrom: isoDateString.optional(),
  dateTo: isoDateString.optional(),
  q: z.string().trim().max(120, 'Pencarian maksimal 120 karakter.').optional(),
  page: z.coerce.number().int('Halaman harus bilangan bulat.').min(1).default(1),
  pageSize: z.coerce
    .number()
    .int('Ukuran halaman harus bilangan bulat.')
    .min(1)
    .max(100, 'Ukuran halaman maksimal 100.')
    .default(25),
});

export type FinanceBillingQueryInput = z.infer<typeof financeBillingQuerySchema>;
