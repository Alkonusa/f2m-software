import type { Metadata } from 'next';
import Link from 'next/link';

import { FinanceBillingView } from '@/components/finance/finance-billing-view';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { requireAuth } from '@/server/auth';
import { listFinanceBillings } from '@/server/services';
import { FINANCE_BILLING_ROLES } from '@/lib/roles';

export const metadata: Metadata = {
  title: 'Semua Tagihan',
  description: 'Daftar tagihan kontrak lintas proyek beserta status pembayaran dan jatuh tempo.',
};

export const instant = false;

export default async function FinanceBillingsPage() {
  const user = await requireAuth();

  if (!FINANCE_BILLING_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Semua Tagihan hanya dapat diakses oleh ADMIN, DIREKSI, KEUANGAN, dan PIC
            Proyek.
          </Alert>
          <Link href="/">
            <Button variant="outline">Kembali ke Portfolio Dashboard</Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  const initialData = await listFinanceBillings(user.id, {});

  return (
    <AppShell user={user}>
      <FinanceBillingView initialData={initialData} userRole={user.role} />
    </AppShell>
  );
}
