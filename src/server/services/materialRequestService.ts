import { Prisma } from '@prisma/client';
import type {
  MaterialRequest,
  MaterialRequestItem,
  MaterialRequestStatus,
  MaterialRequestType,
  Project,
} from '@prisma/client';
import Decimal from 'decimal.js';

import {
  buildMaterialRequestNumber,
  isQtyWithinRemaining,
  remainingBudgetQty,
  sumDecimal,
  wibPeriodParts,
} from '@/core/engine';
import {
  normalizeMaterialRequestSearch,
  resolveMaterialRequestPage,
} from '@/lib/operasional';
import { db, withTransaction } from '../db';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors';
import {
  assertFieldPermissions,
  authorizeGlobalAccess,
  buildAuditDiff,
  logActivity,
} from '../rbac';
import { decimalToMoneyString, decimalToString } from '../serializers';
import {
  materialRequestActionSchema,
  materialRequestCreateSchema,
  materialRequestEstimationSourceQuerySchema,
  materialRequestListQuerySchema,
  materialRequestMaterialSourceQuerySchema,
  materialRequestUpdateSchema,
  type MaterialRequestActionInput,
  type MaterialRequestCreateInput,
  type MaterialRequestEstimationSourceQuery,
  type MaterialRequestListQuery,
  type MaterialRequestMaterialSourceQuery,
  type MaterialRequestUpdateInput,
} from '../validation';

/**
 * Layanan Form Permintaan Barang (FPB) — modul Operasional Kantor.
 *
 * Modul ini sengaja berdiri sendiri: tidak memakai PO/termin/cash flow F2M.
 * FPB hanya membaca Project, Estimation Budget, dan Master Material.
 */

// ---------------------------------------------------------------------------
// DTO
// ---------------------------------------------------------------------------

export interface MaterialRequestPartyDTO {
  id: string;
  name: string;
  role: string;
}

export interface MaterialRequestProjectDTO {
  id: string;
  code: string;
  name: string;
  location: string | null;
}

export interface MaterialRequestItemDTO {
  id: string;
  estimationBudgetItemId: string | null;
  materialMasterId: string | null;
  materialName: string;
  specification: string | null;
  deskripsiTarikan: string;
  uom: string;
  qtyRequested: string;
  estimatedUnitPrice: string | null;
  lineEstimate: string | null;
  kodeBudget: string | null;
  namaPekerjaan: string | null;
  noEstimasi: string | null;
}

