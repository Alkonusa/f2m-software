import type { Metadata } from 'next';
import Link from 'next/link';

import { ActivityLogViewer } from '@/components/admin/activity-log-viewer';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { requireAuth } from '@/server/auth';
import { listActivityLogs } from '@/server/services';

export const metadata: Metadata = {
  title: 'Activity Log',
  description: 'Jejak audit terpusat seluruh mutasi data lintas proyek khusus ADMIN.',
};

export const instant = false;

export default async function AdminActivityLogsPage() {
  const user = await requireAuth();

  if (user.role !== 'ADMIN') {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Activity Log hanya dapat diakses oleh ADMIN.
          </Alert>
          <Link href="/">
            <Button variant="outline">Kembali ke Portfolio Dashboard</Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  const initialData = await listActivityLogs(user.id, { page: 1, pageSize: 25 });

  return (
    <AppShell user={user}>
      <ActivityLogViewer initialData={initialData} />
    </AppShell>
  );
}
