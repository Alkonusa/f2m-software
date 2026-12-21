import type { Metadata } from 'next';

import { BudgetFpbScreen } from '@/components/operasional/budget-fpb/budget-fpb-screens';

export const metadata: Metadata = {
  title: 'FPB Overbudget',
  description:
    'Form Permintaan Barang di luar kontrak dengan approval PIC Proyek lalu Direksi.',
};

export const instant = false;

export default function FpbOverbudgetPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  return <BudgetFpbScreen kind="OVERBUDGET" searchParams={searchParams} />;
}
