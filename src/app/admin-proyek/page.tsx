import type { Metadata } from 'next';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { ProjectAdminWorkspace } from '@/components/project-admin/project-admin-workspace';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PROJECT_ADMIN_ROLES, type Role } from '@/lib/roles';
import { requireAuth } from '@/server/auth';
import { ForbiddenError } from '@/server/errors';
import {
  getProjectAdminDashboard,
  listProjectAdminProjects,
} from '@/server/services';

export const metadata: Metadata = {
  title: 'Admin Proyek',
  description: 'Realisasi kas proyek, transfer per pengirim, kartu KBS, dan export Excel BKK.',
};

export const instant = false;

export default async function ProjectAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string; from?: string; to?: string }>;
}) {
  const user = await requireAuth();

  if (!PROJECT_ADMIN_ROLES.includes(user.role as Role)) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Admin Proyek hanya dapat diakses oleh Admin Proyek, Keuangan, dan ADMIN.
          </Alert>
          <Link href="/">
            <Button variant="outline">Kembali ke Portfolio Dashboard</Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  const params = await searchParams;
  const projects = await listProjectAdminProjects(user.id);

  if (projects.length === 0) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="info" title="Belum ada proyek">
            Akun Anda belum terdaftar sebagai anggota proyek. Hubungi ADMIN untuk menambahkan
            keanggotaan proyek.
          </Alert>
        </div>
      </AppShell>
    );
  }

  const selected =
    projects.find((project) => project.id === params.projectId) ?? projects[0];
  const from = params.from ?? '';
  const to = params.to ?? '';

  try {
    const dashboard = await getProjectAdminDashboard(user.id, selected.id, { from, to });

    return (
      <AppShell user={user}>
        <div className="space-y-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Admin Proyek</h1>
            <p className="text-sm text-slate-600">
              Realisasi kas proyek, transfer per pengirim, kartu KBS, dan export Excel BKK.
            </p>
          </div>
          <ProjectAdminWorkspace
            projects={projects}
            selectedProjectId={selected.id}
            dashboard={dashboard}
            period={{ from, to }}
            role={user.role as Role}
          />
        </div>
      </AppShell>
    );
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return (
        <AppShell user={user}>
          <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
            <Alert tone="danger" title="Akses ditolak">
              {error.message}
            </Alert>
          </div>
        </AppShell>
      );
    }
    throw error;
  }
}
