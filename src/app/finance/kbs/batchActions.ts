'use server';

import { redirect } from 'next/navigation';
import { requireAuth } from '@/server/auth';
import { isAppError } from '@/server/errors';
import {
  createKbsBatch,
  submitKbsBatch,
  saveFinanceReviewBatch,
  approveKbsBatch,
  rejectKbsBatch,
  requestRevisionKbsBatch,
  markKbsBatchPaid,
} from '@/server/kbs/batchService';

function isRedirectError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'digest' in err && String((err as { digest: unknown }).digest).startsWith('NEXT_REDIRECT');
}
function errorMessage(err: unknown): string {
  if (isAppError(err)) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return 'Terjadi kesalahan pada server. Silakan coba lagi.';
}
function fail(err: unknown, back: string): never {
  if (isRedirectError(err)) throw err;
  redirect(`${back}${back.includes('?') ? '&' : '?'}error=${encodeURIComponent(errorMessage(err))}`);
  throw new Error('unreachable');
}
const s = (fd: FormData, key: string) => String(fd.get(key) ?? '');
const all = (fd: FormData, key: string) => fd.getAll(key).map((v) => String(v));

export async function createKbsBatchAction(formData: FormData) {
  const back = '/finance/kbs/batch/baru';
  try {
    const user = await requireAuth();
    const mode = s(formData, 'mode'); // draft|submit
    const cfUraian = all(formData, 'cf_uraian');
    const cfNominal = all(formData, 'cf_nominal');
    const cfCoa = all(formData, 'cf_coaId');
    const cfMulai = all(formData, 'cf_mulai');
    const cfSelesai = all(formData, 'cf_selesai');
    const cfTipe = all(formData, 'cf_tipe');
    const cfKanal = all(formData, 'cf_kanal');
    const realUraian = all(formData, 'real_uraian');
    const realNominal = all(formData, 'real_nominal');
    const realCoa = all(formData, 'real_coaId');
    const payload = {
      projectId: s(formData, 'projectId'),
      entitasId: s(formData, 'entitasId') || null,
      siklusKe: Number(s(formData, 'siklusKe') || '1'),
      periodeMulai: s(formData, 'periodeMulai'),
      periodeSelesai: s(formData, 'periodeSelesai'),
      note: s(formData, 'note'),
      clientRequestId: s(formData, 'clientRequestId') || undefined,
      cashflow: cfUraian.map((uraian, i) => ({
        coaId: cfCoa[i] || null,
        uraian,
        periodeBebanMulai: cfMulai[i] || s(formData, 'periodeMulai'),
        periodeBebanSelesai: cfSelesai[i] || s(formData, 'periodeSelesai'),
        nominalDiajukan: cfNominal[i] || '0',
        tipeBayar: (cfTipe[i] || 'TOPUP_KBS') as 'TOPUP_KBS' | 'DIRECT_PAY',
        kanalBayar: (cfKanal[i] || null) as any,
      })),
      realisasi: realUraian.map((uraian, i) => ({
        coaId: realCoa[i] || null,
        uraian,
        nominalKlaim: realNominal[i] || '0',
        statusHrd: 'NOT_REQUIRED' as const,
      })),
    };
    const result = await createKbsBatch(user, payload);
    const batch = result.batch;
    if (mode === 'submit') {
      await submitKbsBatch(user, batch.id, batch.version);
      redirect(`/finance/kbs/batch/${batch.id}?msg=${encodeURIComponent('Batch KBS berhasil diajukan.')}`);
    }
    redirect(`/finance/kbs/batch/${batch.id}?msg=${encodeURIComponent('Draft batch KBS tersimpan.')}`);
  } catch (err) {
    fail(err, back);
  }
}

export async function submitKbsBatchAction(formData: FormData) {
  const id = s(formData, 'batchId');
  const back = `/finance/kbs/batch/${id}`;
  try {
    const user = await requireAuth();
    await submitKbsBatch(user, id, Number(s(formData, 'version')));
    redirect(`${back}?msg=${encodeURIComponent('Batch diajukan.')}`);
  } catch (err) { fail(err, back); }
}

export async function saveFinanceReviewBatchAction(formData: FormData) {
  const id = s(formData, 'batchId');
  const back = `/finance/kbs/batch/${id}`;
  try {
    const user = await requireAuth();
    const realIds = all(formData, 'real_id');
    const cfIds = all(formData, 'cf_id');
    await saveFinanceReviewBatch(user, {
      batchId: id,
      version: Number(s(formData, 'version')),
      realisasi: realIds.map((rid, i) => ({
        id: rid,
        nominalFinal: all(formData, 'real_final')[i] || null,
        alasanKoreksi: all(formData, 'real_alasan')[i] || null,
        statusHrd: (all(formData, 'real_hrd')[i] || 'NOT_REQUIRED') as any,
      })),
      cashflow: cfIds.map((cid, i) => ({
        id: cid,
        nominalAcc: all(formData, 'cf_acc')[i] || null,
        catatanKoreksi: all(formData, 'cf_catatan')[i] || null,
        tipeBayar: (all(formData, 'cf_tipe')[i] || 'TOPUP_KBS') as any,
        kanalBayar: (all(formData, 'cf_kanal')[i] || null) as any,
      })),
    });
    redirect(`${back}?msg=${encodeURIComponent('Verifikasi tersimpan.')}`);
  } catch (err) { fail(err, back); }
}

export async function approveKbsBatchAction(formData: FormData) {
  const id = s(formData, 'batchId'); const back = `/finance/kbs/batch/${id}`;
  try { const user = await requireAuth(); await approveKbsBatch(user, id, Number(s(formData, 'version'))); redirect(`${back}?msg=${encodeURIComponent('Batch disetujui Direksi.')}`); }
  catch (err) { fail(err, back); }
}
export async function rejectKbsBatchAction(formData: FormData) {
  const id = s(formData, 'batchId'); const back = `/finance/kbs/batch/${id}`;
  try { const user = await requireAuth(); await rejectKbsBatch(user, id, Number(s(formData, 'version')), s(formData, 'reason')); redirect(`${back}?msg=${encodeURIComponent('Batch ditolak.')}`); }
  catch (err) { fail(err, back); }
}
export async function revisionKbsBatchAction(formData: FormData) {
  const id = s(formData, 'batchId'); const back = `/finance/kbs/batch/${id}`;
  try { const user = await requireAuth(); await requestRevisionKbsBatch(user, id, Number(s(formData, 'version')), s(formData, 'reason')); redirect(`${back}?msg=${encodeURIComponent('Batch dikembalikan untuk revisi.')}`); }
  catch (err) { fail(err, back); }
}
export async function markPaidKbsBatchAction(formData: FormData) {
  const id = s(formData, 'batchId'); const back = `/finance/kbs/batch/${id}`;
  try { const user = await requireAuth(); await markKbsBatchPaid(user, id, Number(s(formData, 'version')), s(formData, 'paidDate')); redirect(`${back}?msg=${encodeURIComponent('Batch ditandai PAID dan ledger diposting.')}`); }
  catch (err) { fail(err, back); }
}
