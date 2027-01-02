import { AppShell } from '@/components/layout/app-shell';
import { requireAuth } from '@/server/auth';
import { listBatchProjects, listKbsEntities, listMasterCoaKbs } from '@/server/kbs/batchService';
import { createKbsBatchAction } from '../../batchActions';
import BatchForm from './BatchForm';
import { Messages } from '../../ui';

export const instant = false;

export default async function NewBatchPage({ searchParams }: { searchParams: Promise<{ error?: string; msg?: string }> }) {
  const user = await requireAuth();
  const { error, msg } = await searchParams;
  const [projects, coas, entities] = await Promise.all([listBatchProjects(user), listMasterCoaKbs(true), listKbsEntities(true)]);
  return (
    <AppShell user={user}>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Buat Batch KBS Baru</h1>
          <p className="mt-1 text-sm text-slate-600">Isi Rencana CF dan (untuk Siklus 2+) Realisasi BKK periode sebelumnya dalam satu batch.</p>
        </div>
        <Messages msg={msg} error={error} />
        <BatchForm projects={projects} coas={coas as any} entities={entities as any} action={createKbsBatchAction} />
      </div>
    </AppShell>
  );
}
