import { Prisma, KbsBatchStatus, KbsHrdStatus, KbsPaymentType, KbsBatchTransferStatus } from '@prisma/client';
import Decimal from 'decimal.js';
import { z } from 'zod';
import { db } from '@/server/db';
import { UnauthorizedError, ForbiddenError, NotFoundError, ConflictError, ValidationError } from '@/server/errors';
import type { AuthUser } from '@/server/auth';
import { resolveKbsAccess, requireKbsProjectAccess, requireKbsRole, type KbsRole } from './access';
import {
  computeBatchTotals,
  createKbsBatchSchema,
  reviewKbsBatchSchema,
  canSubmitBatch,
  canMoveToPendingApproval,
  canApproveBatch,
  canMarkPaid,
  isBatchLocked,
  findOverlappingClaims,
  buildLedgerRowsForPaidBatch,
  applyRunningBalance,
  formatAkp,
  type CreateKbsBatchInput,
  type ReviewKbsBatchInput,
} from '@/core/engine/kbs/batch';

type Tx = Prisma.TransactionClient;

function assertAuth(user: AuthUser | null | undefined): AuthUser {
  if (!user) throw new UnauthorizedError();
  return user;
}
function isP2025(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';
}
function isP2002(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}
function parseZod<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: z.ZodError } }, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw new ValidationError(r.error.issues[0]?.message ?? 'Data tidak valid.');
  return r.data;
}
async function withConflict<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await db.$transaction(fn);
  } catch (err) {
    if (isP2025(err)) throw new ConflictError('Data telah berubah, mohon muat ulang.');
    if (isP2002(err)) throw new ConflictError('Data duplikat / sudah ada.');
    throw err;
  }
}
async function audit(tx: Tx, data: { batchId?: string | null; actorId?: string; actorName?: string; actorRole: string; action: string; before?: unknown; after?: unknown; note?: string }) {
  await tx.kbsBatchAuditLog.create({
    data: {
      batchId: data.batchId ?? null,
      actorId: data.actorId ?? null,
      actorName: data.actorName ?? null,
      actorRole: data.actorRole,
      action: data.action,
      before: data.before as Prisma.InputJsonValue ?? undefined,
      after: data.after as Prisma.InputJsonValue ?? undefined,
      note: data.note ?? '',
    },
  });
}

const BATCH_INCLUDE = {
  project: { select: { id: true, name: true } },
  entitas: true,
  realisasiItems: { orderBy: { urutan: 'asc' as const }, include: { coa: true } },
  cashflowItems: { orderBy: { urutan: 'asc' as const }, include: { coa: true } },
} satisfies Prisma.KbsBatchInclude;

async function loadBatch(id: string) {
  const batch = await db.kbsBatch.findUnique({ where: { id }, include: BATCH_INCLUDE });
  if (!batch) throw new NotFoundError('Batch KBS tidak ditemukan.');
  return batch;
}

function decimalToString(v: Decimal | Prisma.Decimal | null | undefined): string {
  if (v == null) return '0';
  return new Decimal(v as unknown as Decimal.Value).toFixed(2);
}

function computeAndSnapshot(batch: {
  saldoAwalKbs: Prisma.Decimal | Decimal;
  realisasiItems: Array<{ nominalKlaim: Prisma.Decimal; nominalFinal: Prisma.Decimal | null; statusHrd: KbsHrdStatus }>;
  cashflowItems: Array<{ nominalDiajukan: Prisma.Decimal; nominalAcc: Prisma.Decimal | null; tipeBayar: KbsPaymentType }>;
}) {
  return computeBatchTotals({
    saldoAwalKbs: new Decimal(batch.saldoAwalKbs.toString()),
    realisasi: batch.realisasiItems.map((r) => ({
      nominalKlaim: new Decimal(r.nominalKlaim.toString()),
      nominalFinal: r.nominalFinal ? new Decimal(r.nominalFinal.toString()) : null,
      statusHrd: r.statusHrd,
    })),
    cashflow: batch.cashflowItems.map((c) => ({
      nominalDiajukan: new Decimal(c.nominalDiajukan.toString()),
      nominalAcc: c.nominalAcc ? new Decimal(c.nominalAcc.toString()) : null,
      tipeBayar: c.tipeBayar,
    })),
  });
}

