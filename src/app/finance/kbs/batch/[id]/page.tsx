import { notFound } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { requireAuth } from '@/server/auth';
import { isAppError } from '@/server/errors';
import { getKbsBatch } from '@/server/kbs/batchService';
import { resolveKbsAccess, kbsRolesForProject } from '@/server/kbs/access';
import { KBS_BATCH_STATUS_LABELS, formatRupiahKbs, computeBatchTotals, effectiveBkkFinal, effectiveCfAcc } from '@/core/engine/kbs/batch';
import { Messages } from '../../ui';
import { submitKbsBatchAction, approveKbsBatchAction, rejectKbsBatchAction, revisionKbsBatchAction, markPaidKbsBatchAction, saveFinanceReviewBatchAction } from '../../batchActions';
import { SubmitButton } from '../../SubmitButton';

export const instant = false;

export default async function KbsBatchDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; error?: string }> }) {
  const user = await requireAuth();
  const { id } = await params;
  const { msg, error } = await searchParams;
  let batch: Awaited<ReturnType<typeof getKbsBatch>>;
  try { batch = await getKbsBatch(user, id); } catch (e) { if (isAppError(e) && e.status === 404) notFound(); throw e; }
  const access = await resolveKbsAccess(user);
  const roles = kbsRolesForProject(access, batch.projectId);
  const canSubmit = (roles.has('ADMIN_PROYEK') || roles.has('PM') || access.superadmin) && ['DRAFT', 'REVISION'].includes(batch.status);
  const canReview = (roles.has('KEUANGAN') || roles.has('HRD') || access.superadmin) && ['SUBMITTED', 'IN_REVIEW', 'REVISION'].includes(batch.status);
  const canApprove = (roles.has('DIREKSI') || access.superadmin) && batch.status === 'PENDING_APPROVAL';
  const canPay = (roles.has('KEUANGAN') || access.superadmin) && batch.status === 'APPROVED';

  const totals = computeBatchTotals({
    saldoAwalKbs: batch.saldoAwalKbs.toString(),
    realisasi: batch.realisasiItems.map((r) => ({ nominalKlaim: r.nominalKlaim.toString(), nominalFinal: r.nominalFinal?.toString() ?? null, statusHrd: r.statusHrd })),
    cashflow: batch.cashflowItems.map((c) => ({ nominalDiajukan: c.nominalDiajukan.toString(), nominalAcc: c.nominalAcc?.toString() ?? null, tipeBayar: c.tipeBayar })),
  });

  return (
    <AppShell user={user}>
      <div className="space-y-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Batch {batch.batchNo ?? '(Draft)'} — {batch.project.name}</h1>
            <p className="mt-1 text-sm text-slate-600">Siklus {batch.siklusKe} · Periode {batch.periodeMulai.toISOString().slice(0,10)} s/d {batch.periodeSelesai.toISOString().slice(0,10)} · Status: <span className="font-medium">{KBS_BATCH_STATUS_LABELS[batch.status]}</span></p>
          </div>
        </div>
        <Messages msg={msg} error={error} />

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {([
            ['Saldo Awal KBS', totals.sisaSaldoRiil.plus(totals.totalBkkFinal)],
            ['Total BKK Final', totals.totalBkkFinal],
            ['Sisa Saldo Riil', totals.sisaSaldoRiil],
            ['Transfer Bersih (TOPUP)', totals.nominalTransferBersih],
          ] as const).map(([label, val]) => (
            <Card key={label}><CardBody><div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div><div className="mt-2 text-xl font-semibold text-slate-900">{formatRupiahKbs(val)}</div></CardBody></Card>
          ))}
        </div>

        <Card>
          <CardHeader title="Ringkasan" description="Nominal dihitung otomatis oleh sistem (decimal.js)." />
          <CardBody className="grid gap-2 text-sm sm:grid-cols-2">
            <div>Total BKK Klaim: <span className="font-semibold">{formatRupiahKbs(totals.totalBkkKlaim)}</span></div>
            <div>Total BKK Final: <span className="font-semibold">{formatRupiahKbs(totals.totalBkkFinal)}</span></div>
            <div>Total CF Diajukan: <span className="font-semibold">{formatRupiahKbs(totals.totalCfDiajukan)}</span></div>
            <div>Total CF ACC: <span className="font-semibold">{formatRupiahKbs(totals.totalCfAcc)}</span></div>
            <div>Total CF ACC (TOPUP_KBS): <span className="font-semibold">{formatRupiahKbs(totals.totalCfAccTopup)}</span></div>
            <div>Total CF ACC (DIRECT_PAY): <span className="font-semibold">{formatRupiahKbs(totals.totalCfAccDirect)}</span></div>
          </CardBody>
        </Card>

        <form action={saveFinanceReviewBatchAction} className="space-y-4">
          <input type="hidden" name="batchId" value={batch.id} />
          <input type="hidden" name="version" value={batch.version} />

          <Card>
            <CardHeader title="Realisasi (BKK / LK)" description="Nominal klaim immutable setelah diajukan; koreksi di nominal final + alasan." />
            <CardBody>
              {batch.realisasiItems.length === 0 ? <p className="text-sm text-slate-500">Tidak ada realisasi (Siklus 1).</p> : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[900px] border-collapse text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600"><tr><th className="px-3 py-2">Uraian</th><th className="px-3 py-2">COA</th><th className="px-3 py-2 text-right">Klaim</th><th className="px-3 py-2 text-right">Final</th><th className="px-3 py-2">Alasan Koreksi</th><th className="px-3 py-2">HRD</th></tr></thead>
                    <tbody>
                      {batch.realisasiItems.map((r, i) => (
                        <tr key={r.id} className="border-t border-slate-100">
                          <td className="px-3 py-2">{r.uraian}<input type="hidden" name="real_id" value={r.id} /></td>
                          <td className="px-3 py-2">{r.coa ? `${r.coa.code} - ${r.coa.name}` : '-'}</td>
                          <td className="px-3 py-2 text-right num">{formatRupiahKbs(r.nominalKlaim.toString())}</td>
                          <td className="px-3 py-2 text-right">{canReview ? <input name="real_final" defaultValue={r.nominalFinal?.toString() ?? ''} className="w-32 rounded border border-slate-300 px-2 py-1 text-right text-sm" placeholder={r.nominalKlaim.toString()} /> : <span className="num">{formatRupiahKbs(effectiveBkkFinal({nominalKlaim:r.nominalKlaim.toString(), nominalFinal:r.nominalFinal?.toString() ?? null}).toString())}</span>}</td>
                          <td className="px-3 py-2">{canReview ? <input name="real_alasan" defaultValue={r.alasanKoreksi ?? ''} className="w-full rounded border border-slate-300 px-2 py-1 text-sm" placeholder="Wajib jika final beda" /> : (r.alasanKoreksi || '-')}</td>
                          <td className="px-3 py-2">{canReview ? <select name="real_hrd" defaultValue={r.statusHrd} className="rounded border border-slate-300 px-2 py-1 text-sm"><option value="NOT_REQUIRED">Tidak Perlu</option><option value="PENDING">Pending</option><option value="APPROVED">Disetujui</option><option value="REVISED">Direvisi</option></select> : r.statusHrd}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Rencana Cash Flow (CF)" description="TOPUP_KBS masuk kartel; DIRECT_PAY tidak masuk kartel." />
            <CardBody>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[1100px] border-collapse text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600"><tr><th className="px-3 py-2">Uraian</th><th className="px-3 py-2">COA</th><th className="px-3 py-2">Periode Beban</th><th className="px-3 py-2 text-right">Diajukan</th><th className="px-3 py-2 text-right">ACC</th><th className="px-3 py-2">Catatan Koreksi</th><th className="px-3 py-2">Tipe</th><th className="px-3 py-2">Kanal</th></tr></thead>
                  <tbody>
                    {batch.cashflowItems.map((c) => (
                      <tr key={c.id} className="border-t border-slate-100">
                        <td className="px-3 py-2">{c.uraian}<input type="hidden" name="cf_id" value={c.id} /></td>
                        <td className="px-3 py-2">{c.coa ? `${c.coa.code} - ${c.coa.name}` : '-'}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{c.periodeBebanMulai.toISOString().slice(0,10)} s/d {c.periodeBebanSelesai.toISOString().slice(0,10)}</td>
                        <td className="px-3 py-2 text-right num">{formatRupiahKbs(c.nominalDiajukan.toString())}</td>
                        <td className="px-3 py-2 text-right">{canReview ? <input name="cf_acc" defaultValue={c.nominalAcc?.toString() ?? ''} className="w-32 rounded border border-slate-300 px-2 py-1 text-right text-sm" placeholder={c.nominalDiajukan.toString()} /> : <span className="num">{formatRupiahKbs(effectiveCfAcc({nominalDiajukan:c.nominalDiajukan.toString(), nominalAcc:c.nominalAcc?.toString() ?? null}).toString())}</span>}</td>
                        <td className="px-3 py-2">{canReview ? <input name="cf_catatan" defaultValue={c.catatanKoreksi ?? ''} className="w-full rounded border border-slate-300 px-2 py-1 text-sm" placeholder="Wajib jika ACC beda" /> : (c.catatanKoreksi || '-')}</td>
                        <td className="px-3 py-2">{canReview ? <select name="cf_tipe" defaultValue={c.tipeBayar} className="rounded border border-slate-300 px-2 py-1 text-sm"><option value="TOPUP_KBS">TOPUP_KBS</option><option value="DIRECT_PAY">DIRECT_PAY</option></select> : c.tipeBayar}</td>
                        <td className="px-3 py-2">{canReview ? <select name="cf_kanal" defaultValue={c.kanalBayar ?? ''} className="rounded border border-slate-300 px-2 py-1 text-sm"><option value="">-</option><option value="SMEP">SMEP</option><option value="BU_LULUK">BU Luluk</option><option value="BU_REGINA">BU Regina</option><option value="KANTOR">Kantor</option></select> : (c.kanalBayar ?? '-')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>

          {canReview ? <div className="flex justify-end"><SubmitButton pendingLabel="Menyimpan...">Simpan Verifikasi Finance/HRD</SubmitButton></div> : null}
        </form>

        <div className="flex flex-wrap gap-2">
          {canSubmit ? <form action={submitKbsBatchAction}><input type="hidden" name="batchId" value={batch.id} /><input type="hidden" name="version" value={batch.version} /><SubmitButton pendingLabel="Mengajukan...">Ajukan Batch</SubmitButton></form> : null}
          {canApprove ? <form action={approveKbsBatchAction}><input type="hidden" name="batchId" value={batch.id} /><input type="hidden" name="version" value={batch.version} /><SubmitButton pendingLabel="Memproses...">Setujui (Direksi)</SubmitButton></form> : null}
          {canApprove ? <form action={revisionKbsBatchAction} className="flex items-center gap-2"><input type="hidden" name="batchId" value={batch.id} /><input type="hidden" name="version" value={batch.version} /><input name="reason" placeholder="Alasan revisi" className="rounded border border-slate-300 px-2 py-2 text-sm" /><SubmitButton variant="outline" pendingLabel="Memproses...">Minta Revisi</SubmitButton></form> : null}
          {canApprove ? <form action={rejectKbsBatchAction} className="flex items-center gap-2"><input type="hidden" name="batchId" value={batch.id} /><input type="hidden" name="version" value={batch.version} /><input name="reason" placeholder="Alasan tolak" className="rounded border border-slate-300 px-2 py-2 text-sm" /><SubmitButton variant="danger" pendingLabel="Memproses...">Tolak</SubmitButton></form> : null}
          {canPay ? <form action={markPaidKbsBatchAction} className="flex items-center gap-2"><input type="hidden" name="batchId" value={batch.id} /><input type="hidden" name="version" value={batch.version} /><input type="date" name="paidDate" required className="rounded border border-slate-300 px-2 py-2 text-sm" /><SubmitButton pendingLabel="Memproses...">Tandai PAID &amp; Posting Ledger</SubmitButton></form> : null}
        </div>

        {batch.status === 'PAID' ? <Alert tone="info" title="Batch terkunci (PAID)">Ledger sudah diposting. Koreksi hanya lewat mekanisme penyesuaian/jurnal balik (bukan edit langsung).</Alert> : null}
      </div>
    </AppShell>
  );
}
