import type { Metadata } from 'next';
import Link from 'next/link';

import { NotaBeliProjectList } from '@/components/accounting/nota-beli-project-list';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ACCOUNTING_NOTA_BELI_ROLES } from '@/lib/roles';
import { requireAuth } from '@/server/auth';
import { listNotaBeliProjects } from '@/server/services';

export const metadata: Metadata = {
  title: 'Nota Beli',
  description: 'Daftar proyek untuk register Nota Beli (invoice supplier dari TTM).',
};

export const instant = false;

export default async function AccountingNotaBeliPage() {
  const user = await requireAuth();

  if (!ACCOUNTING_NOTA_BELI_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Nota Beli hanya dapat diakses oleh ADMIN, DIREKSI, ACCOUNTING, dan KEUANGAN.
          </Alert>
          <Link href="/">
            <Button variant="outline">Kembali ke Portfolio Dashboard</Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  const projects = await listNotaBeliProjects();

  return (
    <AppShell user={user}>
      <NotaBeliProjectList projects={projects} />
    </AppShell>
  );
}
