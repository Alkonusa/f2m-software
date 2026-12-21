import type { Metadata } from 'next';

import { BudgetFpbSummaryScreen } from '@/components/operasional/budget-fpb/budget-fpb-screens';

export const metadata: Metadata = {
  title: 'Material Overbudget',
  description: 'Total qty per material dari seluruh FPB Overbudget yang aktif.',
};

export const instant = false;

export default function MaterialOverbudgetPage() {
  return <BudgetFpbSummaryScreen kind="OVERBUDGET" />;
}
