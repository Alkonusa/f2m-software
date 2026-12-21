import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { EstimationWorkspace } from '@/components/estimation/estimation-workspace';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { EstimationBudgetDTO } from '@/lib/dto';
import { ESTIMATION_ROLES } from '@/lib/roles';
import { requireAuth } from '@/server/auth';
import { getEstimationBudget } from '@/server/services';

export const metadata: Metadata = {
  title: 'Divisi Estimasi',
  description: 'Breakdown material dan tarikan per Kode Budget untuk satu proyek.',
};

export const instant = false;

export default async function EstimationBudgetWorkspacePage({
  params,
}: {
  params: Promise<{ idproject: string }>;
}) {
  const user = await requireAuth();

  if (!ESTIMATION_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Estimasi Budget hanya dapat diakses oleh ADMIN, Estimator, dan QS.
          </Alert>
          <Link href="/">
            <Button type="button" variant="outline">
              Kembali ke Portfolio Dashboard
            </Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  const { idproject } = await params;
  let budget: EstimationBudgetDTO | null = null;
  let loadError: string | null = null;

  try {
    budget = await getEstimationBudget(user.id, idproject);
  } catch (error) {
    loadError = error instanceof Error ? error.message : 'Gagal memuat data estimasi.';
  }

  return (
    <AppShell user={user}>
      <div className="space-y-4">
        <Link
          href="/estimasi/budget"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-700 hover:text-indigo-900"
        >
          <ArrowLeft aria-hidden className="size-4" />
          Kembali ke daftar proyek
        </Link>

        {budget ? (
          <EstimationWorkspace initialBudget={budget} readOnly={user.role === 'QS'} />
        ) : (
          <Alert tone="danger" title="Estimasi tidak dapat dimuat">
            {loadError ?? 'Proyek tidak ditemukan.'}
          </Alert>
        )}
      </div>
    </AppShell>
  );
}
