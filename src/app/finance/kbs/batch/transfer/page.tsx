import Decimal from 'decimal.js';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/alert';
import { requireAuth } from '@/server/auth';
import { listTransferQueue } from '@/server/kbs/batchService';
import { formatRupiahKbs, effectiveCfAcc } from '@/core/engine/kbs/batch';
import { Messages } from '../../ui';

export const instant = false;

export default async function TransferQueuePage({ searchParams }: { searchParams: Promise<{ msg?: string; error?: string; kanalBayar?: string }> }) {
  const user = await requireAuth();
  const { msg, error, kanalBayar } = await searchParams;
  const rows = await listTransferQueue(user, { kanalBayar: kanalBayar || undefined }) as any[];
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const key = `${r.batch.entitas?.name ?? '(Tanpa Entitas)'}|||${r.kanalBayar ?? '(Tanpa Kanal)'}`;
    const arr = groups.get(key) ?? [];
    arr.push(r);
    groups.set(key, arr);
  }

  return (
    <AppShell user={user}>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Antrean Transfer KBS</h1>
          <p className="mt-1 text-sm text-slate-600">Pengelompokan per Entitas/PT dan Kanal Bayar. Batch harus APPROVED/PAID.</p>
        </div>
        <Messages msg={msg} error={error} />
        <form method="get" className="flex gap-2 items-end">
          <label className="block text-sm font-medium text-slate-700">Kanal
            <select name="kanalBayar" defaultValue={kanalBayar ?? ''} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Semua</option>
              <option value="SMEP">SMEP</option><option value="BU_LULUK">BU Luluk</option><option value="BU_REGINA">BU Regina</option><option value="KANTOR">Kantor</option>
            </select>
          </label>
          <button type="submit" className="inline-flex h-10 items-center rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white">Filter</button>
        </form>
        {rows.length === 0 ? <EmptyState title="Belum ada antrean transfer" description="Batch yang sudah APPROVED/PAID akan muncul di sini." /> : (
          [...groups.entries()].map(([key, items]) => {
            const [entitas, kanal] = key.split('|||');
            const total = items.reduce((a: Decimal, it: any) => a.plus(effectiveCfAcc({ nominalDiajukan: it.nominalDiajukan.toString(), nominalAcc: it.nominalAcc?.toString() ?? null })), new Decimal(0));
            return (
              <Card key={key}>
                <CardHeader title={`${entitas} — ${kanal}`} description={`Total item: ${items.length} · Total ACC: ${formatRupiahKbs(total)}`} />
                <CardBody>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[900px] border-collapse text-sm">
                      <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600"><tr><th className="px-3 py-2">Batch</th><th className="px-3 py-2">Proyek</th><th className="px-3 py-2">Uraian</th><th className="px-3 py-2">Tipe</th><th className="px-3 py-2 text-right">Nominal ACC</th><th className="px-3 py-2">Status Transfer</th></tr></thead>
                      <tbody>
                        {items.map((it) => (
                          <tr key={it.id} className="border-t border-slate-100">
                            <td className="px-3 py-2">{it.batch.batchNo ?? '(Draft)'}</td>
                            <td className="px-3 py-2">{it.batch.project.name}</td>
                            <td className="px-3 py-2">{it.uraian}</td>
                            <td className="px-3 py-2">{it.tipeBayar}</td>
                            <td className="px-3 py-2 text-right num">{formatRupiahKbs(effectiveCfAcc({ nominalDiajukan: it.nominalDiajukan.toString(), nominalAcc: it.nominalAcc?.toString() ?? null }).toString())}</td>
                            <td className="px-3 py-2">{it.statusTransfer}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardBody>
              </Card>
            );
          })
        )}
      </div>
    </AppShell>
  );
}
