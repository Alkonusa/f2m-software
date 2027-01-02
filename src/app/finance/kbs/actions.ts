'use server';

// Adapter server actions untuk modul KBS (port dari src/app/actions.ts KBS).
// Memakai service di src/server/kbs/service.ts; redirect dengan pesan UI Bahasa Indonesia.
import { redirect } from 'next/navigation';
import { requireAuth } from '@/server/auth';
import {
  createSubmission,
  saveFinanceReview,
  forwardToQs,
  qsDecide,
  approveDireksi,
  type ReviewRowInput,
} from '@/server/kbs/service';
import { isAppError } from '@/server/errors';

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
  const message = errorMessage(err);
  redirect(`${back}${back.includes('?') ? '&' : '?'}error=${encodeURIComponent(message)}`);
  throw new Error('unreachable');
}

function formString(formData: FormData, key: string): string {
  return String(formData.get(key) ?? '');
}

// ---------------------------------------------------------------------------
// Buat / simpan draft pengajuan
// ---------------------------------------------------------------------------

export async function createSubmissionAction(formData: FormData) {
  const back = '/finance/kbs/baru';
  try {
    const user = await requireAuth();
    const mode: 'ajukan' | 'draft' = formString(formData, 'mode') === 'draft' ? 'draft' : 'ajukan';
    const keterangan = formData.getAll('keterangan') as string[];
    const nominal = formData.getAll('nominal') as string[];
    const input = {
      projectId: formString(formData, 'projectId'),
      date: formString(formData, 'date'),
      items: keterangan.map((k, i) => ({ keterangan: k, nominal: nominal[i] ?? '' })),
      mode,
      clientRequestId: formString(formData, 'clientRequestId') || undefined,
    };
    const result = await createSubmission(user, input);
    if (result.idempotent) {
      redirect(`/finance/kbs/daftar?msg=${encodeURIComponent('Pengajuan sudah ada (idempotent).')}`);
    }
    const s = result.submission;
    if (mode === 'ajukan') {
      redirect(`/finance/kbs/daftar/${s.id}?msg=${encodeURIComponent('Pengajuan tersimpan dan menunggu Keuangan.')}`);
    }
    redirect(`/finance/kbs/daftar?msg=${encodeURIComponent('Draft tersimpan. Belum bernomor dan belum terkirim ke Keuangan.')}`);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    fail(err, back);
  }
}

// ---------------------------------------------------------------------------
// Simpan hasil pengecekan Keuangan
// ---------------------------------------------------------------------------

export async function saveFinanceReviewAction(formData: FormData) {
  const id = formString(formData, 'submissionId');
  const back = id ? `/finance/kbs/daftar/${id}` : '/finance/kbs/daftar';
  try {
    const user = await requireAuth();
    const itemIds = formData.getAll('itemId') as string[];
    const sources = formData.getAll('sumber');
    const rows = itemIds.map((itemId, i) => ({
      itemId,
      keputusan: ((formData.get(`keputusan-${i}`) as string) ?? 'BELUM') as ReviewRowInput['keputusan'],
      sumber: String(sources[i] ?? ''),
    }));
    await saveFinanceReview(user, { submissionId: id, rows });
    redirect(`${back}?hasil=1`);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    fail(err, back);
  }
}

// ---------------------------------------------------------------------------
// Ajukan ke QS
// ---------------------------------------------------------------------------

export async function forwardToQsAction(formData: FormData) {
  const back = '/finance/kbs/daftar';
  try {
    const user = await requireAuth();
    const id = formString(formData, 'submissionId');
    await forwardToQs(user, id);
    redirect(`/finance/kbs/qs?msg=${encodeURIComponent('Pengajuan diajukan ke QS.')}`);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    fail(err, back);
  }
}

// ---------------------------------------------------------------------------
// Keputusan QS
// ---------------------------------------------------------------------------

export async function qsDecideAction(formData: FormData) {
  const back = '/finance/kbs/qs';
  try {
    const user = await requireAuth();
    const id = formString(formData, 'submissionId');
    const keputusan = formString(formData, 'keputusan');
    const qsNote = formString(formData, 'qsNote');
    await qsDecide(user, id, keputusan as 'DISETUJUI_QS' | 'TIDAK_DISETUJUI_QS', qsNote);
    redirect(`/finance/kbs/qs?msg=${encodeURIComponent('Keputusan QS tersimpan.')}`);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    fail(err, back);
  }
}

// ---------------------------------------------------------------------------
// Approve ke Direksi
// ---------------------------------------------------------------------------

export async function approveDireksiAction(formData: FormData) {
  const back = '/finance/kbs';
  try {
    const user = await requireAuth();
    const id = formString(formData, 'submissionId');
    await approveDireksi(user, id);
    const next = formString(formData, 'next') || '/finance/kbs';
    redirect(`${next}${next.includes('?') ? '&' : '?'}msg=${encodeURIComponent('Pengajuan disetujui Direksi dan masuk rekap.')}`);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    fail(err, back);
  }
}
