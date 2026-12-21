import type { Metadata } from 'next';

import { BudgetFpbScreen } from '@/components/operasional/budget-fpb/budget-fpb-screens';

export const metadata: Metadata = {
  title: 'FPB Addendum (Kerja Tambah)',
  description:
    'Form Permintaan Barang untuk pekerjaan tambah (addendum) dengan approval QS lalu Direksi.',
};

export const instant = false;

export default function FpbAddendumPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  return <BudgetFpbScreen kind="ADDENDUM" searchParams={searchParams} />;
}
