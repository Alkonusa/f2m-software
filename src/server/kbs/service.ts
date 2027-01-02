// Layanan bisnis KBS: port dari src/app/actions.ts (versi KBS) ke pola utama
// (auth utama + akses per proyek + version/idempotency + error mapping).
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { db } from '@/server/db';
import {
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  ValidationError,
} from '@/server/errors';
import type { AuthUser } from '@/server/auth';
import {
  resolveKbsAccess,
  requireKbsProjectAccess,
  requireKbsRole,
  type KbsRole,
} from './access';
import {
  SOURCE_BY_LABEL,
  approvedItems,
  approvedTotal,
  financeOutcome,
  formatNomor,
  formatRupiah,
  newSubmissionSchema,
  financeReviewSchema,
  buildRekapCsv,
  subtotalsBySource,
  type TransferSourceLabel,
  type RekapRow,
} from '@/core/engine/kbs/alur-kas';
import type { KbsItem } from '@prisma/client';

type Tx = Prisma.TransactionClient;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseOrThrowZod<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: ZodError } }, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(result.error.issues[0]?.message ?? 'Data tidak valid.');
  }
  return result.data;
}

function assertAuth(user: AuthUser | null | undefined): AuthUser {
  if (!user) throw new UnauthorizedError();
  return user;
}

function isP2025(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';
}

/** Jalankan transaksi; P2025 pada update bersyarat version -> ConflictError (409). */
async function withVersionConflict<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await db.$transaction(fn);
  } catch (err) {
    if (isP2025(err)) throw new ConflictError('Data telah berubah, mohon muat ulang.');
    throw err;
  }
}

async function log(tx: Tx, submissionId: string | null, role: KbsRole, action: string, detail = '', actorId?: string, actorName?: string) {
  await tx.kbsActivityLog.create({
    data: {
      submissionId,
      actorId: actorId ?? null,
      actorName: actorName ?? null,
      actorRole: role,
      action,
      detail,
    },
  });
}

async function addHistory(tx: Tx, submissionId: string, text: string) {
  await tx.kbsHistory.create({ data: { submissionId, text } });
}

async function loadSubmission(id: string) {
  const s = await db.kbsSubmission.findUnique({
    where: { id },
    include: { items: { orderBy: { urutan: 'asc' } } },
  });
  if (!s) throw new NotFoundError('Data tidak ditemukan.');
  return s;
}

const requireStatus = (status: KbsStatusLike, expected: KbsStatusLike) => {
  if (status !== expected) {
    throw new ConflictError('Status pengajuan sudah berubah/tidak sesuai tahap ini.');
  }
};

type KbsStatusLike = 'DRAFT' | 'MENUNGGU_KEUANGAN' | 'DITOLAK_KEUANGAN' | 'DIAJUKAN_QS' | 'TIDAK_DISETUJUI_QS' | 'DISETUJUI_QS' | 'DISETUJUI_DIREKSI';

/** Alokasi nomor atomik: INSERT ON CONFLICT DO NOTHING + UPDATE … RETURNING dalam transaksi yang sama. */
async function allocateNumber(tx: Tx): Promise<string> {
  await tx.$executeRaw`INSERT INTO "kbs_counters" (id, seq) VALUES (1, 0) ON CONFLICT (id) DO NOTHING`;
  const rows = await tx.$queryRaw<{ seq: number }[]>`
    UPDATE "kbs_counters" SET seq = seq + 1 WHERE id = 1 RETURNING seq`;
  return formatNomor(rows[0].seq);
}

// ---------------------------------------------------------------------------
// createSubmission (idempotency via clientRequestId; nomor hanya untuk mode ajukan)
// ---------------------------------------------------------------------------

export interface CreateSubmissionInput {
  projectId: string;
  date: string;
  items: { keterangan: string; nominal: string }[];
  mode?: 'ajukan' | 'draft';
  clientRequestId?: string;
}

