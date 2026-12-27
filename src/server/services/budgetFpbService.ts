import { Prisma } from '@prisma/client';
import type {
  BudgetFpbKind,
  MaterialRequestApprovalStatus,
  MaterialRequestStatus,
} from '@prisma/client';
import { SystemRole } from '@prisma/client';

import {
  activeApprovalStep,
  buildBudgetFpbNumber,
  fpbApprovalChainFor,
  isFinalApproval,
  summarizeBudgetFpbMaterials,
  summarizeQtyByUom,
  wibPeriodParts,
} from '@/core/engine';
import {
  normalizeMaterialRequestSearch,
  resolveMaterialRequestPage,
} from '@/lib/operasional';
import { db, withTransaction } from '../db';
import { ConflictError, ForbiddenError, NotFoundError } from '../errors';
import { assertFieldPermissions, authorizeGlobalAccess, logActivity } from '../rbac';
import {
  createBudgetFpbApprovalNotifications,
  markBudgetFpbApprovalNotificationsRead,
  reactivateBudgetFpbApprovalNotifications,
} from './approvalInboxService';
import { decimalToString } from '../serializers';
import {
  budgetFpbActionSchema,
  budgetFpbCreateSchema,
  budgetFpbListQuerySchema,
  budgetFpbSummaryQuerySchema,
  type BudgetFpbActionInput,
  type BudgetFpbCreateInput,
  type BudgetFpbListQuery,
  type BudgetFpbSummaryQuery,
} from '../validation';

/**
 * Layanan FPB Addendum & Overbudget (tabel `BudgetFpb`).
 *
 * Modul ini terpisah dari FPB utama: sumber material selalu Master Material,
 * tanpa budget table. Nomor memakai segmen KT/OVER dan approval mengikuti
 * jenis FPB (Addendum: QS → Direksi; Overbudget: PIC → Direksi).
 */

const READ_ROLES = ['ADMIN', 'DIREKSI', 'QS', 'PIC_PROYEK'] as const;
const ACTIVE_STATUSES: MaterialRequestStatus[] = [
  'DIAJUKAN',
  'PERLU_KLARIFIKASI',
  'DISETUJUI',
];

// ---------------------------------------------------------------------------
// DTO
// ---------------------------------------------------------------------------

export interface BudgetFpbPartyDTO {
  id: string;
  name: string;
  role: string;
}

export interface BudgetFpbProjectDTO {
  id: string;
  code: string;
  name: string;
  location: string | null;
}

export interface BudgetFpbItemDTO {
  id: string;
  materialMasterId: string | null;
  materialCode: string;
  materialName: string;
  specification: string | null;
  uom: string;
  qtyRequested: string;
}

export interface BudgetFpbApprovalDTO {
  id: string;
  step: number;
  approverRole: string;
  status: MaterialRequestApprovalStatus;
  note: string | null;
  decidedBy: BudgetFpbPartyDTO | null;
  decidedAt: string | null;
}

export interface BudgetFpbSummaryDTO {
  id: string;
  requestNumber: string;
  formNumber: string | null;
  kind: BudgetFpbKind;
  status: MaterialRequestStatus;
  project: BudgetFpbProjectDTO;
  requestedBy: BudgetFpbPartyDTO;
  notes: string | null;
  itemCount: number;
  qtyByUom: Array<{ uom: string; qty: string }>;
  currentApproval: { role: string; status: MaterialRequestApprovalStatus } | null;
  submittedAt: string | null;
  createdAt: string;
}

export interface BudgetFpbDetailDTO extends BudgetFpbSummaryDTO {
  approvedBy: BudgetFpbPartyDTO | null;
  approvedAt: string | null;
  rejectedBy: BudgetFpbPartyDTO | null;
  rejectedAt: string | null;
  rejectedReason: string | null;
  items: BudgetFpbItemDTO[];
  approvals: BudgetFpbApprovalDTO[];
}

export interface BudgetFpbCountsDTO {
  total: number;
  draft: number;
  diajukan: number;
  disetujui: number;
  ditolak: number;
  dibatalkan: number;
}

