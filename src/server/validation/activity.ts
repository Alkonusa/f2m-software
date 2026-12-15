import { format, isValid, parseISO } from 'date-fns';
import { z } from 'zod';

import { SYSTEM_ROLES, idString } from './common';

export const ACTIVITY_ACTIONS = ['CREATE', 'UPDATE', 'DELETE'] as const;

const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.')
  .refine((value) => {
    const parsed = parseISO(value);

    return isValid(parsed) && format(parsed, 'yyyy-MM-dd') === value;
  }, 'Tanggal tidak valid.');

/** Filter & paginasi Activity Log terpusat (khusus ADMIN). */
export const activityLogQuerySchema = z
  .object({
    page: z.coerce.number().int('Halaman harus bilangan bulat.').min(1).default(1),
    pageSize: z.coerce
      .number()
      .int('Ukuran halaman harus bilangan bulat.')
      .min(1)
      .max(100, 'Ukuran halaman maksimal 100.')
      .default(25),
    projectId: idString.optional(),
    userId: idString.optional(),
    role: z.enum(SYSTEM_ROLES).optional(),
    action: z.enum(ACTIVITY_ACTIONS).optional(),
    dateFrom: isoDateSchema.optional(),
    dateTo: isoDateSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.dateFrom && value.dateTo && value.dateTo < value.dateFrom) {
      ctx.addIssue({
        code: 'custom',
        path: ['dateTo'],
        message: 'Tanggal akhir tidak boleh lebih awal dari tanggal awal.',
      });
    }
  });

export type ActivityLogQueryInput = z.infer<typeof activityLogQuerySchema>;
