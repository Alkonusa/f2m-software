import { ArrowLeft, FilePlus2 } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { requireAuth } from '@/server/auth';
import { listWritableProjects } from '@/server/kbs/service';

import { createSubmissionAction } from '../actions';
import NewSubmissionForm from '../NewSubmissionForm';
import { Messages } from '../ui';

export const instant = false;

interface Props {
  searchParams: Promise<{ msg?: string; error?: string }>;
}

export default async function BaruPage({ searchParams }: Props) {
  const user = await requireAuth();
  const { msg, error } = await searchParams;
  const projects = await listWritableProjects(user);

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="mb-1 flex items-center gap-2 text-sm text-slate-600">
              <Link
                href="/finance/kbs"
                className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:text-indigo-900"
              >
                <ArrowLeft aria-hidden className="size-4" />
                Kas Proyek Mingguan
              </Link>
            </div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900">
              <FilePlus2 aria-hidden className="size-6 text-indigo-600" />
              Pengajuan Baru
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Buat pengajuan kas mingguan lalu ajukan ke Keuangan atau simpan sebagai draft.
            </p>
          </div>
        </div>

        <Messages msg={msg} error={error} />

        {projects.length === 0 ? (
          <Alert tone="warning" title="Belum ada proyek yang dapat diajukan">
            Pastikan Anda terdaftar sebagai Admin Proyek (PIC/PM Proyek) pada proyek yang ingin
            diajukan.
          </Alert>
        ) : (
          <NewSubmissionForm projects={projects} action={createSubmissionAction} />
        )}
      </div>
    </AppShell>
  );
}