export interface BudgetFpbListDTO {
  page: {
    items: BudgetFpbSummaryDTO[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
  counts: BudgetFpbCountsDTO;
}

export interface BudgetFpbMaterialSummaryDTO {
  kind: BudgetFpbKind;
  fpbCount: number;
  materialCount: number;
  volumeByUom: Array<{ uom: string; qty: string }>;
  rows: Array<{
    key: string;
    materialMasterId: string | null;
    materialCode: string;
    materialName: string;
    uom: string;
    totalQty: string;
    fpbCount: number;
    requestNumbers: string[];
  }>;
}

// ---------------------------------------------------------------------------
// Include & mapper
// ---------------------------------------------------------------------------

const PARTY_SELECT = { id: true, name: true, role: true } as const;

const DETAIL_INCLUDE = {
  project: true,
  requestedBy: { select: PARTY_SELECT },
  approvedBy: { select: PARTY_SELECT },
  rejectedBy: { select: PARTY_SELECT },
  items: { orderBy: { sortOrder: 'asc' } },
  approvals: {
    orderBy: { step: 'asc' },
    include: { decidedBy: { select: PARTY_SELECT } },
  },
} satisfies Prisma.BudgetFpbInclude;

const SUMMARY_INCLUDE = {
  project: true,
  requestedBy: { select: PARTY_SELECT },
  items: { orderBy: { sortOrder: 'asc' } },
  approvals: { orderBy: { step: 'asc' } },
} satisfies Prisma.BudgetFpbInclude;

type BudgetFpbDetailRow = Prisma.BudgetFpbGetPayload<{ include: typeof DETAIL_INCLUDE }>;
type BudgetFpbSummaryRow = Prisma.BudgetFpbGetPayload<{ include: typeof SUMMARY_INCLUDE }>;

function mapParty(
  user: { id: string; name: string; role: SystemRole } | null,
): BudgetFpbPartyDTO | null {
  return user ? { id: user.id, name: user.name, role: user.role } : null;
}

function mapProject(project: {
  id: string;
  code: string;
  name: string;
  location: string | null;
}): BudgetFpbProjectDTO {
  return {
    id: project.id,
    code: project.code,
    name: project.name,
    location: project.location,
  };
}

function qtyByUom(
  items: ReadonlyArray<{ uom: string; qtyRequested: Prisma.Decimal }>,
): Array<{ uom: string; qty: string }> {
  return summarizeQtyByUom(
    items.map((item) => ({ uom: item.uom, qty: item.qtyRequested.toString() })),
  ).map((row) => ({ uom: row.uom, qty: row.qty.toString() }));
}

function mapSummary(row: BudgetFpbSummaryRow): BudgetFpbSummaryDTO {
  const current = activeApprovalStep(row.approvals);

  return {
    id: row.id,
    requestNumber: row.requestNumber,
    formNumber: row.formNumber,
    kind: row.kind,
    status: row.status,
    project: mapProject(row.project),
    requestedBy: mapParty(row.requestedBy)!,
    notes: row.notes,
    itemCount: row.items.length,
    qtyByUom: qtyByUom(row.items),
    currentApproval: current
      ? { role: current.approverRole, status: current.status }
      : null,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapDetail(row: BudgetFpbDetailRow): BudgetFpbDetailDTO {
  return {
    ...mapSummary(row as unknown as BudgetFpbSummaryRow),
    approvedBy: mapParty(row.approvedBy),
    approvedAt: row.approvedAt?.toISOString() ?? null,
    rejectedBy: mapParty(row.rejectedBy),
    rejectedAt: row.rejectedAt?.toISOString() ?? null,
    rejectedReason: row.rejectedReason,
    items: row.items.map((item) => ({
      id: item.id,
      materialMasterId: item.materialMasterId,
      materialCode: item.materialCode,
      materialName: item.materialName,
      specification: item.specification,
      uom: item.uom,
      qtyRequested: decimalToString(item.qtyRequested),
    })),
    approvals: row.approvals.map((approval) => ({
      id: approval.id,
      step: approval.step,
      approverRole: approval.approverRole,
      status: approval.status,
      note: approval.note,
      decidedBy: mapParty(approval.decidedBy),
      decidedAt: approval.decidedAt?.toISOString() ?? null,
    })),
  };
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

/** Proyek yang boleh dibaca aktor; `null` berarti semua proyek. */
async function readableProjectIds(
  actor: { id: string; role: SystemRole },
  client: Prisma.TransactionClient | typeof db = db,
): Promise<string[] | null> {
  if (actor.role === 'ADMIN' || actor.role === 'DIREKSI') return null;

  const memberships = await client.projectMember.findMany({
    where: { userId: actor.id },
    select: { projectId: true },
  });

  return memberships.map((membership) => membership.projectId);
}

async function requireProject(tx: Prisma.TransactionClient, projectId: string) {
  const project = await tx.project.findUnique({ where: { id: projectId } });

  if (!project) {
    throw new NotFoundError('Proyek yang dipilih tidak ditemukan.');
  }

  return project;
}

async function lockBudgetFpb(tx: Prisma.TransactionClient, id: string): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM budget_fpbs WHERE id = ${id} FOR UPDATE
  `;

  if (rows.length === 0) {
    throw new NotFoundError('FPB tidak ditemukan.');
  }
}

/**
 * Memastikan aktor pemegang tahap approval saat ini.
 * Direksi global; QS/PIC wajib anggota proyek dengan role yang sama.
 */
async function assertApprover(
  tx: Prisma.TransactionClient,
  actor: { id: string; role: SystemRole },
  projectId: string,
  approverRole: SystemRole,
): Promise<void> {
  if (actor.role !== approverRole) {
    throw new ForbiddenError(`Tahap ini hanya dapat diputuskan oleh ${approverRole}.`);
  }

  if (approverRole === SystemRole.DIREKSI) return;

  const membership = await tx.projectMember.findFirst({
    where: { projectId, userId: actor.id, projectRole: approverRole },
    select: { id: true },
  });

  if (!membership) {
    throw new ForbiddenError('Anda bukan approver pada proyek FPB ini.');
  }
}

async function logBudgetActivity(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    requestId: string;
    oldStatus?: MaterialRequestStatus;
    newStatus: MaterialRequestStatus;
    step?: { step: number; approverRole: SystemRole };
    decision?: string;
    reason?: string | null;
  },
): Promise<void> {
  await logActivity(
    {
      userId: input.userId,
      action: 'UPDATE',
      entityName: 'BudgetFpb',
      entityId: input.requestId,
      oldValue: input.oldStatus ? { status: input.oldStatus } : undefined,
      newValue: {
        status: input.newStatus,
        ...(input.step
          ? {
              approvalStep: input.step.step,
              approverRole: input.step.approverRole,
              decision: input.decision,
            }
          : {}),
        ...(input.reason ? { note: input.reason } : {}),
      },
    },
    tx,
  );
}

// ---------------------------------------------------------------------------
// Baca
// ---------------------------------------------------------------------------

export async function listBudgetFpbs(
  actorId: string,
  query: Partial<BudgetFpbListQuery> = {},
): Promise<BudgetFpbListDTO> {
  const actor = await authorizeGlobalAccess(actorId, READ_ROLES);
  const parsed = budgetFpbListQuerySchema.parse(query);
  const search = normalizeMaterialRequestSearch(parsed.q);
  const projectIds = await readableProjectIds(actor);

  if (projectIds !== null && projectIds.length === 0) {
    return {
      page: { items: [], total: 0, page: 1, pageSize: parsed.pageSize, totalPages: 0 },
      counts: { total: 0, draft: 0, diajukan: 0, disetujui: 0, ditolak: 0, dibatalkan: 0 },
    };
  }

  const scope: Prisma.BudgetFpbWhereInput =
    projectIds === null ? {} : { projectId: { in: projectIds } };

  const where: Prisma.BudgetFpbWhereInput = {
    kind: parsed.kind,
    ...scope,
    ...(parsed.status ? { status: parsed.status } : {}),
    ...(search
      ? {
          OR: [
            { requestNumber: { contains: search, mode: 'insensitive' } },
            { formNumber: { contains: search, mode: 'insensitive' } },
            { notes: { contains: search, mode: 'insensitive' } },
            { project: { is: { code: { contains: search, mode: 'insensitive' } } } },
            { project: { is: { name: { contains: search, mode: 'insensitive' } } } },
          ],
        }
      : {}),
  };

  const total = await db.budgetFpb.count({ where });
  const { page, totalPages } = resolveMaterialRequestPage(
    total,
    parsed.page,
    parsed.pageSize,
  );

  const rows = await db.budgetFpb.findMany({
    where,
    include: SUMMARY_INCLUDE,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * parsed.pageSize,
    take: parsed.pageSize,
  });

  const grouped = await db.budgetFpb.groupBy({
    by: ['status'],
    where: { kind: parsed.kind, ...scope },
    _count: { _all: true },
  });

  const counts: BudgetFpbCountsDTO = {
    total: 0,
    draft: 0,
    diajukan: 0,
    disetujui: 0,
    ditolak: 0,
    dibatalkan: 0,
  };

  for (const group of grouped) {
    const amount = group._count._all;
    counts.total += amount;

    if (group.status === 'DRAFT') counts.draft = amount;
    if (group.status === 'DIAJUKAN' || group.status === 'PERLU_KLARIFIKASI') {
      counts.diajukan += amount;
    }
    if (group.status === 'DISETUJUI') counts.disetujui = amount;
    if (group.status === 'DITOLAK') counts.ditolak = amount;
    if (group.status === 'DIBATALKAN') counts.dibatalkan = amount;
  }

  return {
    page: {
      items: rows.map(mapSummary),
      total,
      page,
      pageSize: parsed.pageSize,
      totalPages,
    },
    counts,
  };
}

export async function getBudgetFpb(
  actorId: string,
  id: string,
): Promise<BudgetFpbDetailDTO> {
  const actor = await authorizeGlobalAccess(actorId, READ_ROLES);
  const row = await db.budgetFpb.findUnique({ where: { id }, include: DETAIL_INCLUDE });

  if (!row) {
    throw new NotFoundError('FPB tidak ditemukan.');
  }

  const projectIds = await readableProjectIds(actor);

  if (projectIds !== null && !projectIds.includes(row.projectId)) {
    throw new ForbiddenError('Anda tidak memiliki akses ke proyek FPB ini.');
  }

  return mapDetail(row);
}

// ---------------------------------------------------------------------------
// Tulis
// ---------------------------------------------------------------------------

export async function createBudgetFpb(
  actorId: string,
  input: BudgetFpbCreateInput,
): Promise<BudgetFpbDetailDTO> {
  const actor = await authorizeGlobalAccess(actorId, ['ADMIN']);
  const parsed = budgetFpbCreateSchema.parse(input);

  assertFieldPermissions(
    actor.role,
    'BudgetFpb',
    { kind: parsed.kind, formNumber: parsed.formNumber, notes: parsed.notes },
    'CREATE',
  );

  const created = await withTransaction(async (tx) => {
    const project = await requireProject(tx, parsed.projectId);

    const duplicate = await tx.budgetFpb.findFirst({
      where: { projectId: project.id, formNumber: parsed.formNumber },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictError(
        `Nomor formulir ${parsed.formNumber} sudah dipakai FPB lain pada proyek ini.`,
      );
    }

    const materialIds = parsed.items.map((item) => item.materialMasterId);
    const materials = await tx.materialMaster.findMany({
      where: { id: { in: materialIds } },
    });
    const materialById = new Map(materials.map((material) => [material.id, material]));
    const missing = materialIds.filter((id) => !materialById.has(id));

    if (missing.length > 0) {
      throw new NotFoundError('Sebagian Master Material tidak ditemukan.', {
        materialIds: missing,
      });
    }

    const counter = await tx.operationalDocumentCounter.upsert({
      where: { key: 'FPB' },
      create: { key: 'FPB', lastNumber: 1 },
      update: { lastNumber: { increment: 1 } },
    });
    const now = new Date();
    const { periodYear, periodMonth } = wibPeriodParts(now);
    const requestNumber = buildBudgetFpbNumber({
      sequence: counter.lastNumber,
      kind: parsed.kind,
      subjectCode: project.code,
      periodYear,
      periodMonth,
    });

    const row = await tx.budgetFpb.create({
      data: {
        requestNumber,
        formNumber: parsed.formNumber,
        kind: parsed.kind,
        projectId: project.id,
        requestedById: actor.id,
        notes: parsed.notes ?? null,
        items: {
          create: parsed.items.map((item, index) => {
            const material = materialById.get(item.materialMasterId)!;

            return {
              materialMasterId: material.id,
              materialCode: material.code,
              materialName: material.name,
              specification: item.specification ?? null,
              uom: material.unit,
              qtyRequested: new Prisma.Decimal(item.qtyRequested),
              sortOrder: index,
            };
          }),
        },
      },
      include: DETAIL_INCLUDE,
    });

    await logActivity(
      {
        userId: actorId,
        action: 'CREATE',
        entityName: 'BudgetFpb',
        entityId: row.id,
        newValue: {
          requestNumber: row.requestNumber,
          formNumber: row.formNumber,
          kind: row.kind,
          projectId: row.projectId,
          itemCount: row.items.length,
        },
      },
      tx,
    );

    return row;
  });

  return mapDetail(created);
}

export async function updateBudgetFpb(
  actorId: string,
  id: string,
  input: BudgetFpbCreateInput,
): Promise<BudgetFpbDetailDTO> {
  const actor = await authorizeGlobalAccess(actorId, ['ADMIN']);
  const parsed = budgetFpbCreateSchema.parse(input);

  const updated = await withTransaction(async (tx) => {
    await lockBudgetFpb(tx, id);
    const existing = await tx.budgetFpb.findUnique({ where: { id }, include: { items: true } });

    if (!existing) {
      throw new NotFoundError('FPB tidak ditemukan.');
    }
    if (existing.status !== 'DRAFT' && existing.status !== 'DITOLAK') {
      throw new ConflictError('Hanya FPB berstatus DRAFT atau DITOLAK yang dapat diubah.');
    }
    if (parsed.kind !== existing.kind || parsed.projectId !== existing.projectId) {
      throw new ConflictError('Jenis dan proyek FPB tidak boleh dipindahkan.');
    }
    if (parsed.formNumber !== existing.formNumber) {
      const duplicate = await tx.budgetFpb.findFirst({
        where: { projectId: existing.projectId, formNumber: parsed.formNumber, NOT: { id } },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictError(
          `Nomor formulir ${parsed.formNumber} sudah dipakai FPB lain pada proyek ini.`,
        );
      }
    }

    const materialIds = parsed.items.map((item) => item.materialMasterId);
    const materials = await tx.materialMaster.findMany({ where: { id: { in: materialIds } } });
    const materialById = new Map(materials.map((material) => [material.id, material]));

    if (materialIds.some((materialId) => !materialById.has(materialId))) {
      throw new NotFoundError('Sebagian Master Material tidak ditemukan.');
    }

    assertFieldPermissions(
      actor.role,
      'BudgetFpb',
      { kind: parsed.kind, formNumber: parsed.formNumber, notes: parsed.notes },
      'UPDATE',
    );

    const after = await tx.budgetFpb.update({
      where: { id },
      data: {
        status: 'DRAFT',
        formNumber: parsed.formNumber,
        notes: parsed.notes ?? null,
        submittedAt: null,
        approvedById: null,
        approvedAt: null,
        rejectedById: null,
        rejectedAt: null,
        rejectedReason: null,
        items: {
          deleteMany: {},
          create: parsed.items.map((item, index) => {
            const material = materialById.get(item.materialMasterId)!;
            return {
              materialMasterId: material.id,
              materialCode: material.code,
              materialName: material.name,
              specification: item.specification ?? null,
              uom: material.unit,
              qtyRequested: new Prisma.Decimal(item.qtyRequested),
              sortOrder: index,
            };
          }),
        },
      },
      include: DETAIL_INCLUDE,
    });

    await tx.budgetFpbApproval.deleteMany({ where: { budgetFpbId: id } });
    await logActivity(
      {
        userId: actorId,
        action: 'UPDATE',
        entityName: 'BudgetFpb',
        entityId: id,
        oldValue: { status: existing.status },
        newValue: { status: after.status, itemCount: after.items.length },
      },
      tx,
    );

    return after;
  });

  return mapDetail(updated);
}

export async function actOnBudgetFpb(
  actorId: string,
  id: string,
  input: BudgetFpbActionInput,
): Promise<BudgetFpbDetailDTO> {
  const actor = await authorizeGlobalAccess(actorId, READ_ROLES);
  const parsed = budgetFpbActionSchema.parse(input);

  const updated = await withTransaction(async (tx) => {
    await lockBudgetFpb(tx, id);

    const row = await tx.budgetFpb.findUnique({ where: { id }, include: DETAIL_INCLUDE });

    if (!row) {
      throw new NotFoundError('FPB tidak ditemukan.');
    }

    if (parsed.action === 'submit') {
      if (actor.role !== 'ADMIN') {
        throw new ForbiddenError('Hanya ADMIN yang dapat mengajukan FPB.');
      }
      if (row.status !== 'DRAFT') {
        throw new ConflictError('Hanya FPB berstatus DRAFT yang dapat diajukan.');
      }

      const chain = fpbApprovalChainFor(row.kind);

      await tx.budgetFpbApproval.deleteMany({ where: { budgetFpbId: id } });
      await tx.budgetFpbApproval.createMany({
        data: chain.map((role, index) => ({
          budgetFpbId: id,
          step: index + 1,
          approverRole: role as SystemRole,
        })),
      });

      const after = await tx.budgetFpb.update({
        where: { id },
        data: {
          status: 'DIAJUKAN',
          submittedAt: new Date(),
          rejectedById: null,
          rejectedAt: null,
          rejectedReason: null,
        },
        include: DETAIL_INCLUDE,
      });

      await logBudgetActivity(tx, {
        userId: actorId,
        requestId: id,
        oldStatus: row.status,
        newStatus: after.status,
      });

      await createBudgetFpbApprovalNotifications(tx, id, {
        step: 1,
        approverRole: chain[0] as SystemRole,
      });

      return after;
    }

    if (parsed.action === 'answer') {
      if (row.status !== 'PERLU_KLARIFIKASI') {
        throw new ConflictError('FPB tidak sedang menunggu jawaban klarifikasi.');
      }
      if (actor.role !== 'ADMIN' && row.requestedById !== actorId) {
        throw new ForbiddenError('Hanya pengaju atau ADMIN yang dapat menjawab klarifikasi.');
      }

      const active = activeApprovalStep(row.approvals);

      if (!active || active.status !== 'KLARIFIKASI') {
        throw new ConflictError('Tidak ada tahap klarifikasi aktif.');
      }

      const answer = parsed.reason?.trim() ?? '';

      await tx.budgetFpbApproval.update({
        where: { id: active.id },
        data: {
          status: 'MENUNGGU',
          note: [active.note, `Jawaban pengaju: ${answer}`].filter(Boolean).join('\n'),
        },
      });

      const after = await tx.budgetFpb.update({
        where: { id },
        data: { status: 'DIAJUKAN' },
        include: DETAIL_INCLUDE,
      });

      await logBudgetActivity(tx, {
        userId: actorId,
        requestId: id,
        oldStatus: row.status,
        newStatus: after.status,
        step: { step: active.step, approverRole: active.approverRole },
        decision: 'ANSWER',
        reason: answer,
      });

      await reactivateBudgetFpbApprovalNotifications(tx, id, active.step);

      return after;
    }

    if (parsed.action === 'cancel') {
      if (actor.role !== 'ADMIN') {
        throw new ForbiddenError('Hanya ADMIN yang dapat membatalkan FPB.');
      }
      if (row.status !== 'DRAFT' && row.status !== 'DIAJUKAN') {
        throw new ConflictError('FPB hanya dapat dibatalkan saat DRAFT atau DIAJUKAN.');
      }

      await tx.budgetFpbApproval.updateMany({
        where: { budgetFpbId: id, status: { in: ['MENUNGGU', 'KLARIFIKASI'] } },
        data: { status: 'DIBATALKAN' },
      });

      const after = await tx.budgetFpb.update({
        where: { id },
        data: { status: 'DIBATALKAN' },
        include: DETAIL_INCLUDE,
      });

      await logBudgetActivity(tx, {
        userId: actorId,
        requestId: id,
        oldStatus: row.status,
        newStatus: after.status,
        decision: 'CANCEL',
      });

      await markBudgetFpbApprovalNotificationsRead(tx, id);

      return after;
    }

    if (parsed.action === 'resetDraft') {
      if (actor.role !== 'ADMIN') {
        throw new ForbiddenError('Hanya ADMIN yang dapat mengembalikan FPB ke draft.');
      }
      if (row.status !== 'DISETUJUI') {
        throw new ConflictError('Hanya FPB DISETUJUI yang dapat dikembalikan ke draft oleh ADMIN.');
      }
      const itemIds = row.items.map((item) => item.id);
      const poLineCount = await tx.purchaseOrderLine.count({
        where: { budgetFpbItemId: { in: itemIds } },
      });
      if (poLineCount > 0) {
        throw new ConflictError(
          'FPB tidak dapat dikembalikan ke draft karena sudah dipakai PO. Hapus/kembalikan PO terkait lebih dulu.',
        );
      }

      await tx.budgetFpbApproval.deleteMany({ where: { budgetFpbId: id } });
      const after = await tx.budgetFpb.update({
        where: { id },
        data: {
          status: 'DRAFT',
          submittedAt: null,
          approvedById: null,
          approvedAt: null,
          rejectedById: null,
          rejectedAt: null,
          rejectedReason: null,
        },
        include: DETAIL_INCLUDE,
      });
      await logBudgetActivity(tx, {
        userId: actorId,
        requestId: id,
        oldStatus: row.status,
        newStatus: after.status,
        decision: 'RESET_DRAFT',
        reason: parsed.reason?.trim() || null,
      });
      await markBudgetFpbApprovalNotificationsRead(tx, id);

      return after;
    }

    // approve | reject | clarify
    if (row.status === 'PERLU_KLARIFIKASI') {
      throw new ConflictError('FPB sedang menunggu jawaban klarifikasi pengaju.');
    }
    if (row.status !== 'DIAJUKAN') {
      throw new ConflictError('Hanya FPB berstatus DIAJUKAN yang dapat diputuskan.');
    }

    const active = activeApprovalStep(row.approvals);

    if (!active) {
      throw new ConflictError('FPB tidak memiliki tahap approval aktif.');
    }

    await assertApprover(tx, actor, row.projectId, active.approverRole);

    if (parsed.action === 'approve') {
      await tx.budgetFpbApproval.update({
        where: { id: active.id },
        data: {
          status: 'DISETUJUI',
          decidedById: actorId,
          decidedAt: new Date(),
          note: parsed.reason?.trim() || null,
        },
      });

      const currentApprovals = await tx.budgetFpbApproval.findMany({
        where: { budgetFpbId: id },
        orderBy: { step: 'asc' },
      });
      const final = isFinalApproval(currentApprovals);

      const after = await tx.budgetFpb.update({
        where: { id },
        data: final
          ? {
              status: 'DISETUJUI',
              approvedById: actorId,
              approvedAt: new Date(),
              rejectedById: null,
              rejectedAt: null,
              rejectedReason: null,
            }
          : { status: 'DIAJUKAN' },
        include: DETAIL_INCLUDE,
      });

      await logBudgetActivity(tx, {
        userId: actorId,
        requestId: id,
        oldStatus: row.status,
        newStatus: after.status,
        step: { step: active.step, approverRole: active.approverRole },
        decision: 'APPROVE',
        reason: parsed.reason?.trim() || null,
      });

      await markBudgetFpbApprovalNotificationsRead(tx, id);

      if (!final) {
        const next = activeApprovalStep(currentApprovals);

        if (next) {
          await createBudgetFpbApprovalNotifications(tx, id, {
            step: next.step,
            approverRole: next.approverRole,
          });
        }
      }

      return after;
    }

    if (parsed.action === 'clarify') {
      await tx.budgetFpbApproval.update({
        where: { id: active.id },
        data: {
          status: 'KLARIFIKASI',
          decidedById: actorId,
          decidedAt: new Date(),
          note: parsed.reason?.trim() || null,
        },
      });

      const after = await tx.budgetFpb.update({
        where: { id },
        data: { status: 'PERLU_KLARIFIKASI' },
        include: DETAIL_INCLUDE,
      });

      await logBudgetActivity(tx, {
        userId: actorId,
        requestId: id,
        oldStatus: row.status,
        newStatus: after.status,
        step: { step: active.step, approverRole: active.approverRole },
        decision: 'CLARIFY',
        reason: parsed.reason?.trim() || null,
      });

      await markBudgetFpbApprovalNotificationsRead(tx, id);

      return after;
    }

    // reject
    await tx.budgetFpbApproval.update({
      where: { id: active.id },
      data: {
        status: 'DITOLAK',
        decidedById: actorId,
        decidedAt: new Date(),
        note: parsed.reason?.trim() || null,
      },
    });
    await tx.budgetFpbApproval.updateMany({
      where: {
        budgetFpbId: id,
        step: { gt: active.step },
        status: { in: ['MENUNGGU', 'KLARIFIKASI'] },
      },
      data: { status: 'DIBATALKAN' },
    });

    const after = await tx.budgetFpb.update({
      where: { id },
      data: {
        status: 'DITOLAK',
        rejectedById: actorId,
        rejectedAt: new Date(),
        rejectedReason: parsed.reason?.trim() || null,
      },
      include: DETAIL_INCLUDE,
    });

    await logBudgetActivity(tx, {
      userId: actorId,
      requestId: id,
      oldStatus: row.status,
      newStatus: after.status,
      step: { step: active.step, approverRole: active.approverRole },
      decision: 'REJECT',
      reason: parsed.reason?.trim() || null,
    });

    await markBudgetFpbApprovalNotificationsRead(tx, id);

    return after;
  });

  return mapDetail(updated);
}

// ---------------------------------------------------------------------------
// Ringkasan material
// ---------------------------------------------------------------------------

export async function summarizeBudgetFpbMaterialTotals(
  actorId: string,
  query: BudgetFpbSummaryQuery,
): Promise<BudgetFpbMaterialSummaryDTO> {
  const actor = await authorizeGlobalAccess(actorId, READ_ROLES);
  const parsed = budgetFpbSummaryQuerySchema.parse(query);
  const projectIds = await readableProjectIds(actor);

  if (projectIds !== null && projectIds.length === 0) {
    return {
      kind: parsed.kind,
      fpbCount: 0,
      materialCount: 0,
      volumeByUom: [],
      rows: [],
    };
  }

  const items = await db.budgetFpbItem.findMany({
    where: {
      budgetFpb: {
        kind: parsed.kind,
        status: { in: ACTIVE_STATUSES },
        ...(projectIds === null ? {} : { projectId: { in: projectIds } }),
      },
    },
    select: {
      budgetFpbId: true,
      materialMasterId: true,
      materialCode: true,
      materialName: true,
      uom: true,
      qtyRequested: true,
      budgetFpb: { select: { requestNumber: true, formNumber: true } },
    },
    orderBy: [{ materialCode: 'asc' }, { uom: 'asc' }],
  });

  const rows = summarizeBudgetFpbMaterials(
    items.map((item) => ({
      budgetFpbId: item.budgetFpbId,
      requestNumber: item.budgetFpb.formNumber ?? item.budgetFpb.requestNumber,
      materialMasterId: item.materialMasterId,
      materialCode: item.materialCode,
      materialName: item.materialName,
      uom: item.uom,
      qtyRequested: item.qtyRequested.toString(),
    })),
  );

  const fpbIds = new Set(items.map((item) => item.budgetFpbId));

  return {
    kind: parsed.kind,
    fpbCount: fpbIds.size,
    materialCount: rows.length,
    volumeByUom: totalQtyByUom(
      rows.map((row) => ({ uom: row.uom, totalQty: row.totalQty.toString() })),
    ),
    rows: rows.map((row) => ({
      key: row.key,
      materialMasterId: row.materialMasterId,
      materialCode: row.materialCode,
      materialName: row.materialName,
      uom: row.uom,
      totalQty: row.totalQty.toString(),
      fpbCount: row.fpbCount,
      requestNumbers: row.requestNumbers,
    })),
  };
}

/** Total qty per UOM untuk KPI ringkasan. */
export function totalQtyByUom(
  rows: ReadonlyArray<{ uom: string; totalQty: string }>,
): Array<{ uom: string; qty: string }> {
  return summarizeQtyByUom(rows.map((row) => ({ uom: row.uom, qty: row.totalQty }))).map(
    (row) => ({ uom: row.uom, qty: row.qty.toString() }),
  );
}
