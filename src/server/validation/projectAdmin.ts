import Decimal from 'decimal.js';
import { z } from 'zod';

import {
  idString,
  isoDateString,
  moneyString,
  optionalText,
  requiredText,
} from './common';

const optionalDate = z.preprocess(
  (value) => (value === '' || value === null ? undefined : value),
  isoDateString.optional(),
);

export const projectRealizationCreateSchema = z
  .object({
    projectId: idString,
    periodStart: isoDateString,
    periodEnd: isoDateString,
    items: z
      .array(
        z.object({
          date: optionalDate,
          accountCode: requiredText(50, 'Kode akun'),
          description: requiredText(300, 'Uraian'),
          submittedAmount: moneyString('Nominal diajukan').refine(
            (value) => new Decimal(value).gt(0),
            'Nominal diajukan harus lebih dari 0.',
          ),
        }),
      )
      .min(1, 'Minimal satu baris realisasi.')
      .max(200, 'Maksimal 200 baris per input realisasi.'),
  })
  .superRefine((value, ctx) => {
    if (value.periodEnd < value.periodStart) {
      ctx.addIssue({
        code: 'custom',
        path: ['periodEnd'],
        message: 'Tanggal selesai tidak boleh mendahului tanggal mulai.',
      });
    }
  });

export type ProjectRealizationCreateInput = z.infer<typeof projectRealizationCreateSchema>;

export const projectRealizationReviewSchema = z.object({
  projectId: idString,
  itemId: idString,
  approvedAmount: moneyString('Nominal disetujui'),
  notes: optionalText(500, 'Catatan'),
  status: z.enum(['DISETUJUI', 'DITOLAK']),
});

export type ProjectRealizationReviewInput = z.infer<typeof projectRealizationReviewSchema>;

export const projectOpeningBalanceSchema = z.object({
  projectId: idString,
  amount: moneyString('Saldo awal'),
});

export const projectSenderCreateSchema = z.object({
  name: requiredText(100, 'Nama pengirim'),
});

export const projectTransferCreateSchema = z.object({
  projectId: idString,
  senderId: idString,
  transferDate: isoDateString,
  netAmount: moneyString('Nominal setelah potongan').refine(
    (value) => new Decimal(value).gt(0),
    'Nominal setelah potongan harus lebih dari 0.',
  ),
  grossAmount: z.preprocess(
    (value) => (value === '' || value === null ? undefined : value),
    moneyString('Nominal bruto').optional(),
  ),
  deduction: z.preprocess(
    (value) => (value === '' || value === null ? undefined : value),
    moneyString('Potongan').optional(),
  ),
});

export type ProjectTransferCreateInput = z.infer<typeof projectTransferCreateSchema>;

export const projectAdminPeriodQuerySchema = z.object({
  from: z.preprocess((value) => (value === '' || value === null ? undefined : value), isoDateString.optional()),
  to: z.preprocess((value) => (value === '' || value === null ? undefined : value), isoDateString.optional()),
});

export const projectAdminExportQuerySchema = projectAdminPeriodQuerySchema.extend({
  projectId: idString.optional(),
});
