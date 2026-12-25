import type { Metadata } from 'next';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { DireksiPoWorkspace } from '@/components/purchasing/po/direksi-po-workspace';
import { PurchasingPoWorkspace } from '@/components/purchasing/po/purchasing-po-workspace';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PURCHASING_PO_ROLES } from '@/lib/roles';
import { requireAuth } from '@/server/auth';
import { listPurchasingPos, listPurchasingProjectOptions } from '@/server/services';

export const metadata: Metadata = {
  title: 'Purchase Order Purchasing',
  description: 'PO Master per proyek dengan approval Direksi dan penautan ke item PO F2M.',
};

export const instant = false;

export default async function PurchasingPurchaseOrdersPage() {
  const user = await requireAuth();

  if (!PURCHASING_PO_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Purchase Order hanya dapat diakses oleh ADMIN, DIREKSI, dan PURCHASING.
          </Alert>
          <Link href="/">
            <Button variant="outline">Kembali ke Portfolio Dashboard</Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  if (user.role === 'DIREKSI') {
    const [initialPage, projectOptions] = await Promise.all([
      listPurchasingPos(user.id, {}, { summaryOnly: true }),
      listPurchasingProjectOptions(user.id),
    ]);

    return (
      <AppShell user={user}>
        <DireksiPoWorkspace
          initialPage={initialPage}
          projectOptions={projectOptions}
          role={user.role}
        />
      </AppShell>
    );
  }

  const [initialPage, projectOptions] = await Promise.all([
    listPurchasingPos(user.id, {}),
    listPurchasingProjectOptions(user.id),
  ]);

  return (
    <AppShell user={user}>
      <PurchasingPoWorkspace
        initialPage={initialPage}
        projectOptions={projectOptions}
        role={user.role}
      />
    </AppShell>
  );
}
