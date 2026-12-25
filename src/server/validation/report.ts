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
