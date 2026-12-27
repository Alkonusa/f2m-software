import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { NotaBeliWorkspace } from '@/components/accounting/nota-beli-workspace';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ACCOUNTING_NOTA_BELI_ROLES } from '@/lib/roles';
import { requireAuth } from '@/server/auth';
import { getNotaBeliProjectDetail } from '@/server/services';
import { NotFoundError } from '@/server/errors';

export const metadata: Metadata = {
  title: 'Nota Beli per Proyek',
  description: 'TTM yang akan dijadikan Nota Beli pada proyek terpilih.',
};

export const instant = false;

export default async function AccountingNotaBeliProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const user = await requireAuth();
  const { projectId } = await params;

  if (!ACCOUNTING_NOTA_BELI_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Nota Beli hanya dapat diakses oleh ADMIN, DIREKSI, ACCOUNTING, dan KEUANGAN.
          </Alert>
          <Link href="/accounting/nota-beli">
            <Button variant="outline">Kembali ke Daftar Proyek</Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  let data;
  try {
    data = await getNotaBeliProjectDetail(projectId);
  } catch (error) {
    if (error instanceof NotFoundError) {
      notFound();
    }
    throw error;
  }

  return (
    <AppShell user={user}>
      <NotaBeliWorkspace data={data} canWrite={user.role !== 'DIREKSI'} />
    </AppShell>
  );
}
