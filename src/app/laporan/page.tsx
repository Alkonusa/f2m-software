import type { Metadata } from 'next';
import Link from 'next/link';

import { BudgetFpbReportView } from '@/components/reports/budget-fpb-report-view';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { requireAuth } from '@/server/auth';
import { listBudgetVsFpbReport } from '@/server/services';
import { REPORT_ROLES } from '@/lib/roles';
import { reportBudgetFpbQuerySchema } from '@/server/validation';

export const metadata: Metadata = {
  title: 'Laporan Budget vs FPB',
  description: 'Rekap perbandingan qty budget estimasi terhadap permintaan FPB per material.',
};

export const instant = false;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function pick(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function LaporanBudgetVsFpbPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const user = await requireAuth();

  if (!REPORT_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Laporan hanya dapat diakses oleh pengguna yang berwenang.
          </Alert>
          <Link href="/">
            <Button variant="outline">Kembali ke Portfolio Dashboard</Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  const sp = await searchParams;
  const parsed = reportBudgetFpbQuerySchema.safeParse({
    projectId: pick(sp.projectId),
    projectStatus: pick(sp.projectStatus),
    budgetKind: pick(sp.budgetKind),
    status: pick(sp.status),
    q: pick(sp.q),
  });
  const query = parsed.success ? parsed.data : { status: 'SEMUA' as const };

  const initialData = await listBudgetVsFpbReport(user.id, query);

  return (
    <AppShell user={user}>
      <BudgetFpbReportView initialData={initialData} />
    </AppShell>
  );
}
