import type { Metadata } from 'next';
import Link from 'next/link';

import { LogisticsWorkspace } from '@/components/lapangan/logistics-workspace';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { requireAuth } from '@/server/auth';
import { listProjects } from '@/server/services';
import { LOGISTICS_ROLES } from '@/lib/roles';

export const metadata: Metadata = {
  title: 'Logistik Lapangan',
  description: 'TTM material masuk, gudang proyek, dan FPMP material keluar.',
};

export const instant = false;

export default async function LapanganPage() {
  const user = await requireAuth();

  if (!LOGISTICS_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Logistik Lapangan hanya dapat diakses oleh ADMIN, DIREKSI, PIC Proyek, PM
            Proyek, KEUANGAN, dan PURCHASING.
          </Alert>
          <Link href="/">
            <Button variant="outline">Kembali ke Portfolio Dashboard</Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  const projects = await listProjects(user.id);

  return (
    <AppShell user={user}>
      <LogisticsWorkspace projects={projects} role={user.role} />
    </AppShell>
  );
}