function totalsData(t: ReturnType<typeof computeBatchTotals>) {
  return {
    totalBkkKlaim: t.totalBkkKlaim.toFixed(2),
    totalBkkFinal: t.totalBkkFinal.toFixed(2),
    sisaSaldoRiil: t.sisaSaldoRiil.toFixed(2),
    totalCfDiajukan: t.totalCfDiajukan.toFixed(2),
    totalCfAcc: t.totalCfAcc.toFixed(2),
    nominalTransferBersih: t.nominalTransferBersih.toFixed(2),
  };
}

async function assertNoOverlap(tx: Tx, projectId: string, batchId: string | null, cashflow: CreateKbsBatchInput['cashflow']) {
  const coaIds = cashflow.map((c) => c.coaId).filter((x): x is string => !!x);
  if (coaIds.length === 0) return;
  const existing = await tx.kbsCashflowItem.findMany({
    where: {
      coaId: { in: coaIds },
      batch: {
        projectId,
        status: { in: ['DRAFT', 'SUBMITTED', 'IN_REVIEW', 'PENDING_APPROVAL', 'REVISION', 'APPROVED', 'PAID'] },
        ...(batchId ? { id: { not: batchId } } : {}),
      },
    },
    select: {
      batchId: true,
      coaId: true,
      periodeBebanMulai: true,
      periodeBebanSelesai: true,
      batch: { select: { status: true, projectId: true } },
    },
  });
  const conflicts = findOverlappingClaims(
    projectId,
    cashflow.map((c) => ({ coaId: c.coaId ?? null, periodeBebanMulai: c.periodeBebanMulai, periodeBebanSelesai: c.periodeBebanSelesai })),
    existing.map((e) => ({
      projectId: e.batch.projectId,
      coaId: e.coaId,
      periodeBebanMulai: e.periodeBebanMulai.toISOString().slice(0, 10),
      periodeBebanSelesai: e.periodeBebanSelesai.toISOString().slice(0, 10),
      batchId: e.batchId,
      batchStatus: e.batch.status as any,
    })),
  );
  if (conflicts.length > 0) {
    throw new ConflictError(`Terdeteksi pengajuan periode ganda (double-claim) pada item CF baris ${conflicts[0].index + 1} untuk COA/proyek/periode yang sama.`);
  }
}

