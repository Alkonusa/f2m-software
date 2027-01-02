import { AppShell } from '@/components/layout/app-shell';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/alert';
import { requireAuth } from '@/server/auth';
import { listBatchProjects, listKbsLedger, getKbsSaldo } from '@/server/kbs/batchService';
import { formatRupiahKbs } from '@/core/engine/kbs/batch';
import { Messages } from '../../ui';

export const instant = false;

export default async function KbsLedgerPage({ searchParams }: { searchParams: Promise<{ projectId?: string; from?: string; to?: string; msg?: string; error?: string }> }) {
  const user = await requireAuth();
  const { projectId, from, to, msg, error } = await searchParams;
  const projects = await listBatchProjects(user);
  const selected = projectId || projects[0]?.id || '';
  const rows = selected ? await listKbsLedger(user, selected, from, to) : [];
  const saldo = selected ? await getKbsSaldo(user, selected) : '0.00';

  return (
    <AppShell user={user}>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Kartu KBS (Ledger)</h1>
          <p className="mt-1 text-sm text-slate-600">Ledger read-only. Dibentuk otomatis saat batch berstatus PAID (CF/TOPUP_KBS = debet, realisasi BKK = kredit).</p>
        </div>
        <Messages msg={msg} error={error} />
        <Card>
          <CardHeader title="Filter" description={selected ? `Saldo berjalan terakhir: ${formatRupiahKbs(saldo)}` : 'Pilih proyek.'} />
          <CardBody>
            <form method="get" className="grid gap-3 sm:grid-cols-4 sm:items-end">
              <label className="block text-sm font-medium text-slate-700">Proyek
                <select name="projectId" defaultValue={selected} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label className="block text-sm font-medium text-slate-700">Dari<input type="date" name="from" defaultValue={from ?? ''} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
              <label className="block text-sm font-medium text-slate-700">Sampai<input type="date" name="to" defaultValue={to ?? ''} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
              <button type="submit" className="inline-flex h-10 items-center justify-center rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white">Tampilkan</button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Mutasi Kartu KBS" description="Hanya item TOPUP_KBS yang masuk debet. DIRECT_PAY tidak masuk ledger." />
          <CardBody>
            {rows.length === 0 ? <EmptyState title="Belum ada mutasi ledger" description="Ledger akan muncul setelah batch ditandai PAID." /> : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[900px] border-collapse text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <tr><th className="px-3 py-2">Tanggal</th><th className="px-3 py-2">Batch</th><th className="px-3 py-2">Tipe</th><th className="px-3 py-2">Keterangan</th><th className="px-3 py-2 text-right">Debet (CF)</th><th className="px-3 py-2 text-right">Kredit (LK)</th><th className="px-3 py-2 text-right">Saldo</th></tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} className="border-t border-slate-100">
                        <td className="px-3 py-2 whitespace-nowrap">{r.tanggal.toISOString().slice(0,10)}</td>
                        <td className="px-3 py-2">{r.batch.batchNo ?? '-'}</td>
                        <td className="px-3 py-2">{r.tipeTransaksi}</td>
                        <td className="px-3 py-2">{r.keterangan}</td>
                        <td className="px-3 py-2 text-right num">{formatRupiahKbs(r.debet.toString())}</td>
                        <td className="px-3 py-2 text-right num">{formatRupiahKbs(r.kredit.toString())}</td>
                        <td className="px-3 py-2 text-right num font-semibold">{formatRupiahKbs(r.runningBalance.toString())}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </AppShell>
  );
}
