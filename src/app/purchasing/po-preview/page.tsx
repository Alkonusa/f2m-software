import type { Metadata } from 'next';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { PoPreviewWorkspace } from '@/components/purchasing/po/po-preview-workspace';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FINANCE_PO_ROLES } from '@/lib/roles';
import { requireAuth } from '@/server/auth';

export const metadata: Metadata = {
  title: 'Preview PO Purchasing',
  description:
    'Prototipe workspace Purchase Order master-detail dengan data dummy dan kontrol budget.',
};

export const instant = false;

export default async function PurchasingPoPreviewPage() {
  const user = await requireAuth();

  if (!FINANCE_PO_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman preview PO hanya dapat diakses oleh ADMIN, DIREKSI, KEUANGAN, dan PURCHASING.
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
      <PoPreviewWorkspace role={user.role} />
    </AppShell>
  );
}
