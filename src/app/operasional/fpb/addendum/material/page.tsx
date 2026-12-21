import type { Metadata } from 'next';

import { BudgetFpbSummaryScreen } from '@/components/operasional/budget-fpb/budget-fpb-screens';

export const metadata: Metadata = {
  title: 'Material Addendum',
  description: 'Total qty per material dari seluruh FPB Addendum yang aktif.',
};

export const instant = false;

export default function MaterialAddendumPage() {
  return <BudgetFpbSummaryScreen kind="ADDENDUM" />;
}