async function getSaldoAwalKbs(tx: Tx, projectId: string): Promise<Decimal> {
  const last = await tx.kbsLedgerEntry.findFirst({
    where: { projectId },
    orderBy: [{ tanggal: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    select: { runningBalance: true },
  });
  if (last) return new Decimal(last.runningBalance as unknown as Decimal.Value);
  // fallback ke opening balance modul Admin Proyek bila ada
  const opening = await tx.projectOpeningBalance.findUnique({ where: { projectId }, select: { amount: true } });
  return opening ? new Decimal(opening.amount as unknown as Decimal.Value) : new Decimal(0);
}

async function allocateBatchNo(tx: Tx): Promise<string> {
  await tx.$executeRaw`INSERT INTO "kbs_counters" (id, seq) VALUES (1, 0) ON CONFLICT (id) DO NOTHING`;
  const rows = await tx.$queryRaw<{ seq: number }[]>`UPDATE "kbs_counters" SET seq = seq + 1 WHERE id = 1 RETURNING seq`;
  return formatAkp(rows[0].seq);
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export async function listKbsBatches(user: AuthUser | null, filters: { status?: string; projectId?: string } = {}) {
  const u = assertAuth(user);
  const access = await resolveKbsAccess(u);
  const where: Prisma.KbsBatchWhereInput = {};
  if (filters.status) where.status = filters.status as KbsBatchStatus;
  if (filters.projectId) {
    if (!access.superadmin && !access.projects.has(filters.projectId) && !access.projectRoles.has(filters.projectId)) {
      throw new ForbiddenError('Anda tidak memiliki akses ke proyek ini.');
    }
    where.projectId = filters.projectId;
  } else if (!access.superadmin) {
    where.projectId = { in: [...new Set([...access.projects.keys(), ...access.projectRoles.keys()])] };
  }
  return db.kbsBatch.findMany({ where, include: BATCH_INCLUDE, orderBy: { createdAt: 'desc' } });
}

export async function getKbsBatch(user: AuthUser | null, id: string) {
  const u = assertAuth(user);
  const batch = await loadBatch(id);
  await requireKbsProjectAccess(u, batch.projectId);
  return batch;
}

export async function listBatchProjects(user: AuthUser | null) {
  const u = assertAuth(user);
  const access = await resolveKbsAccess(u);
  if (access.superadmin) return db.project.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } });
  const ids = [...new Set([...access.projects.keys(), ...access.projectRoles.keys()])];
  if (ids.length === 0) return [];
  return db.project.findMany({ where: { id: { in: ids } }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
}

export async function listMasterCoaKbs(activeOnly = true) {
  return db.masterCoaKbs.findMany({ where: activeOnly ? { active: true } : undefined, orderBy: [{ code: 'asc' }] });
}

export async function listKbsEntities(activeOnly = true) {
  return db.kbsEntity.findMany({ where: activeOnly ? { active: true } : undefined, orderBy: [{ name: 'asc' }] });
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export async function createKbsBatch(user: AuthUser | null, input: unknown) {
  const u = assertAuth(user);
  const parsed = parseZod(createKbsBatchSchema, input);
  const access = await requireKbsProjectAccess(u, parsed.projectId);
  requireKbsRole(access, ['ADMIN_PROYEK', 'PM'], parsed.projectId);

  if (parsed.clientRequestId) {
    const existing = await db.kbsBatch.findUnique({ where: { clientRequestId: parsed.clientRequestId }, include: BATCH_INCLUDE });
    if (existing) return { idempotent: true as const, batch: existing };
  }

  const batch = await withConflict(async (tx) => {
    const project = await tx.project.findUnique({ where: { id: parsed.projectId }, select: { id: true } });
    if (!project) throw new ValidationError('Proyek tidak ditemukan.');
    await assertNoOverlap(tx, parsed.projectId, null, parsed.cashflow);
    const saldoAwal = await getSaldoAwalKbs(tx, parsed.projectId);
    const totals = computeBatchTotals({
      saldoAwalKbs: saldoAwal,
      realisasi: parsed.realisasi.map((r) => ({ nominalKlaim: r.nominalKlaim, nominalFinal: r.nominalFinal ?? null, statusHrd: r.statusHrd })),
      cashflow: parsed.cashflow.map((c) => ({ nominalDiajukan: c.nominalDiajukan, nominalAcc: c.nominalAcc ?? null, tipeBayar: c.tipeBayar })),
    });
    const created = await tx.kbsBatch.create({
      data: {
        projectId: parsed.projectId,
        entitasId: parsed.entitasId || null,
        siklusKe: parsed.siklusKe,
        periodeMulai: new Date(`${parsed.periodeMulai}T00:00:00.000Z`),
        periodeSelesai: new Date(`${parsed.periodeSelesai}T00:00:00.000Z`),
        status: 'DRAFT',
        saldoAwalKbs: saldoAwal.toFixed(2),
        ...totalsData(totals),
        clientRequestId: parsed.clientRequestId || null,
        createdById: u.id,
        createdByName: u.name,
        note: parsed.note ?? '',
        realisasiItems: {
          create: parsed.realisasi.map((r, i) => ({
            coaId: r.coaId || null,
            uraian: r.uraian,
            nominalKlaim: new Prisma.Decimal(r.nominalKlaim),
            nominalFinal: r.nominalFinal ? new Prisma.Decimal(r.nominalFinal) : null,
            alasanKoreksi: r.alasanKoreksi || null,
            statusHrd: r.statusHrd as KbsHrdStatus,
            fileBon: r.fileBon || null,
            refCfItemLaluId: r.refCfItemLaluId || null,
            urutan: i,
          })),
        },
        cashflowItems: {
          create: parsed.cashflow.map((c, i) => ({
            coaId: c.coaId || null,
            uraian: c.uraian,
            periodeBebanMulai: new Date(`${c.periodeBebanMulai}T00:00:00.000Z`),
            periodeBebanSelesai: new Date(`${c.periodeBebanSelesai}T00:00:00.000Z`),
            nominalDiajukan: new Prisma.Decimal(c.nominalDiajukan),
            nominalAcc: c.nominalAcc ? new Prisma.Decimal(c.nominalAcc) : null,
            catatanKoreksi: c.catatanKoreksi || null,
            tipeBayar: c.tipeBayar as KbsPaymentType,
            kanalBayar: (c.kanalBayar as any) || null,
            penerimaNama: c.penerimaNama || null,
            penerimaRekening: c.penerimaRekening || null,
            urutan: i,
          })),
        },
      },
      include: BATCH_INCLUDE,
    });
    await audit(tx, { batchId: created.id, actorId: u.id, actorName: u.name, actorRole: 'ADMIN_PROYEK', action: 'BATCH_CREATED', after: { batchNo: created.batchNo, siklusKe: created.siklusKe } });
    return created;
  });
  return { idempotent: false as const, batch };
}

export async function submitKbsBatch(user: AuthUser | null, batchId: string, version: number) {
  const u = assertAuth(user);
  const batch = await loadBatch(batchId);
  const access = await requireKbsProjectAccess(u, batch.projectId);
  requireKbsRole(access, ['ADMIN_PROYEK', 'PM'], batch.projectId);
  const check = canSubmitBatch(batch.status as any, batch.siklusKe, batch.realisasiItems.length);
  if (!check.ok) throw new ConflictError(check.reason);

  return withConflict(async (tx) => {
    const fresh = await tx.kbsBatch.findUnique({ where: { id: batchId }, include: { realisasiItems: true, cashflowItems: true } });
    if (!fresh) throw new NotFoundError('Batch KBS tidak ditemukan.');
    if (fresh.version !== version) throw new ConflictError('Data telah berubah, mohon muat ulang.');
    // anti double claim saat submit juga
    await assertNoOverlap(tx, fresh.projectId, fresh.id, fresh.cashflowItems.map((c) => ({
      coaId: c.coaId, uraian: c.uraian, periodeBebanMulai: c.periodeBebanMulai.toISOString().slice(0, 10), periodeBebanSelesai: c.periodeBebanSelesai.toISOString().slice(0, 10), nominalDiajukan: decimalToString(c.nominalDiajukan), nominalAcc: c.nominalAcc ? decimalToString(c.nominalAcc) : null, catatanKoreksi: c.catatanKoreksi, tipeBayar: c.tipeBayar, kanalBayar: c.kanalBayar, penerimaNama: c.penerimaNama, penerimaRekening: c.penerimaRekening,
    })) as any);
    const batchNo = fresh.batchNo ?? await allocateBatchNo(tx);
    const totals = computeAndSnapshot(fresh as any);
    const updated = await tx.kbsBatch.update({
      where: { id: batchId, version },
      data: {
        batchNo,
        status: 'SUBMITTED',
        submittedById: u.id,
        submittedAt: new Date(),
        version: { increment: 1 },
        ...totalsData(totals),
      },
      include: BATCH_INCLUDE,
    });
    await audit(tx, { batchId, actorId: u.id, actorName: u.name, actorRole: 'ADMIN_PROYEK', action: 'BATCH_SUBMITTED', before: { status: fresh.status }, after: { status: 'SUBMITTED', batchNo } });
    return updated;
  });
}

export async function saveFinanceReviewBatch(user: AuthUser | null, input: unknown) {
  const u = assertAuth(user);
  const parsed = parseZod(reviewKbsBatchSchema, input);
  const batch = await loadBatch(parsed.batchId);
  const access = await requireKbsProjectAccess(u, batch.projectId);
  // Finance boleh review; HRD boleh set statusHrd saja (disederhanakan: Finance/HRD boleh simpan review)
  const roles = access.superadmin ? new Set(['SUPERADMIN']) : (access.projectRoles.get(batch.projectId) ?? new Set());
  const canFinance = access.superadmin || roles.has('KEUANGAN');
  const canHrd = access.superadmin || roles.has('HRD');
  if (!canFinance && !canHrd) throw new ForbiddenError('Aksi ini hanya untuk: KEUANGAN, HRD.');
  if (isBatchLocked(batch.status as any)) throw new ConflictError('Batch sudah terkunci.');
  if (!['SUBMITTED', 'IN_REVIEW', 'REVISION'].includes(batch.status)) throw new ConflictError('Batch tidak dalam tahap verifikasi.');

  return withConflict(async (tx) => {
    const fresh = await tx.kbsBatch.findUnique({ where: { id: parsed.batchId }, include: { realisasiItems: true, cashflowItems: true } });
    if (!fresh) throw new NotFoundError('Batch KBS tidak ditemukan.');
    if (fresh.version !== parsed.version) throw new ConflictError('Data telah berubah, mohon muat ulang.');
    const realMap = new Map(fresh.realisasiItems.map((r) => [r.id, r]));
    const cfMap = new Map(fresh.cashflowItems.map((c) => [c.id, c]));

    for (const r of parsed.realisasi) {
      const existing = realMap.get(r.id);
      if (!existing) throw new ValidationError('Item realisasi tidak valid.');
      const finalChanged = r.nominalFinal != null && r.nominalFinal !== '' && !new Decimal(r.nominalFinal).eq(new Decimal(existing.nominalKlaim as unknown as Decimal.Value));
      if (finalChanged && !(r.alasanKoreksi && r.alasanKoreksi.trim())) {
        throw new ValidationError('Alasan koreksi wajib diisi jika nominal final berbeda dari nominal klaim.');
      }
      await tx.kbsRealisasiItem.update({
        where: { id: r.id },
        data: {
          nominalFinal: r.nominalFinal != null && r.nominalFinal !== '' ? new Prisma.Decimal(r.nominalFinal) : null,
          alasanKoreksi: r.alasanKoreksi || null,
          statusHrd: r.statusHrd as KbsHrdStatus,
        },
      });
    }
    for (const c of parsed.cashflow) {
      const existing = cfMap.get(c.id);
      if (!existing) throw new ValidationError('Item cashflow tidak valid.');
      const accChanged = c.nominalAcc != null && c.nominalAcc !== '' && !new Decimal(c.nominalAcc).eq(new Decimal(existing.nominalDiajukan as unknown as Decimal.Value));
      if (accChanged && !(c.catatanKoreksi && c.catatanKoreksi.trim())) {
        throw new ValidationError('Catatan koreksi wajib diisi jika nominal ACC berbeda dari nominal diajukan.');
      }
      await tx.kbsCashflowItem.update({
        where: { id: c.id },
        data: {
          nominalAcc: c.nominalAcc != null && c.nominalAcc !== '' ? new Prisma.Decimal(c.nominalAcc) : null,
          catatanKoreksi: c.catatanKoreksi || null,
          tipeBayar: c.tipeBayar as KbsPaymentType,
          kanalBayar: (c.kanalBayar as any) || null,
        },
      });
    }

    const afterItems = await tx.kbsBatch.findUnique({ where: { id: parsed.batchId }, include: { realisasiItems: true, cashflowItems: true } });
    if (!afterItems) throw new NotFoundError('Batch KBS tidak ditemukan.');
    const totals = computeAndSnapshot(afterItems as any);
    const gate = canMoveToPendingApproval('IN_REVIEW', afterItems.realisasiItems.map((r) => ({ nominalKlaim: r.nominalKlaim as any, nominalFinal: r.nominalFinal as any, statusHrd: r.statusHrd })));
    const nextStatus: KbsBatchStatus = gate.ok ? 'PENDING_APPROVAL' : 'IN_REVIEW';

    const updated = await tx.kbsBatch.update({
      where: { id: parsed.batchId, version: parsed.version },
      data: {
        status: nextStatus,
        reviewedById: u.id,
        reviewedAt: new Date(),
        version: { increment: 1 },
        ...totalsData(totals),
      },
      include: BATCH_INCLUDE,
    });
    await audit(tx, {
      batchId: parsed.batchId, actorId: u.id, actorName: u.name, actorRole: canFinance ? 'KEUANGAN' : 'HRD',
      action: 'BATCH_REVIEW_SAVED',
      before: { status: fresh.status },
      after: { status: nextStatus, totals: totalsData(totals) },
      note: gate.ok ? 'Verifikasi lengkap, menunggu approval.' : 'Masih ada item HRD pending / review berlanjut.',
    });
    return updated;
  });
}

export async function approveKbsBatch(user: AuthUser | null, batchId: string, version: number) {
  const u = assertAuth(user);
  const batch = await loadBatch(batchId);
  const access = await requireKbsProjectAccess(u, batch.projectId);
  requireKbsRole(access, ['DIREKSI'], batch.projectId);
  if (!canApproveBatch(batch.status as any)) throw new ConflictError('Batch belum siap disetujui (harus Menunggu Persetujuan).');

  return withConflict(async (tx) => {
    const fresh = await tx.kbsBatch.findUnique({ where: { id: batchId } });
    if (!fresh) throw new NotFoundError('Batch KBS tidak ditemukan.');
    if (fresh.version !== version) throw new ConflictError('Data telah berubah, mohon muat ulang.');
    if (!canApproveBatch(fresh.status as any)) throw new ConflictError('Status batch sudah berubah.');
    const updated = await tx.kbsBatch.update({
      where: { id: batchId, version },
      data: { status: 'APPROVED', approvedById: u.id, approvedAt: new Date(), version: { increment: 1 } },
      include: BATCH_INCLUDE,
    });
    await audit(tx, { batchId, actorId: u.id, actorName: u.name, actorRole: 'DIREKSI', action: 'BATCH_APPROVED', before: { status: fresh.status }, after: { status: 'APPROVED' } });
    return updated;
  });
}

export async function rejectKbsBatch(user: AuthUser | null, batchId: string, version: number, reason: string) {
  const u = assertAuth(user);
  const batch = await loadBatch(batchId);
  const access = await requireKbsProjectAccess(u, batch.projectId);
  requireKbsRole(access, ['DIREKSI', 'KEUANGAN'], batch.projectId);
  if (isBatchLocked(batch.status as any)) throw new ConflictError('Batch sudah terkunci.');
  return withConflict(async (tx) => {
    const fresh = await tx.kbsBatch.findUnique({ where: { id: batchId } });
    if (!fresh) throw new NotFoundError('Batch KBS tidak ditemukan.');
    if (fresh.version !== version) throw new ConflictError('Data telah berubah, mohon muat ulang.');
    const updated = await tx.kbsBatch.update({
      where: { id: batchId, version },
      data: { status: 'REJECTED', note: reason || fresh.note, version: { increment: 1 } },
      include: BATCH_INCLUDE,
    });
    await audit(tx, { batchId, actorId: u.id, actorName: u.name, actorRole: 'DIREKSI', action: 'BATCH_REJECTED', before: { status: fresh.status }, after: { status: 'REJECTED' }, note: reason });
    return updated;
  });
}

export async function requestRevisionKbsBatch(user: AuthUser | null, batchId: string, version: number, reason: string) {
  const u = assertAuth(user);
  const batch = await loadBatch(batchId);
  const access = await requireKbsProjectAccess(u, batch.projectId);
  requireKbsRole(access, ['KEUANGAN', 'DIREKSI', 'QS', 'HRD'], batch.projectId);
  if (isBatchLocked(batch.status as any)) throw new ConflictError('Batch sudah terkunci.');
  if (!['SUBMITTED', 'IN_REVIEW', 'PENDING_APPROVAL'].includes(batch.status)) throw new ConflictError('Status batch tidak bisa diminta revisi.');
  return withConflict(async (tx) => {
    const fresh = await tx.kbsBatch.findUnique({ where: { id: batchId } });
    if (!fresh) throw new NotFoundError('Batch KBS tidak ditemukan.');
    if (fresh.version !== version) throw new ConflictError('Data telah berubah, mohon muat ulang.');
    const updated = await tx.kbsBatch.update({
      where: { id: batchId, version },
      data: { status: 'REVISION', note: reason || fresh.note, version: { increment: 1 } },
      include: BATCH_INCLUDE,
    });
    await audit(tx, { batchId, actorId: u.id, actorName: u.name, actorRole: 'KEUANGAN', action: 'BATCH_REVISION_REQUESTED', before: { status: fresh.status }, after: { status: 'REVISION' }, note: reason });
    return updated;
  });
}

export async function markKbsBatchPaid(user: AuthUser | null, batchId: string, version: number, paidDate: string) {
  const u = assertAuth(user);
  const batch = await loadBatch(batchId);
  const access = await requireKbsProjectAccess(u, batch.projectId);
  requireKbsRole(access, ['KEUANGAN'], batch.projectId);
  if (!canMarkPaid(batch.status as any)) throw new ConflictError('Batch harus berstatus Disetujui sebelum ditandai dibayar.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidDate)) throw new ValidationError('Tanggal bayar tidak valid.');

  return withConflict(async (tx) => {
    const fresh = await tx.kbsBatch.findUnique({ where: { id: batchId }, include: { realisasiItems: true, cashflowItems: true } });
    if (!fresh) throw new NotFoundError('Batch KBS tidak ditemukan.');
    if (fresh.version !== version) throw new ConflictError('Data telah berubah, mohon muat ulang.');
    if (!canMarkPaid(fresh.status as any)) throw new ConflictError('Status batch sudah berubah.');

    const existingLedger = await tx.kbsLedgerEntry.count({ where: { batchId } });
    if (existingLedger > 0) throw new ConflictError('Ledger untuk batch ini sudah diposting.');

    const saldoAwal = await getSaldoAwalKbs(tx, fresh.projectId);
    const rows = buildLedgerRowsForPaidBatch({
      batchId: fresh.id,
      projectId: fresh.projectId,
      paidDate,
      cashflow: fresh.cashflowItems.map((c) => ({ uraian: c.uraian, tipeBayar: c.tipeBayar, nominalAcc: c.nominalAcc as any, nominalDiajukan: c.nominalDiajukan as any })),
      realisasi: fresh.realisasiItems.map((r) => ({ uraian: r.uraian, nominalFinal: r.nominalFinal as any, nominalKlaim: r.nominalKlaim as any })),
    });
    const withBalance = applyRunningBalance(saldoAwal, rows);

    for (const row of withBalance) {
      await tx.kbsLedgerEntry.create({
        data: {
          tanggal: new Date(`${row.tanggal}T00:00:00.000Z`),
          projectId: row.projectId,
          batchId: row.batchId,
          tipeTransaksi: row.tipeTransaksi,
          keterangan: row.keterangan,
          debet: row.debet.toFixed(2),
          kredit: row.kredit.toFixed(2),
          runningBalance: row.runningBalance.toFixed(2),
        },
      });
    }
    // Tandai item TOPUP_KBS/DIRECT_PAY sebagai PAID saat batch dibayar
    await tx.kbsCashflowItem.updateMany({
      where: { batchId },
      data: { statusTransfer: KbsBatchTransferStatus.PAID, tanggalTransfer: new Date(`${paidDate}T00:00:00.000Z`) },
    });

    const updated = await tx.kbsBatch.update({
      where: { id: batchId, version },
      data: { status: 'PAID', paidAt: new Date(`${paidDate}T00:00:00.000Z`), version: { increment: 1 } },
      include: BATCH_INCLUDE,
    });
    await audit(tx, { batchId, actorId: u.id, actorName: u.name, actorRole: 'KEUANGAN', action: 'BATCH_PAID_LEDGER_POSTED', before: { status: fresh.status }, after: { status: 'PAID', ledgerRows: withBalance.length }, note: `Ledger diposting (${withBalance.length} baris).` });
    return updated;
  });
}

// ---------------------------------------------------------------------------
// Ledger / Rekap
// ---------------------------------------------------------------------------

export async function listKbsLedger(user: AuthUser | null, projectId: string, from?: string, to?: string) {
  const u = assertAuth(user);
  await requireKbsProjectAccess(u, projectId);
  const where: Prisma.KbsLedgerEntryWhereInput = { projectId };
  if (from || to) {
    where.tanggal = {
      ...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}),
      ...(to ? { lte: new Date(`${to}T00:00:00.000Z`) } : {}),
    };
  }
  return db.kbsLedgerEntry.findMany({ where, orderBy: [{ tanggal: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }], include: { batch: { select: { batchNo: true } } } });
}

export async function getKbsSaldo(user: AuthUser | null, projectId: string): Promise<string> {
  const u = assertAuth(user);
  await requireKbsProjectAccess(u, projectId);
  const last = await db.kbsLedgerEntry.findFirst({ where: { projectId }, orderBy: [{ tanggal: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }], select: { runningBalance: true } });
  if (last) return decimalToString(last.runningBalance);
  const opening = await db.projectOpeningBalance.findUnique({ where: { projectId }, select: { amount: true } });
  return opening ? decimalToString(opening.amount) : '0.00';
}

export async function listBatchesForBkkRekap(user: AuthUser | null, filters: { projectId?: string; entitasId?: string; from?: string; to?: string } = {}) {
  const u = assertAuth(user);
  const access = await resolveKbsAccess(u);
  requireKbsRole(access, ['KEUANGAN', 'DIREKSI', 'AKUNTANSI', 'ADMIN_PROYEK', 'PM']);
  const where: Prisma.KbsBatchWhereInput = { status: { in: ['APPROVED', 'PAID'] } };
  if (filters.projectId) where.projectId = filters.projectId;
  if (filters.entitasId) where.entitasId = filters.entitasId;
  if (filters.from) where.periodeMulai = { gte: new Date(`${filters.from}T00:00:00.000Z`) };
  if (filters.to) where.periodeSelesai = { lte: new Date(`${filters.to}T00:00:00.000Z`) };
  if (!access.superadmin) {
    const ids = [...new Set([...access.projects.keys(), ...access.projectRoles.keys()])];
    where.projectId = filters.projectId ?? { in: ids };
  }
  return db.kbsBatch.findMany({ where, include: BATCH_INCLUDE, orderBy: [{ periodeMulai: 'desc' }, { createdAt: 'desc' }] });
}

export async function listTransferQueue(user: AuthUser | null, filters: { entitasId?: string; kanalBayar?: string; projectId?: string } = {}) {
  const u = assertAuth(user);
  const access = await resolveKbsAccess(u);
  requireKbsRole(access, ['KEUANGAN', 'DIREKSI', 'AKUNTANSI']);
  const where: Prisma.KbsCashflowItemWhereInput = {
    batch: { status: { in: ['APPROVED', 'PAID'] } },
  };
  if (filters.kanalBayar) where.kanalBayar = filters.kanalBayar as any;
  if (filters.projectId) where.batch = { ...(where.batch as any), projectId: filters.projectId };
  if (filters.entitasId) where.batch = { ...(where.batch as any), entitasId: filters.entitasId };
  if (!access.superadmin) {
    const ids = [...new Set([...access.projects.keys(), ...access.projectRoles.keys()])];
    where.batch = { ...(where.batch as any), projectId: filters.projectId ?? { in: ids } };
  }
  return db.kbsCashflowItem.findMany({
    where,
    include: { batch: { include: { project: { select: { id: true, name: true } }, entitas: true } }, coa: true },
    orderBy: [{ kanalBayar: 'asc' }, { urutan: 'asc' }],
  });
}
