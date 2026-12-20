import type { Metadata } from 'next';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { FpbBudgetMockup } from '@/components/operasional/fpb-budget-mockup';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { OPERASIONAL_ROLES } from '@/lib/roles';
import { requireAuth } from '@/server/auth';

export const metadata: Metadata = {
  title: 'Mockup FPB & Budget Pool',
  description:
    'Prototipe UI alur budget pool, FPB, dan approval berjenjang sebelum skema database final.',
};

export const instant = false;

export default async function FpbBudgetMockupPage() {
  const user = await requireAuth();

  if (!OPERASIONAL_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Operasional hanya dapat diakses oleh ADMIN dan DIREKSI.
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

  return (
    <AppShell user={user}>
      <FpbBudgetMockup />
    </AppShell>
  );
}
