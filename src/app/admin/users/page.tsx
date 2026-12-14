import type { Metadata } from 'next';
import Link from 'next/link';

import { UserManagement } from '@/components/admin/user-management';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { requireAuth } from '@/server/auth';
import { listAllUsers } from '@/server/services';

export const metadata: Metadata = {
  title: 'Kelola Anggota',
  description: 'Manajemen pengguna dan role global khusus super-admin.',
};

export const instant = false;

export default async function AdminUsersPage() {
  const user = await requireAuth();

  if (user.role !== 'ADMIN') {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Kelola Anggota hanya dapat diakses oleh ADMIN.
          </Alert>
          <Link href="/">
            <Button variant="outline">Kembali ke Portfolio Dashboard</Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  const users = await listAllUsers(user.id);

  return (
    <AppShell user={user}>
      <UserManagement currentUserId={user.id} users={users} />
    </AppShell>
  );
}
