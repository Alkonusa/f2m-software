import Decimal from 'decimal.js';
import { z } from 'zod';

import { idString, isoDateString, moneyString, optionalText, percentageString, periodMonthSchema, periodYearSchema } from './common';

export const BILLING_METHODS = ['PROGRES_BULANAN', 'TERMIN_MILESTONE'] as const;
export const CONTRACT_BILLING_STATUSES = ['DRAFT', 'DIAJUKAN', 'LUNAS'] as const;

export const createContractBillingSchema = z.object({
  contractId: idString,
  periodYear: periodYearSchema,
  periodMonth: periodMonthSchema,
  invoiceNumber: z
    .string()
    .trim()
    .min(1, 'No. Invoice / BAPP wajib diisi.')
    .max(100, 'No. Invoice / BAPP maksimal 100 karakter.'),
  submittedDate: isoDateString,
  dueDate: isoDateString.nullish(),
  amountNetto: moneyString('Nominal tagihan').refine(
    (value) => new Decimal(value).gt(0),
    'Nominal tagihan harus lebih dari 0.',
  ),
  billedProgressPct: percentageString('Persentase yang ditagih').nullish(),
  notes: optionalText(500, 'Catatan').nullish(),
}).refine(
  (input) => Math.abs(Number(input.submittedDate.slice(0, 4)) - input.periodYear) <= 1,
  {
    message: 'Tahun tanggal ajuan tagihan maksimal 1 tahun dari periode tagihan.',
    path: ['submittedDate'],
  },
);

export type CreateContractBillingInput = z.infer<typeof createContractBillingSchema>;

export const markContractBillingPaidSchema = z.object({
  billingId: idString,
  paidDate: isoDateString.nullish(),
});

export type MarkContractBillingPaidInput = z.infer<typeof markContractBillingPaidSchema>;

export const deleteContractBillingSchema = z.object({
  billingId: idString,
});

export type DeleteContractBillingInput = z.infer<typeof deleteContractBillingSchema>;

export const contractBillingActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create-billing'), payload: createContractBillingSchema }),
  z.object({ action: z.literal('mark-billing-paid'), payload: markContractBillingPaidSchema }),
  z.object({ action: z.literal('delete-billing'), payload: deleteContractBillingSchema }),
]);

export type ContractBillingActionInput = z.infer<typeof contractBillingActionSchema>;
