import type { Metadata } from 'next';

import { PortfolioDashboard } from '@/components/dashboard/portfolio-dashboard';
import { AppShell } from '@/components/layout/app-shell';
import { requireAuth } from '@/server/auth';
import { getPortfolioSummary } from '@/server/services';

export const metadata: Metadata = {
  title: 'Portfolio Executive Dashboard',
};

/** Dashboard bergantung pada sesi (cookie) sehingga tidak dapat diprerender statis. */
export const instant = false;

export default async function HomePage() {
  const user = await requireAuth();
  const portfolio = await getPortfolioSummary(user.id);

  return (
    <AppShell user={user}>
      <PortfolioDashboard role={user.role} portfolio={portfolio} />
    </AppShell>
  );
}
