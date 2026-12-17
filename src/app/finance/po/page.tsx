import type { Metadata } from 'next';
import Link from 'next/link';

import { FinancePoView } from '@/components/finance/finance-po-view';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { requireAuth } from '@/server/auth';
import { listFinancePurchaseOrders } from '@/server/services';
import { FINANCE_PO_ROLES } from '@/lib/roles';

export const metadata: Metadata = {
  title: 'Semua PO',
  description: 'Daftar Purchase Order lintas proyek beserta status pembayaran dan jatuh tempo.',
};

export const instant = false;

export default async function FinancePurchaseOrdersPage() {
  const user = await requireAuth();

  if (!FINANCE_PO_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Semua PO hanya dapat diakses oleh ADMIN, DIREKSI, KEUANGAN, dan PURCHASING.
          </Alert>
          <Link href="/">
            <Button variant="outline">Kembali ke Portfolio Dashboard</Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  const initialData = await listFinancePurchaseOrders(user.id, {});

  return (
    <AppShell user={user}>
      <FinancePoView initialData={initialData} userRole={user.role} />
    </AppShell>
  );
}
