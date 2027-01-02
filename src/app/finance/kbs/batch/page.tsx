import Link from 'next/link';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, EmptyState } from '@/components/ui/alert';
import { requireAuth } from '@/server/auth';
import { isAppError } from '@/server/errors';
import { listKbsBatches, listBatchProjects } from '@/server/kbs/batchService';
import { KBS_BATCH_STATUS_LABELS, formatRupiahKbs } from '@/core/engine/kbs/batch';
import { Messages } from '../ui';

export const instant = false;

export default async function KbsBatchListPage({ searchParams }: { searchParams: Promise<{ status?: string; projectId?: string; msg?: string; error?: string }> }) {
  const user = await requireAuth();
  const { status, projectId, msg, error } = await searchParams;
  let rows: Awaited<ReturnType<typeof listKbsBatches>> = [];
  let loadError: string | null = null;
  try { rows = await listKbsBatches(user, { status, projectId }); } catch (e) { loadError = isAppError(e) ? e.message : 'Gagal memuat data.'; }
  const projects = await listBatchProjects(user);
  const statuses = Object.entries(KBS_BATCH_STATUS_LABELS);

  return (
    <AppShell user={user}>
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">KBS & Cashflow (Batch/Siklus)</h1>
            <p className="mt-1 text-sm text-slate-600">Pengajuan kas proyek per batch: realisasi BKK + rencana CF, verifikasi, approval, dan posting ledger saat PAID.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/finance/kbs/batch/baru" className="inline-flex h-10 items-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">Buat Batch Baru</Link>
            <Link href="/finance/kbs/batch/transfer" className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">Antrean Transfer</Link>
            <Link href="/finance/kbs/batch/ledger" className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">Kartu KBS</Link>
          </div>
        </div>
        <Messages msg={msg} error={error} />
        {loadError ? <Alert tone="danger" title="Gagal memuat data">{loadError}</Alert> : (
          <Card>
            <CardHeader title="Daftar Batch KBS" description="Satu batch = satu siklus kas proyek (Siklus 1 atau gabungan realisasi+CF Siklus 2+)." />
            <CardBody className="space-y-4">
              <form method="get" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <label className="block text-sm font-medium text-slate-700">Status
                  <select name="status" defaultValue={status ?? ''} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="">Semua status</option>
                    {statuses.map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <label className="block text-sm font-medium text-slate-700">Proyek
                  <select name="projectId" defaultValue={projectId ?? ''} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="">Semua proyek</option>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <button type="submit" className="inline-flex h-10 items-center justify-center rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800">Terapkan</button>
              </form>
              {rows.length === 0 ? <EmptyState title="Belum ada batch" description="Buat batch baru untuk memulai siklus kas proyek." /> : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[1000px] border-collapse text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-4 py-3">No. Batch</th>
                        <th className="px-4 py-3">Proyek</th>
                        <th className="px-4 py-3">Siklus</th>
                        <th className="px-4 py-3">Periode</th>
                        <th className="px-4 py-3 text-right">Total CF ACC</th>
                        <th className="px-4 py-3 text-right">Transfer Bersih</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-semibold"><Link className="text-indigo-700 hover:underline" href={`/finance/kbs/batch/${r.id}`}>{r.batchNo ?? '(Draft)'}</Link></td>
                          <td className="px-4 py-3">{r.project.name}</td>
                          <td className="px-4 py-3">Siklus {r.siklusKe}</td>
                          <td className="px-4 py-3 whitespace-nowrap">{r.periodeMulai.toISOString().slice(0,10)} s/d {r.periodeSelesai.toISOString().slice(0,10)}</td>
                          <td className="px-4 py-3 text-right num">{formatRupiahKbs(r.totalCfAcc.toString())}</td>
                          <td className="px-4 py-3 text-right num font-semibold">{formatRupiahKbs(r.nominalTransferBersih.toString())}</td>
                          <td className="px-4 py-3"><span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{KBS_BATCH_STATUS_LABELS[r.status]}</span></td>
                          <td className="px-4 py-3"><Link className="text-indigo-700 hover:underline" href={`/finance/kbs/batch/${r.id}`}>Detail</Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
