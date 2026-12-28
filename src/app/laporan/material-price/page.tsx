import type { Metadata } from 'next';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { MaterialPriceReportView } from '@/components/reports/material-price-report-view';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { REPORT_ROLES } from '@/lib/roles';
import { requireAuth } from '@/server/auth';

export const metadata: Metadata = {
  title: 'Laporan Material Price',
  description: 'Cari harga satuan material dari PO yang sudah disetujui lintas proyek.',
};

export const instant = false;

export default async function LaporanMaterialPricePage() {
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

  return (
    <AppShell user={user}>
      <MaterialPriceReportView />
    </AppShell>
  );
}