export interface MaterialRequestSummaryDTO {
  id: string;
  requestNumber: string;
  type: MaterialRequestType;
  status: MaterialRequestStatus;
  project: MaterialRequestProjectDTO | null;
  requestedBy: MaterialRequestPartyDTO;
  notes: string | null;
  itemCount: number;
  totalEstimated: string;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialRequestDTO extends MaterialRequestSummaryDTO {
  approvedBy: MaterialRequestPartyDTO | null;
  approvedAt: string | null;
  rejectedBy: MaterialRequestPartyDTO | null;
  rejectedAt: string | null;
  rejectedReason: string | null;
  items: MaterialRequestItemDTO[];
}

export interface MaterialRequestPageDTO {
  items: MaterialRequestSummaryDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface MaterialRequestCountsDTO {
  total: number;
  draft: number;
  diajukan: number;
  disetujui: number;
  ditolak: number;
  dibatalkan: number;
}

export interface MaterialRequestListDTO {
  page: MaterialRequestPageDTO;
  counts: MaterialRequestCountsDTO;
}

export interface MaterialRequestBudgetSourceItemDTO {
  id: string;
  no: string;
  materialName: string;
  specification: string | null;
  deskripsiTarikan: string;
  uom: string;
  qtyBudget: string;
  qtyUsed: string;
  qtyRemaining: string;
  hargaSatuan: string;
}

export interface MaterialRequestBudgetSourceHeaderDTO {
  id: string;
  kodeBudget: string;
  namaPekerjaan: string;
  items: MaterialRequestBudgetSourceItemDTO[];
}

export interface MaterialRequestBudgetSourceDTO {
  project: MaterialRequestProjectDTO;
  headers: MaterialRequestBudgetSourceHeaderDTO[];
  totalItems: number;
}

export interface MaterialRequestMaterialSourceDTO {
  id: string;
  code: string;
  name: string;
  unit: string;
}

// ---------------------------------------------------------------------------
// Konstanta & helper
// ---------------------------------------------------------------------------

/** Status FPB yang masih mengunci qty budget/material. */
const ACTIVE_REQUEST_STATUSES: MaterialRequestStatus[] = ['DIAJUKAN', 'DISETUJUI'];

const PARTY_SELECT = { id: true, name: true, role: true } as const;

const LIST_INCLUDE = {
  project: true,
  requestedBy: { select: PARTY_SELECT },
  items: { select: { qtyRequested: true, estimatedUnitPrice: true } },
} satisfies Prisma.MaterialRequestInclude;

const DETAIL_INCLUDE = {
  project: true,
  requestedBy: { select: PARTY_SELECT },
  approvedBy: { select: PARTY_SELECT },
  rejectedBy: { select: PARTY_SELECT },
  items: {
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    include: {
      estimationBudgetItem: {
        select: {
          no: true,
          header: { select: { kodeBudget: true, namaPekerjaan: true } },
        },
      },
    },
  },
} satisfies Prisma.MaterialRequestInclude;

type ListRow = Prisma.MaterialRequestGetPayload<{ include: typeof LIST_INCLUDE }>;
type DetailRow = Prisma.MaterialRequestGetPayload<{ include: typeof DETAIL_INCLUDE }>;

interface SummarySource {
  id: string;
  requestNumber: string;
  type: MaterialRequestType;
  status: MaterialRequestStatus;
  project: Project | null;
  requestedBy: MaterialRequestPartyDTO;
  notes: string | null;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  items: Array<{ qtyRequested: unknown; estimatedUnitPrice: unknown }>;
}

interface ResolvedRequestItem {
  estimationBudgetItemId: string | null;
  materialMasterId: string | null;
  materialName: string;
  specification: string | null;
  deskripsiTarikan: string;
  uom: string;
  qtyRequested: Decimal;
  estimatedUnitPrice: Decimal | null;
}

function toProjectDto(project: Project): MaterialRequestProjectDTO {
  return {
    id: project.id,
    code: project.code,
    name: project.name,
    location: project.location,
  };
}

function toPartyDto(party: MaterialRequestPartyDTO | null): MaterialRequestPartyDTO | null {
  return party
    ? { id: party.id, name: party.name, role: party.role }
    : null;
}

function lineEstimateOf(qty: unknown, price: unknown): Decimal | null {
  if (price === null || price === undefined) {
    return null;
  }

  return new Decimal(String(qty ?? 0)).times(new Decimal(String(price)));
}

function totalEstimatedOf(
  items: ReadonlyArray<{ qtyRequested: unknown; estimatedUnitPrice: unknown }>,
): string {
  return decimalToMoneyString(
    sumDecimal(
      items.map((item) => lineEstimateOf(item.qtyRequested, item.estimatedUnitPrice) ?? 0),
    ),
  );
}

function toSummaryDto(row: SummarySource): MaterialRequestSummaryDTO {
  return {
    id: row.id,
    requestNumber: row.requestNumber,
    type: row.type,
    status: row.status,
    project: row.project ? toProjectDto(row.project) : null,
    requestedBy: row.requestedBy,
    notes: row.notes,
    itemCount: row.items.length,
    totalEstimated: totalEstimatedOf(row.items),
    submittedAt: row.submittedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toItemDto(
  row: DetailRow['items'][number],
): MaterialRequestItemDTO {
  const lineEstimate = lineEstimateOf(row.qtyRequested, row.estimatedUnitPrice);

  return {
    id: row.id,
    estimationBudgetItemId: row.estimationBudgetItemId,
    materialMasterId: row.materialMasterId,
    materialName: row.materialName,
    specification: row.specification,
    deskripsiTarikan: row.deskripsiTarikan,
    uom: row.uom,
    qtyRequested: decimalToString(row.qtyRequested),
    estimatedUnitPrice:
      row.estimatedUnitPrice === null
        ? null
        : decimalToMoneyString(row.estimatedUnitPrice),
    lineEstimate: lineEstimate === null ? null : decimalToMoneyString(lineEstimate),
    kodeBudget: row.estimationBudgetItem?.header.kodeBudget ?? null,
    namaPekerjaan: row.estimationBudgetItem?.header.namaPekerjaan ?? null,
    noEstimasi: row.estimationBudgetItem?.no ?? null,
  };
}

function toDetailDto(row: DetailRow): MaterialRequestDTO {
  return {
    ...toSummaryDto(row),
    notes: row.notes,
    approvedBy: toPartyDto(row.approvedBy),
    approvedAt: row.approvedAt?.toISOString() ?? null,
    rejectedBy: toPartyDto(row.rejectedBy),
    rejectedAt: row.rejectedAt?.toISOString() ?? null,
    rejectedReason: row.rejectedReason,
    items: row.items.map(toItemDto),
  };
}

function itemAudit(row: MaterialRequestItem): Record<string, unknown> {
  return {
    estimationBudgetItemId: row.estimationBudgetItemId,
    materialMasterId: row.materialMasterId,
    materialName: row.materialName,
    specification: row.specification,
    deskripsiTarikan: row.deskripsiTarikan,
    uom: row.uom,
    qtyRequested: row.qtyRequested.toString(),
    estimatedUnitPrice: row.estimatedUnitPrice?.toString() ?? null,
    sortOrder: row.sortOrder,
  };
}

function requestAudit(
  row: MaterialRequest & { items?: MaterialRequestItem[] },
): Record<string, unknown> {
  return {
    requestNumber: row.requestNumber,
    type: row.type,
    status: row.status,
    projectId: row.projectId,
    notes: row.notes,
    submittedAt: row.submittedAt,
    approvedAt: row.approvedAt,
    rejectedAt: row.rejectedAt,
    rejectedReason: row.rejectedReason,
    items: row.items?.map(itemAudit),
  };
}

function countsFromGroups(
  groups: ReadonlyArray<{ status: MaterialRequestStatus; _count: { _all: number } }>,
): MaterialRequestCountsDTO {
  const byStatus = new Map(groups.map((group) => [group.status, group._count._all]));

  return {
    total: groups.reduce((total, group) => total + group._count._all, 0),
    draft: byStatus.get('DRAFT') ?? 0,
    diajukan: byStatus.get('DIAJUKAN') ?? 0,
    disetujui: byStatus.get('DISETUJUI') ?? 0,
    ditolak: byStatus.get('DITOLAK') ?? 0,
    dibatalkan: byStatus.get('DIBATALKAN') ?? 0,
  };
}

/** Mengunci baris FPB selama transisi status agar tidak terjadi aksi ganda. */
async function lockMaterialRequest(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM material_requests WHERE id = ${id} FOR UPDATE
  `;

  if (rows.length === 0) {
    throw new NotFoundError('FPB tidak ditemukan.');
  }
}

async function requireProject(
  tx: Prisma.TransactionClient,
  projectId: string,
): Promise<Project> {
  const project = await tx.project.findUnique({ where: { id: projectId } });

  if (!project) {
    throw new NotFoundError('Proyek yang dipilih tidak ditemukan.');
  }

  return project;
}

// ---------------------------------------------------------------------------
// Baca
// ---------------------------------------------------------------------------

export async function listMaterialRequests(
  actorId: string,
  query: Partial<MaterialRequestListQuery> = {},
): Promise<MaterialRequestListDTO> {
  await authorizeGlobalAccess(actorId, ['ADMIN', 'DIREKSI']);
  const parsed = materialRequestListQuerySchema.parse(query);

  const where: Prisma.MaterialRequestWhereInput = {};

  if (parsed.type) where.type = parsed.type;
  if (parsed.status) where.status = parsed.status;
  if (parsed.projectId) where.projectId = parsed.projectId;

  const q = normalizeMaterialRequestSearch(parsed.q);

  if (q) {
    where.OR = [
      { requestNumber: { contains: q, mode: 'insensitive' } },
      { notes: { contains: q, mode: 'insensitive' } },
      {
        project: {
          is: {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } },
            ],
          },
        },
      },
      { requestedBy: { name: { contains: q, mode: 'insensitive' } } },
      { items: { some: { materialName: { contains: q, mode: 'insensitive' } } } },
    ];
  }

  const total = await db.materialRequest.count({ where });
  const { page, totalPages } = resolveMaterialRequestPage(total, parsed.page, parsed.pageSize);

  const [rows, groups] = await Promise.all([
    db.materialRequest.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      skip: (page - 1) * parsed.pageSize,
      take: parsed.pageSize,
      include: LIST_INCLUDE,
    }),
    db.materialRequest.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);

  return {
    page: {
      items: rows.map(toSummaryDto),
      total,
      page,
      pageSize: parsed.pageSize,
      totalPages,
    },
    counts: countsFromGroups(groups),
  };
}

export async function getMaterialRequest(
  actorId: string,
  id: string,
): Promise<MaterialRequestDTO> {
  await authorizeGlobalAccess(actorId, ['ADMIN', 'DIREKSI']);

  const row = await db.materialRequest.findUnique({ where: { id }, include: DETAIL_INCLUDE });

  if (!row) {
    throw new NotFoundError('FPB tidak ditemukan.');
  }

  return toDetailDto(row);
}

// ---------------------------------------------------------------------------
// Resolusi item & validasi budget
// ---------------------------------------------------------------------------

/**
 * Menyusun snapshot item dari sumbernya. Nama/UOM tidak dipercaya dari klien
 * untuk tipe yang memiliki sumber (Estimation Budget / Master Material).
 */
async function resolveMaterialRequestItems(
  tx: Prisma.TransactionClient,
  type: MaterialRequestType,
  projectId: string | null,
  items: MaterialRequestCreateInput['items'],
): Promise<ResolvedRequestItem[]> {
  if (type === 'MATERIAL_UTAMA') {
    if (!projectId) {
      throw new ValidationError('Proyek wajib dipilih untuk FPB Material Utama.');
    }

    const ids = items.map((item) => item.estimationBudgetItemId).filter((id): id is string => Boolean(id));

    if (ids.length !== items.length) {
      throw new ValidationError('Setiap item FPB Material Utama harus memilih item Estimation Budget.');
    }

    const sources = await tx.estimationBudgetItem.findMany({
      where: { id: { in: ids }, header: { projectId } },
    });
    const byId = new Map(sources.map((source) => [source.id, source]));

    return items.map((item) => {
      const source = byId.get(item.estimationBudgetItemId!);

      if (!source) {
        throw new ValidationError(
          'Salah satu item Estimation Budget tidak ditemukan pada proyek ini. Muat ulang lalu pilih kembali.',
        );
      }

      return {
        estimationBudgetItemId: source.id,
        materialMasterId: source.materialMasterId,
        materialName: source.materialName,
        specification: source.specification,
        deskripsiTarikan: source.deskripsiTarikan,
        uom: source.uom,
        qtyRequested: new Decimal(item.qtyRequested),
        estimatedUnitPrice: new Decimal(source.hargaSatuan),
      };
    });
  }

  if (type === 'MATERIAL_BANTU' || type === 'NON_PROJECT') {
    const ids = items.map((item) => item.materialMasterId).filter((id): id is string => Boolean(id));
    const label = type === 'MATERIAL_BANTU' ? 'FPB Material Bantu' : 'FPB Non Project';

    if (ids.length !== items.length) {
      throw new ValidationError(`Setiap item ${label} harus memilih Master Material.`);
    }

    const sources = await tx.materialMaster.findMany({
      where: {
        id: { in: ids },
        // FPB-MB hanya BANTU; FPB-NP menerima seluruh kategori tanpa pengkategorian.
        ...(type === 'MATERIAL_BANTU' ? { category: 'BANTU' as const } : {}),
      },
    });
    const byId = new Map(sources.map((source) => [source.id, source]));

    return items.map((item) => {
      const source = byId.get(item.materialMasterId!);

      if (!source) {
        throw new ValidationError(
          type === 'MATERIAL_BANTU'
            ? 'Salah satu material bantu tidak ditemukan di Master Material (kategori BANTU).'
            : 'Salah satu material tidak ditemukan di Master Material.',
        );
      }

      return {
        estimationBudgetItemId: null,
        materialMasterId: source.id,
        materialName: source.name,
        specification: item.specification?.trim() || null,
        deskripsiTarikan: item.deskripsiTarikan ?? '',
        uom: source.unit,
        qtyRequested: new Decimal(item.qtyRequested),
        estimatedUnitPrice: null,
      };
    });
  }

  throw new ValidationError('Jenis FPB tidak dikenal.');
}

/**
 * Menjamin total qty FPB aktif untuk satu EstimationBudgetItem tidak melebihi
 * qty budget. Baris anggaran dikunci (`FOR UPDATE`) agar dua pengajuan
 * bersamaan tidak lolos validasi masing-masing.
 */
async function assertBudgetAvailability(
  tx: Prisma.TransactionClient,
  type: MaterialRequestType,
  items: readonly ResolvedRequestItem[],
  excludeRequestId: string | null,
): Promise<void> {
  if (type !== 'MATERIAL_UTAMA') {
    return;
  }

  const requestedById = new Map<string, Decimal>();

  for (const item of items) {
    if (!item.estimationBudgetItemId) continue;
    const current = requestedById.get(item.estimationBudgetItemId) ?? new Decimal(0);
    requestedById.set(item.estimationBudgetItemId, current.plus(item.qtyRequested));
  }

  const ids = [...requestedById.keys()];

  if (ids.length === 0) {
    return;
  }

  await tx.$queryRaw`
    SELECT id FROM estimation_budget_items
    WHERE id IN (${Prisma.join(ids)})
    FOR UPDATE
  `;

  const [budgets, activeItems] = await Promise.all([
    tx.estimationBudgetItem.findMany({
      where: { id: { in: ids } },
      select: { id: true, materialName: true, qty: true },
    }),
    tx.materialRequestItem.findMany({
      where: {
        estimationBudgetItemId: { in: ids },
        ...(excludeRequestId ? { materialRequestId: { not: excludeRequestId } } : {}),
        materialRequest: { status: { in: ACTIVE_REQUEST_STATUSES } },
      },
      select: { estimationBudgetItemId: true, qtyRequested: true },
    }),
  ]);

  const budgetById = new Map(budgets.map((budget) => [budget.id, budget]));
  const usedById = new Map<string, Decimal>();

  for (const row of activeItems) {
    if (!row.estimationBudgetItemId) continue;
    const current = usedById.get(row.estimationBudgetItemId) ?? new Decimal(0);
    usedById.set(row.estimationBudgetItemId, current.plus(new Decimal(row.qtyRequested)));
  }

  for (const [id, requested] of requestedById) {
    const budget = budgetById.get(id);

    if (!budget) {
      throw new ValidationError('Salah satu item Estimation Budget tidak ditemukan.');
    }

    const remaining = remainingBudgetQty(budget.qty, usedById.get(id) ?? 0);

    if (!isQtyWithinRemaining(requested, remaining)) {
      throw new ValidationError(
        `Qty "${budget.materialName}" melebihi sisa budget (sisa ${remaining.toFixed(4)}).`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Mutasi FPB
// ---------------------------------------------------------------------------

export async function createMaterialRequest(
  actorId: string,
  input: MaterialRequestCreateInput,
): Promise<MaterialRequestDTO> {
  const actor = await authorizeGlobalAccess(actorId, ['ADMIN']);
  const parsed = materialRequestCreateSchema.parse(input);

  const created = await withTransaction(async (tx) => {
    const project = await requireProject(tx, parsed.projectId!);
    const resolved = await resolveMaterialRequestItems(
      tx,
      parsed.type,
      project.id,
      parsed.items,
    );

    await assertBudgetAvailability(tx, parsed.type, resolved, null);

    assertFieldPermissions(
      actor.role,
      'MaterialRequest',
      { type: parsed.type, notes: parsed.notes },
      'CREATE',
    );

    parsed.items.forEach((item) =>
      assertFieldPermissions(actor.role, 'MaterialRequestItem', { ...item }, 'CREATE'),
    );

    const counter = await tx.operationalDocumentCounter.upsert({
      where: { key: 'FPB' },
      create: { key: 'FPB', lastNumber: 1 },
      update: { lastNumber: { increment: 1 } },
    });
    const now = new Date();
    const { periodYear, periodMonth } = wibPeriodParts(now);
    const requestNumber = buildMaterialRequestNumber({
      sequence: counter.lastNumber,
      type: parsed.type,
      subjectCode: project.code,
      // FPB-NP memakai dua segmen: kode proyek lalu nama ADMIN pembuat.
      secondarySubjectCode: parsed.type === 'NON_PROJECT' ? actor.name : undefined,
      periodYear,
      periodMonth,
    });

    const header = await tx.materialRequest.create({
      data: {
        requestNumber,
        type: parsed.type,
        projectId: project.id,
        requestedById: actorId,
        notes: parsed.notes?.trim() || null,
        items: {
          create: resolved.map((item, index) => ({
            estimationBudgetItemId: item.estimationBudgetItemId,
            materialMasterId: item.materialMasterId,
            materialName: item.materialName,
            specification: item.specification,
            deskripsiTarikan: item.deskripsiTarikan,
            uom: item.uom,
            qtyRequested: item.qtyRequested,
            estimatedUnitPrice: item.estimatedUnitPrice,
            sortOrder: index,
          })),
        },
      },
      include: DETAIL_INCLUDE,
    });

    await logActivity(
      {
        userId: actorId,
        action: 'CREATE',
        entityName: 'MaterialRequest',
        entityId: header.id,
        newValue: requestAudit(header),
      },
      tx,
    );

    return header;
  });

  return toDetailDto(created);
}

export async function updateMaterialRequest(
  actorId: string,
  id: string,
  input: MaterialRequestUpdateInput,
): Promise<MaterialRequestDTO> {
  const actor = await authorizeGlobalAccess(actorId, ['ADMIN']);
  const parsed = materialRequestUpdateSchema.parse(input);

  const updated = await withTransaction(async (tx) => {
    await lockMaterialRequest(tx, id);

    const before = await tx.materialRequest.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!before) {
      throw new NotFoundError('FPB tidak ditemukan.');
    }

    if (before.status !== 'DRAFT') {
      throw new ConflictError('Hanya FPB berstatus DRAFT yang dapat diubah.');
    }

    const resolved = await resolveMaterialRequestItems(
      tx,
      before.type,
      before.projectId,
      parsed.items,
    );
    await assertBudgetAvailability(tx, before.type, resolved, before.id);

    assertFieldPermissions(actor.role, 'MaterialRequest', { notes: parsed.notes }, 'UPDATE');
    parsed.items.forEach((item) =>
      assertFieldPermissions(actor.role, 'MaterialRequestItem', { ...item }, 'UPDATE'),
    );

    const after = await tx.materialRequest.update({
      where: { id },
      data: {
        notes: parsed.notes?.trim() || null,
        items: {
          deleteMany: {},
          create: resolved.map((item, index) => ({
            estimationBudgetItemId: item.estimationBudgetItemId,
            materialMasterId: item.materialMasterId,
            materialName: item.materialName,
            specification: item.specification,
            deskripsiTarikan: item.deskripsiTarikan,
            uom: item.uom,
            qtyRequested: item.qtyRequested,
            estimatedUnitPrice: item.estimatedUnitPrice,
            sortOrder: index,
          })),
        },
      },
      include: DETAIL_INCLUDE,
    });

    const diff = buildAuditDiff(requestAudit(before), requestAudit(after));

    if (diff) {
      await logActivity(
        {
          userId: actorId,
          action: 'UPDATE',
          entityName: 'MaterialRequest',
          entityId: after.id,
          oldValue: diff.oldValue,
          newValue: diff.newValue,
        },
        tx,
      );
    }

    return after;
  });

  return toDetailDto(updated);
}

export async function deleteMaterialRequest(
  actorId: string,
  id: string,
): Promise<{ id: string }> {
  const actor = await authorizeGlobalAccess(actorId, ['ADMIN']);

  await withTransaction(async (tx) => {
    await lockMaterialRequest(tx, id);

    const row = await tx.materialRequest.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!row) {
      throw new NotFoundError('FPB tidak ditemukan.');
    }

    if (row.status !== 'DRAFT') {
      throw new ConflictError('Hanya FPB berstatus DRAFT yang dapat dihapus.');
    }

    assertFieldPermissions(actor.role, 'MaterialRequest', {}, 'DELETE');

    await tx.materialRequest.delete({ where: { id } });
    await logActivity(
      {
        userId: actorId,
        action: 'DELETE',
        entityName: 'MaterialRequest',
        entityId: row.id,
        oldValue: requestAudit(row),
      },
      tx,
    );
  });

  return { id };
}

// ---------------------------------------------------------------------------
// Aksi workflow (ajukan / setujui / tolak / batalkan)
// ---------------------------------------------------------------------------

export async function actOnMaterialRequest(
  actorId: string,
  id: string,
  input: MaterialRequestActionInput,
): Promise<MaterialRequestDTO> {
  const actor = await authorizeGlobalAccess(actorId, ['ADMIN', 'DIREKSI']);
  const parsed = materialRequestActionSchema.parse(input);

  const updated = await withTransaction(async (tx) => {
    await lockMaterialRequest(tx, id);

    const row = await tx.materialRequest.findUnique({
      where: { id },
      include: { items: true },
    });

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

      await assertBudgetAvailability(tx, row.type, row.items, row.id);

      const after = await tx.materialRequest.update({
        where: { id },
        data: { status: 'DIAJUKAN', submittedAt: new Date() },
        include: DETAIL_INCLUDE,
      });

      await logActivity(
        {
          userId: actorId,
          action: 'UPDATE',
          entityName: 'MaterialRequest',
          entityId: id,
          oldValue: { status: row.status },
          newValue: { status: after.status, submittedAt: after.submittedAt },
        },
        tx,
      );

      return after;
    }

    if (parsed.action === 'approve' || parsed.action === 'reject') {
      if (row.status !== 'DIAJUKAN') {
        throw new ConflictError('Hanya FPB berstatus DIAJUKAN yang dapat diputuskan.');
      }

      if (parsed.action === 'approve') {
        await assertBudgetAvailability(tx, row.type, row.items, row.id);

        const after = await tx.materialRequest.update({
          where: { id },
          data: {
            status: 'DISETUJUI',
            approvedById: actorId,
            approvedAt: new Date(),
            rejectedById: null,
            rejectedAt: null,
            rejectedReason: null,
          },
          include: DETAIL_INCLUDE,
        });

        await logActivity(
          {
            userId: actorId,
            action: 'UPDATE',
            entityName: 'MaterialRequest',
            entityId: id,
            oldValue: { status: row.status },
            newValue: { status: after.status, approvedAt: after.approvedAt },
          },
          tx,
        );

        return after;
      }

      const after = await tx.materialRequest.update({
        where: { id },
        data: {
          status: 'DITOLAK',
          rejectedById: actorId,
          rejectedAt: new Date(),
          rejectedReason: parsed.reason?.trim() || null,
        },
        include: DETAIL_INCLUDE,
      });

      await logActivity(
        {
          userId: actorId,
          action: 'UPDATE',
          entityName: 'MaterialRequest',
          entityId: id,
          oldValue: { status: row.status },
          newValue: {
            status: after.status,
            rejectedReason: after.rejectedReason,
          },
        },
        tx,
      );

      return after;
    }

    // cancel
    if (actor.role !== 'ADMIN') {
      throw new ForbiddenError('Hanya ADMIN yang dapat membatalkan FPB.');
    }
    if (!['DRAFT', 'DIAJUKAN', 'DISETUJUI'].includes(row.status)) {
      throw new ConflictError('FPB pada status ini tidak dapat dibatalkan.');
    }

    const after = await tx.materialRequest.update({
      where: { id },
      data: { status: 'DIBATALKAN' },
      include: DETAIL_INCLUDE,
    });

    await logActivity(
      {
        userId: actorId,
        action: 'UPDATE',
        entityName: 'MaterialRequest',
        entityId: id,
        oldValue: { status: row.status },
        newValue: { status: after.status },
      },
      tx,
    );

    return after;
  });

  return toDetailDto(updated);
}

// ---------------------------------------------------------------------------
// Sumber item untuk form FPB
// ---------------------------------------------------------------------------

export async function listMaterialRequestEstimationSources(
  actorId: string,
  input: MaterialRequestEstimationSourceQuery,
): Promise<MaterialRequestBudgetSourceDTO> {
  await authorizeGlobalAccess(actorId, ['ADMIN']);
  const parsed = materialRequestEstimationSourceQuerySchema.parse(input);

  const project = await db.project.findUnique({ where: { id: parsed.projectId } });

  if (!project) {
    throw new NotFoundError('Proyek tidak ditemukan.');
  }

  const q = parsed.q?.trim();
  const itemWhere: Prisma.EstimationBudgetItemWhereInput = q
    ? {
        OR: [
          { materialName: { contains: q, mode: 'insensitive' } },
          { specification: { contains: q, mode: 'insensitive' } },
          { no: { contains: q, mode: 'insensitive' } },
        ],
      }
    : {};

  const headers = await db.estimationBudgetHeader.findMany({
    where: { projectId: parsed.projectId, items: { some: itemWhere } },
    orderBy: [{ sortOrder: 'asc' }, { kodeBudget: 'asc' }],
    include: {
      items: {
        where: itemWhere,
        orderBy: [{ sortOrder: 'asc' }, { no: 'asc' }],
        take: 50,
      },
    },
    take: 20,
  });

  const itemIds = headers.flatMap((header) => header.items.map((item) => item.id));
  const usedRows =
    itemIds.length === 0
      ? []
      : await db.materialRequestItem.findMany({
          where: {
            estimationBudgetItemId: { in: itemIds },
            materialRequest: { status: { in: ACTIVE_REQUEST_STATUSES } },
          },
          select: { estimationBudgetItemId: true, qtyRequested: true },
        });

  const usedById = new Map<string, Decimal>();

  for (const row of usedRows) {
    if (!row.estimationBudgetItemId) continue;
    const current = usedById.get(row.estimationBudgetItemId) ?? new Decimal(0);
    usedById.set(row.estimationBudgetItemId, current.plus(new Decimal(row.qtyRequested)));
  }

  const mappedHeaders = headers
    .map((header) => ({
      id: header.id,
      kodeBudget: header.kodeBudget,
      namaPekerjaan: header.namaPekerjaan,
      items: header.items
        .map((item) => {
          const used = usedById.get(item.id) ?? new Decimal(0);
          const remaining = remainingBudgetQty(item.qty, used);

          return {
            id: item.id,
            no: item.no,
            materialName: item.materialName,
            specification: item.specification,
            deskripsiTarikan: item.deskripsiTarikan,
            uom: item.uom,
            qtyBudget: decimalToString(item.qty),
            qtyUsed: decimalToString(used),
            qtyRemaining: decimalToString(remaining),
            hargaSatuan: decimalToMoneyString(item.hargaSatuan),
          } satisfies MaterialRequestBudgetSourceItemDTO;
        })
        .filter((item) => new Decimal(item.qtyRemaining).gt(0)),
    }))
    .filter((header) => header.items.length > 0);

  return {
    project: toProjectDto(project),
    headers: mappedHeaders,
    totalItems: mappedHeaders.reduce((total, header) => total + header.items.length, 0),
  };
}

export async function listMaterialRequestMaterialSources(
  actorId: string,
  input: MaterialRequestMaterialSourceQuery,
): Promise<MaterialRequestMaterialSourceDTO[]> {
  await authorizeGlobalAccess(actorId, ['ADMIN']);
  const parsed = materialRequestMaterialSourceQuerySchema.parse(input);
  const q = parsed.q?.trim();

  const rows = await db.materialMaster.findMany({
    where: {
      // scope BANTU untuk FPB-MB; ALL untuk FPB-NP (tanpa pengkategorian).
      ...(parsed.scope === 'BANTU' ? { category: 'BANTU' as const } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    orderBy: [{ name: 'asc' }],
    take: 15,
  });

  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    unit: row.unit,
  }));
}
