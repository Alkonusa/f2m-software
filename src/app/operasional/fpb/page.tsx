import type { Metadata } from 'next';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { MaterialRequestPage } from '@/components/operasional/material-request-page';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  normalizeMaterialRequestPage,
  normalizeMaterialRequestStatus,
  normalizeMaterialRequestType,
  type MaterialRequestFilters,
  type MaterialRequestStatusValue,
  type MaterialRequestTypeValue,
} from '@/lib/operasional';
import { OPERASIONAL_ROLES } from '@/lib/roles';
import { requireAuth } from '@/server/auth';
import {
  countPendingBudgetFpbApprovals,
  listMaterialRequests,
  listProjects,
} from '@/server/services';

export const metadata: Metadata = {
  title: 'Form Permintaan Barang',
  description:
    'FPB material utama, material bantu, dan non project untuk Divisi Operasional Kantor.',
};

export const instant = false;

/** Batas baris per halaman tabel FPB. */
const PAGE_SIZE = 10;

export default async function OperationalMaterialRequestPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    type?: string;
    status?: string;
    projectId?: string;
    page?: string;
  }>;
}) {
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

  const params = await searchParams;
  const filters: MaterialRequestFilters = {
    q: (params.q ?? '').slice(0, 150),
    type: normalizeMaterialRequestType(params.type),
    status: normalizeMaterialRequestStatus(params.status),
    projectId: params.projectId?.trim() || 'all',
    page: normalizeMaterialRequestPage(params.page),
  };

  const [data, projects, pendingApprovals] = await Promise.all([
    listMaterialRequests(user.id, {
      q: filters.q || undefined,
      type:
        filters.type === 'all' ? undefined : (filters.type as MaterialRequestTypeValue),
      status:
        filters.status === 'all'
          ? undefined
          : (filters.status as MaterialRequestStatusValue),
      projectId: filters.projectId === 'all' ? undefined : filters.projectId,
      page: filters.page,
      pageSize: PAGE_SIZE,
    }),
    listProjects(user.id),
    countPendingBudgetFpbApprovals(user.id, user.role),
  ]);

  const projectOptions = projects.map((project) => ({
    id: project.id,
    code: project.code,
    name: project.name,
  }));

  return (
    <AppShell user={user}>
      <MaterialRequestPage
        data={data}
        filters={filters}
        projects={projectOptions}
        viewerRole={user.role}
        viewerId={user.id}
        actorName={user.name}
        pendingApprovals={pendingApprovals}
      />
    </AppShell>
  );
}