export async function createSubmission(user: AuthUser | null, input: CreateSubmissionInput) {
  const u = assertAuth(user);
  const parsed = parseOrThrowZod(newSubmissionSchema, input);
  const project = await db.project.findUnique({ where: { id: parsed.projectId } });
  if (!project) throw new ValidationError('Proyek wajib dipilih.');
  const createAccess = await requireKbsProjectAccess(u, parsed.projectId);
  requireKbsRole(createAccess, ['ADMIN_PROYEK'], parsed.projectId);

  // Idempotency: clientRequestId sudah ada -> kembalikan submission yang ada.
  if (input.clientRequestId) {
    const existing = await db.kbsSubmission.findUnique({
      where: { clientRequestId: input.clientRequestId },
      include: { items: { orderBy: { urutan: 'asc' } }, history: { orderBy: { at: 'asc' } } },
    });
    if (existing) return { idempotent: true, submission: existing };
  }

  const created = await withVersionConflict(async (tx) => {
    const mode = input.mode === 'draft' ? 'draft' : 'ajukan';
    const number = mode === 'ajukan' ? await allocateNumber(tx) : null;
    const status: KbsStatusLike = mode === 'ajukan' ? 'MENUNGGU_KEUANGAN' : 'DRAFT';
    const s = await tx.kbsSubmission.create({
      data: {
        number,
        projectId: parsed.projectId,
        version: 0,
        clientRequestId: input.clientRequestId ?? null,
        date: new Date(`${parsed.date}T00:00:00.000Z`),
        status,
        createdById: u.id,
        createdByName: u.name,
        items: {
          create: parsed.items.map((it, i) => ({
            keterangan: it.keterangan,
            nominal: new Prisma.Decimal(it.nominal),
            urutan: i,
          })),
        },
      },
    });
    await addHistory(
      tx,
      s.id,
      mode === 'ajukan' ? 'Diajukan Admin Proyek ke Keuangan' : 'Disimpan sebagai Draft oleh Admin Proyek',
    );
    await log(tx, s.id, 'ADMIN_PROYEK', mode === 'ajukan' ? 'SUBMISSION_SUBMITTED' : 'SUBMISSION_DRAFT_SAVED', number ?? '', u.id, u.name);
    return s;
  });
  return { idempotent: false, submission: created };
}

// ---------------------------------------------------------------------------
// saveFinanceReview
// ---------------------------------------------------------------------------

export interface ReviewRowInput {
  itemId: string;
  keputusan: 'DISETUJUI' | 'DITOLAK' | 'BELUM';
  sumber: string;
}

export async function saveFinanceReview(user: AuthUser | null, input: { submissionId: string; rows: ReviewRowInput[] }) {
  const u = assertAuth(user);
  const parsed = parseOrThrowZod(financeReviewSchema, {
    rows: input.rows.map((r) => ({ itemId: r.itemId, keputusan: r.keputusan, sumber: r.sumber })),
  });
  const s = await loadSubmission(input.submissionId);
  const access = await requireKbsProjectAccess(u, s.projectId);
  requireKbsRole(access, ['KEUANGAN'], s.projectId);
  requireStatus(s.status, 'MENUNGGU_KEUANGAN');
  const owned = new Set(s.items.map((i) => i.id));
  if (parsed.rows.some((r) => !owned.has(r.itemId))) {
    throw new ValidationError('Baris tidak termasuk pengajuan ini.');
  }

  // Simulasi untuk outcome (aturan engine, tanpa menulis DB).
  const outcome = financeOutcome(
    parsed.rows.map((r) => ({
      nominal: 0,
      keputusan: r.keputusan === 'BELUM' ? null : r.keputusan,
      sumberTransfer: r.keputusan === 'DISETUJUI' ? (SOURCE_BY_LABEL[r.sumber as TransferSourceLabel] as never) : null,
    })),
  );
  if (outcome === 'BELUM_ADA_KEPUTUSAN') throw new ValidationError('Belum ada keputusan pada baris mana pun.');

  await withVersionConflict(async (tx) => {
    await Promise.all(
      parsed.rows.map((r) =>
        tx.kbsItem.update({
          where: { id: r.itemId },
          data: {
            keputusan: r.keputusan === 'BELUM' ? null : r.keputusan,
            sumberTransfer: r.keputusan === 'DISETUJUI' ? (SOURCE_BY_LABEL[r.sumber as TransferSourceLabel] as never) : null,
          },
        }),
      ),
    );
    const disetujui = parsed.rows.filter((r) => r.keputusan === 'DISETUJUI').length;
    const ditolak = parsed.rows.filter((r) => r.keputusan === 'DITOLAK').length;
    if (outcome === 'DITOLAK_KEUANGAN') {
      await tx.kbsSubmission.update({
        where: { id: s.id, version: s.version },
        data: { status: 'DITOLAK_KEUANGAN', version: { increment: 1 } },
      });
      await addHistory(tx, s.id, 'Semua baris ditolak Keuangan');
      await log(tx, s.id, 'KEUANGAN', 'FINANCE_ALL_REJECTED', `ditolak=${ditolak}`, u.id, u.name);
    } else {
      await tx.kbsSubmission.update({
        where: { id: s.id, version: s.version },
        data: { version: { increment: 1 } },
      });
      await addHistory(tx, s.id, `Hasil pengecekan Keuangan disimpan — disetujui ${disetujui} baris, ditolak ${ditolak} baris`);
      await log(tx, s.id, 'KEUANGAN', 'FINANCE_REVIEW_SAVED', `disetujui=${disetujui} ditolak=${ditolak}`, u.id, u.name);
    }
  });
  return { outcome };
}

