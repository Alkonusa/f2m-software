import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ProjectWorkspace } from '@/components/projects/project-workspace';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { requireAuth } from '@/server/auth';
import { ForbiddenError, NotFoundError } from '@/server/errors';
import {
  getProjectCashFlow,
  getProjectDetail,
  listAssignableUsers,
  listContractBillings,
  listPeriodSnapshots,
  listProcurementMatrix,
  listProjectActivity,
} from '@/server/services';
import type { Role } from '@/lib/roles';

export const metadata: Metadata = {
  title: 'Workspace Proyek',
};

export const instant = false;

export default async function ProjectWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await requireAuth();
  const { id } = await params;
  const { tab } = await searchParams;
  const initialTab =
    tab === 'procurement' ||
    tab === 'cashflow' ||
    tab === 'closing' ||
    tab === 'billing'
      ? tab
      : 'master';

  let workspace: Awaited<ReturnType<typeof loadWorkspace>> | null = null;
  let forbiddenMessage: string | null = null;

  try {
    workspace = await loadWorkspace(user.id, user.role, id);
  } catch (error) {
    if (error instanceof NotFoundError) {
      notFound();
    }

    if (error instanceof ForbiddenError) {
      forbiddenMessage = error.message;
    } else {
      throw error;
    }
  }

  if (forbiddenMessage) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            {forbiddenMessage}
          </Alert>
          <Link href="/">
            <Button variant="outline">Kembali ke Portfolio Dashboard</Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  if (!workspace) {
    notFound();
  }

  const membership = workspace.project.members.find((member) => member.userId === user.id);
  const effectiveRole = (membership?.projectRole ?? user.role) as Role;

  return (
    <AppShell user={user}>
      <ProjectWorkspace
        user={user}
        project={workspace.project}
        procurement={workspace.procurement}
        cashFlow={workspace.cashFlow}
        billings={workspace.billings}
        snapshots={workspace.snapshots}
        activity={workspace.activity}
        users={workspace.users}
        effectiveRole={effectiveRole}
        initialTab={initialTab}
      />
    </AppShell>
  );
}

async function loadWorkspace(userId: string, role: Role, projectId: string) {
  const [project, procurement, cashFlow, billings, snapshots, activity, users] =
    await Promise.all([
      getProjectDetail(userId, projectId),
      listProcurementMatrix(userId, projectId),
      getProjectCashFlow(userId, projectId),
      listContractBillings(userId, projectId),
      listPeriodSnapshots(userId, projectId),
      // Audit trail hanya untuk ADMIN; role lain tidak perlu (dan tidak boleh) memuatnya.
      role === 'ADMIN'
        ? listProjectActivity(userId, projectId, 60)
        : Promise.resolve([]),
      role === 'ADMIN' ? listAssignableUsers(userId) : Promise.resolve(null),
    ]);

  return { project, procurement, cashFlow, billings, snapshots, activity, users };
}
