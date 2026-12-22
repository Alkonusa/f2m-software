import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ProjectMasterDetail } from '@/components/master/project-master-detail';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { requireAuth } from '@/server/auth';
import { NotFoundError } from '@/server/errors';
import { getProjectMasterDetail } from '@/server/services';

export const metadata: Metadata = {
  title: 'Master Proyek',
  description: 'Identitas proyek, lead-time, dan ringkasan kontrak.',
};

export const instant = false;

export default async function MasterProjectEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireAuth();

  if (user.role !== 'ADMIN' && user.role !== 'ESTIMATOR') {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Master Proyek hanya dapat diakses oleh ADMIN dan ESTIMATOR.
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

  const { id } = await params;
  let project: Awaited<ReturnType<typeof getProjectMasterDetail>>;

  try {
    project = await getProjectMasterDetail(user.id, id);
  } catch (error) {
    if (error instanceof NotFoundError) {
      notFound();
    }

    throw error;
  }

  return (
    <AppShell user={user}>
      <ProjectMasterDetail project={project} />
    </AppShell>
  );
}