// ---------------------------------------------------------------------------
// forwardToQs
// ---------------------------------------------------------------------------

export async function forwardToQs(user: AuthUser | null, submissionId: string) {
  const u = assertAuth(user);
  const s = await loadSubmission(submissionId);
  const access = await requireKbsProjectAccess(u, s.projectId);
  requireKbsRole(access, ['KEUANGAN'], s.projectId);
  requireStatus(s.status, 'MENUNGGU_KEUANGAN');
  const approved = approvedItems(s.items);
  if (!approved.length) throw new ConflictError('Belum ada baris disetujui untuk diajukan ke QS.');
  await withVersionConflict(async (tx) => {
    await tx.kbsSubmission.update({
      where: { id: s.id, version: s.version },
      data: { status: 'DIAJUKAN_QS', version: { increment: 1 } },
    });
    await addHistory(tx, s.id, `Diajukan Keuangan ke QS, total disetujui ${formatRupiah(approvedTotal(s.items))}`);
    await log(tx, s.id, 'KEUANGAN', 'FORWARDED_TO_QS', '', u.id, u.name);
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// qsDecide
// ---------------------------------------------------------------------------

export async function qsDecide(
  user: AuthUser | null,
  submissionId: string,
  keputusan: 'DISETUJUI_QS' | 'TIDAK_DISETUJUI_QS',
  qsNote: string,
) {
  const u = assertAuth(user);
  if (!['DISETUJUI_QS', 'TIDAK_DISETUJUI_QS'].includes(keputusan)) {
    throw new ValidationError('Keputusan QS tidak valid.');
  }
  if (typeof qsNote !== 'string' || qsNote.trim().length > 500) {
    throw new ValidationError('Catatan QS maksimal 500 karakter.');
  }
  const s = await loadSubmission(submissionId);
  const access = await requireKbsProjectAccess(u, s.projectId);
  requireKbsRole(access, ['QS'], s.projectId);
  requireStatus(s.status, 'DIAJUKAN_QS');
  await withVersionConflict(async (tx) => {
    await tx.kbsSubmission.update({
      where: { id: s.id, version: s.version },
      data: { status: keputusan, qsNote: qsNote.trim(), version: { increment: 1 } },
    });
    await addHistory(
      tx,
      s.id,
      `${keputusan === 'DISETUJUI_QS' ? 'Disetujui QS' : 'Tidak disetujui QS'}${qsNote.trim() ? ` — catatan: ${qsNote.trim()}` : ''}`,
    );
    await log(tx, s.id, 'QS', keputusan === 'DISETUJUI_QS' ? 'QS_APPROVED' : 'QS_REJECTED', qsNote.trim(), u.id, u.name);
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// approveDireksi
// ---------------------------------------------------------------------------

export async function approveDireksi(user: AuthUser | null, submissionId: string) {
  const u = assertAuth(user);
  const s = await loadSubmission(submissionId);
  const access = await requireKbsProjectAccess(u, s.projectId);
  requireKbsRole(access, ['DIREKSI'], s.projectId);
  requireStatus(s.status, 'DISETUJUI_QS');
  await withVersionConflict(async (tx) => {
    await tx.kbsSubmission.update({
      where: { id: s.id, version: s.version },
      data: { status: 'DISETUJUI_DIREKSI', version: { increment: 1 } },
    });
    await addHistory(tx, s.id, 'Disetujui Direksi — masuk rekap');
    await log(tx, s.id, 'DIREKSI', 'DIRECTION_APPROVED', '', u.id, u.name);
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Query: daftar / detail / rekap (dibatasi oleh akses proyek)
// ---------------------------------------------------------------------------

export interface SubmissionWithProject {
  id: string;
  number: string | null;
  projectId: string;
  date: Date;
  status: string;
  qsNote: string;
  version: number;
  items: KbsItem[];
  history?: { id: string; text: string; at: Date }[];
  project: { id: string; name: string };
}

export async function listSubmissions(
  user: AuthUser | null,
  filters: { status?: string; projectId?: string } = {},
): Promise<SubmissionWithProject[]> {
  const u = assertAuth(user);
  const access = await resolveKbsAccess(u);
  const where: Prisma.KbsSubmissionWhereInput = {};
  if (filters.status) where.status = filters.status as never;
  if (filters.projectId) {
    if (!access.superadmin && !access.projects.has(filters.projectId)) {
      throw new ForbiddenError('Anda tidak memiliki akses ke proyek ini.');
    }
    where.projectId = filters.projectId;
  } else if (!access.superadmin) {
    where.projectId = { in: [...access.projects.keys()] };
  }
  return db.kbsSubmission.findMany({
    where,
    include: { project: true, items: true, history: { orderBy: { at: 'asc' } } },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getSubmission(user: AuthUser | null, id: string): Promise<SubmissionWithProject> {
  const u = assertAuth(user);
  const s = await loadSubmission(id);
  await requireKbsProjectAccess(u, s.projectId);
  return db.kbsSubmission.findUniqueOrThrow({
    where: { id },
    include: { project: true, items: { orderBy: { urutan: 'asc' } }, history: { orderBy: { at: 'asc' } } },
  });
}

export async function listRekap(
  user: AuthUser | null,
  from?: string,
  to?: string,
): Promise<SubmissionWithProject[]> {
  const u = assertAuth(user);
  const access = await resolveKbsAccess(u);
  requireKbsRole(access, ['DIREKSI']);
  const where: Prisma.KbsSubmissionWhereInput = { status: 'DISETUJUI_DIREKSI' };
  if (!access.superadmin) {
    const projectIds = [...access.projects.entries()]
      .filter(([, role]) => role === 'DIREKSI')
      .map(([projectId]) => projectId);
    where.projectId = { in: projectIds };
  }
  if (from || to) {
    where.date = {
      ...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}),
      ...(to ? { lte: new Date(`${to}T00:00:00.000Z`) } : {}),
    };
  }
  return db.kbsSubmission.findMany({
    where,
    include: { project: true, items: true },
    orderBy: { createdAt: 'desc' },
  });
}

export function rekapRows(rows: SubmissionWithProject[]): RekapRow[] {
  return rows.map((r) => ({
    number: r.number ?? '',
    date: r.date.toISOString().slice(0, 10),
    project: r.project.name,
    totalDisetujui: approvedTotal(r.items as KbsItem[]),
    perSumber: subtotalsBySource(r.items as KbsItem[]),
  }));
}

export function buildRekapCsvFile(rows: SubmissionWithProject[]): string {
  return '\ufeff' + buildRekapCsv(rekapRows(rows));
}

/** Proyek yang boleh dilihat user pada modul KBS. */
export async function listAccessibleProjects(user: AuthUser | null) {
  const u = assertAuth(user);
  const access = await resolveKbsAccess(u);
  if (access.superadmin) {
    return db.project.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } });
  }
  const projectIds = [...access.projects.keys()];
  if (projectIds.length === 0) return [];
  return db.project.findMany({
    where: { id: { in: projectIds } },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
}

/** Proyek tempat user boleh membuat pengajuan (ADMIN_PROYEK atau superadmin). */
export async function listWritableProjects(user: AuthUser | null) {
  const u = assertAuth(user);
  const access = await resolveKbsAccess(u);
  if (access.superadmin) {
    return db.project.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } });
  }
  const projectIds = [...access.projects.entries()]
    .filter(([, role]) => role === 'ADMIN_PROYEK')
    .map(([projectId]) => projectId);
  if (projectIds.length === 0) return [];
  return db.project.findMany({
    where: { id: { in: projectIds } },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
}
