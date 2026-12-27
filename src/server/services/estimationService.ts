import { Prisma } from '@prisma/client';
import type {
  EstimationBudgetApproval,
  EstimationBudgetApprovalStatus,
  EstimationBudgetHeader,
  EstimationBudgetItem,
  EstimationBudgetKind,
  Project,
  SystemRole,
} from '@prisma/client';
import Decimal from 'decimal.js';

import {
  calculateGrandTotal,
  calculateItemsTotal,
  calculateLineTotal,
  nextBudgetCode,
  nextItemNo,
} from '@/core/engine';
import { db, withTransaction, type DbClient } from '../db';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors';
import {
  assertFieldPermissions,
  authorizeGlobalAccess,
  authorizeProjectAccess,
  buildAuditDiff,
  logActivity,
} from '../rbac';
import { decimalToMoneyString, decimalToString } from '../serializers';
import {
  estimationBudgetActionSchema,
  estimationHeaderCreateSchema,
  saveEstimationBudgetSchema,
  saveEstimationHeaderSchema,
  type EstimationBudgetActionInput,
  type EstimationHeaderCreateInput,
  type EstimationItemInput,
  type SaveEstimationBudgetInput,
  type SaveEstimationHeaderInput,
} from '../validation';

/** Role yang boleh membaca modul Estimasi. */
const ESTIMATION_READ_ROLES = ['ADMIN', 'DIREKSI', 'ESTIMATOR', 'QS'] as const;

/** ADMIN dan ESTIMATOR boleh mengubah dan mengajukan budget Estimasi. */
const ESTIMATION_WRITE_ROLES = ['ADMIN', 'ESTIMATOR'] as const;

// ---------------------------------------------------------------------------
// DTO
// ---------------------------------------------------------------------------

export interface EstimationBudgetItemDTO {
  id: string;
  no: string;
  materialMasterId: string | null;
  materialName: string;
  specification: string | null;
  deskripsiTarikan: string;
  qty: string;
  uom: string;
  hargaSatuan: string;
  totalHarga: string;
  sortOrder: number;
}

export interface EstimationBudgetHeaderDTO {
  id: string;
  kodeBudget: string;
  namaPekerjaan: string;
  budgetKind: EstimationBudgetKind;
  sourceReference: string | null;
  sortOrder: number;
  totalBudget: string;
  itemCount: number;
  items: EstimationBudgetItemDTO[];
}

export interface EstimationBudgetProjectDTO {
  id: string;
  code: string;
  name: string;
  location: string | null;
  status: string;
}

export type EstimationBudgetApprovalStatusDTO = EstimationBudgetApprovalStatus;

export interface EstimationBudgetApprovalDTO {
  status: EstimationBudgetApprovalStatusDTO;
  submittedAt: string | null;
  submittedBy: { id: string; name: string } | null;
  approvedAt: string | null;
  approvedBy: { id: string; name: string } | null;
  rejectedReason: string | null;
}

export interface EstimationBudgetApprovalHistoryDTO {
  status: EstimationBudgetApprovalStatusDTO;
  actor: { id: string; name: string };
  reason: string | null;
  at: string;
}

export interface EstimationBudgetPermissionsDTO {
  canEdit: boolean;
  canSubmit: boolean;
  canDecide: boolean;
  canResetDraft?: boolean;
}

export interface EstimationBudgetDTO {
  project: EstimationBudgetProjectDTO;
  headers: EstimationBudgetHeaderDTO[];
  approval: EstimationBudgetApprovalDTO;
  approvalHistory: EstimationBudgetApprovalHistoryDTO[];
  permissions: EstimationBudgetPermissionsDTO;
  totals: {
    totalEstimasi: string;
    headerCount: number;
    itemCount: number;
  };
}

export interface EstimationProjectRowDTO {
  project: EstimationBudgetProjectDTO;
  approvalStatus: EstimationBudgetApprovalStatusDTO;
  headerCount: number;
  itemCount: number;
  totalEstimasi: string;
}

export interface EstimationProjectListDTO {
  projects: EstimationProjectRowDTO[];
  totals: {
    projectCount: number;
    headerCount: number;
    itemCount: number;
    totalEstimasi: string;
  };
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

type HeaderWithItems = EstimationBudgetHeader & { items: EstimationBudgetItem[] };

interface AmountLike {
  qty: unknown;
  hargaSatuan: unknown;
}

function amountOf(row: AmountLike): { qty: string; hargaSatuan: string } {
  return { qty: String(row.qty), hargaSatuan: String(row.hargaSatuan) };
}

function itemsTotal(items: readonly AmountLike[]): Decimal {
  return calculateItemsTotal(items.map(amountOf));
}

function toProjectDto(project: Project): EstimationBudgetProjectDTO {
  return {
    id: project.id,
    code: project.code,
    name: project.name,
    location: project.location,
    status: project.status,
  };
}

function toItemDto(row: EstimationBudgetItem): EstimationBudgetItemDTO {
  return {
    id: row.id,
    no: row.no,
    materialMasterId: row.materialMasterId,
    materialName: row.materialName,
    specification: row.specification,
    deskripsiTarikan: row.deskripsiTarikan,
    qty: decimalToString(row.qty),
    uom: row.uom,
    hargaSatuan: decimalToMoneyString(row.hargaSatuan),
    totalHarga: decimalToMoneyString(calculateLineTotal(amountOf(row))),
    sortOrder: row.sortOrder,
  };
}

function sortItems(items: readonly EstimationBudgetItem[]): EstimationBudgetItem[] {
  return [...items].sort((left, right) => {
    if (left.sortOrder !== right.sortOrder) {
      return left.sortOrder - right.sortOrder;
    }

    return left.no.localeCompare(right.no, 'id', { numeric: true });
  });
}

function toHeaderDto(row: HeaderWithItems): EstimationBudgetHeaderDTO {
  const items = sortItems(row.items);

  return {
    id: row.id,
    kodeBudget: row.kodeBudget,
    namaPekerjaan: row.namaPekerjaan,
    budgetKind: row.budgetKind,
    sourceReference: row.sourceReference,
    sortOrder: row.sortOrder,
    totalBudget: decimalToMoneyString(itemsTotal(items)),
    itemCount: items.length,
    items: items.map(toItemDto),
  };
}

type ApprovalWithActors = EstimationBudgetApproval & {
  submittedBy: { id: string; name: string } | null;
  approvedBy: { id: string; name: string } | null;
};

function toApprovalDto(row: ApprovalWithActors | null): EstimationBudgetApprovalDTO {
  return {
    status: row?.status ?? 'DRAFT',
    submittedAt: row?.submittedAt?.toISOString() ?? null,
    submittedBy: row?.submittedBy ?? null,
    approvedAt: row?.approvedAt?.toISOString() ?? null,
    approvedBy: row?.approvedBy ?? null,
    rejectedReason: row?.rejectedReason ?? null,
  };
}

function toPermissions(
  role: SystemRole,
  status: EstimationBudgetApprovalStatus,
): EstimationBudgetPermissionsDTO {
  const editable = status === 'DRAFT' || status === 'DITOLAK';
  const canWrite = role === 'ADMIN' || role === 'ESTIMATOR';
  return {
    canEdit: canWrite && editable,
    canSubmit: canWrite && editable,
    canDecide: role === 'DIREKSI' && status === 'DIAJUKAN',
    canResetDraft: role === 'ADMIN' && status === 'DISETUJUI',
  };
}

/** Kunci baris proyek lalu pastikan budget masih boleh diubah (DRAFT/DITOLAK). */
async function assertEstimationEditable(tx: DbClient, projectId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM projects WHERE id = ${projectId} FOR UPDATE`;
  const approval = await tx.estimationBudgetApproval.findUnique({ where: { projectId } });
  if (approval && approval.status !== 'DRAFT' && approval.status !== 'DITOLAK') {
    throw new ConflictError('Budget Estimasi sudah diajukan atau disetujui Direksi dan tidak dapat diubah.');
  }
}

function toBudgetDto(
  project: Project,
  headers: readonly HeaderWithItems[],
  approval: ApprovalWithActors | null,
  actorRole: SystemRole,
  approvalHistory: EstimationBudgetApprovalHistoryDTO[] = [],
): EstimationBudgetDTO {
  const headerDtos = headers.map(toHeaderDto);
  const allItems = headers.flatMap((header) => header.items);
  const approvalDto = toApprovalDto(approval);

  return {
    project: toProjectDto(project),
    headers: headerDtos,
    approval: approvalDto,
    approvalHistory,
    permissions: toPermissions(actorRole, approvalDto.status),
    totals: {
      totalEstimasi: decimalToMoneyString(calculateGrandTotal(allItems.map(amountOf))),
      headerCount: headerDtos.length,
      itemCount: allItems.length,
    },
  };
}

function headerAudit(row: EstimationBudgetHeader): Record<string, unknown> {
  return {
    kodeBudget: row.kodeBudget,
    namaPekerjaan: row.namaPekerjaan,
    budgetKind: row.budgetKind,
    sourceReference: row.sourceReference,
    sortOrder: row.sortOrder,
  };
}

function itemAudit(row: EstimationBudgetItem): Record<string, unknown> {
  return {
    no: row.no,
    materialMasterId: row.materialMasterId,
    materialName: row.materialName,
    specification: row.specification,
    deskripsiTarikan: row.deskripsiTarikan,
    qty: row.qty.toString(),
    uom: row.uom,
    hargaSatuan: row.hargaSatuan.toString(),
    sortOrder: row.sortOrder,
  };
}

/** Payload field-level yang benar-benar dikirim pengguna (bukan turunan server). */
function itemPermissionPayload(item: EstimationItemInput): Record<string, unknown> {
  return {
    materialMasterId: item.materialMasterId,
    specification: item.specification ?? undefined,
    deskripsiTarikan: item.deskripsiTarikan,
    qty: item.qty,
    uom: item.uom,
    hargaSatuan: item.hargaSatuan,
  };
}

// ---------------------------------------------------------------------------
// Baca
// ---------------------------------------------------------------------------

/** Daftar proyek beserta ringkasan estimasi (ADMIN, DIREKSI, ESTIMATOR, QS). */
export async function listEstimationProjects(
  actorId: string,
): Promise<EstimationProjectListDTO> {
  const actor = await authorizeGlobalAccess(actorId, ESTIMATION_READ_ROLES);

  const projects = await db.project.findMany({
    where:
      actor.role === 'ADMIN' || actor.role === 'DIREKSI'
        ? {}
        : { members: { some: { userId: actorId } } },
    orderBy: [{ name: 'asc' }],
    include: {
      estimationBudgetApproval: { select: { status: true } },
      estimationBudgetHeaders: {
        include: {
          items: { select: { qty: true, hargaSatuan: true } },
        },
      },
    },
  });

  const rows: EstimationProjectRowDTO[] = projects.map((project) => {
    const headers = project.estimationBudgetHeaders;
    const items = headers.flatMap((header) => header.items);
    const total = itemsTotal(items);

    return {
      project: toProjectDto(project),
      approvalStatus: project.estimationBudgetApproval?.status ?? 'DRAFT',
      headerCount: headers.length,
      itemCount: items.length,
      totalEstimasi: decimalToMoneyString(total),
    };
  });

  const allItems = projects.flatMap((project) =>
    project.estimationBudgetHeaders.flatMap((header) => header.items),
  );

  return {
    projects: rows,
    totals: {
      projectCount: rows.length,
      headerCount: rows.reduce((total, row) => total + row.headerCount, 0),
      itemCount: allItems.length,
      totalEstimasi: decimalToMoneyString(itemsTotal(allItems)),
    },
  };
}

/** Detail satu proyek: seluruh Kode Budget + item + total. */
export async function getEstimationBudget(
  actorId: string,
  projectId: string,
): Promise<EstimationBudgetDTO> {
  const access = await authorizeProjectAccess(actorId, projectId, ESTIMATION_READ_ROLES, {
    mode: 'read',
  });

  const headers = await db.estimationBudgetHeader.findMany({
    where: { projectId },
    orderBy: [{ sortOrder: 'asc' }, { kodeBudget: 'asc' }],
    include: { items: true },
  });

  const approval = await db.estimationBudgetApproval.findUnique({
    where: { projectId },
    include: {
      submittedBy: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
    },
  });

  const historyRows = approval
    ? await db.activityLog.findMany({
        where: { entityName: 'EstimationBudgetApproval', entityId: approval.id },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { user: { select: { id: true, name: true } } },
      })
    : [];
  const approvalHistory: EstimationBudgetApprovalHistoryDTO[] = historyRows.flatMap((row) => {
    const value = row.newValue as { status?: unknown; reason?: unknown } | null;
    const statuses: EstimationBudgetApprovalStatusDTO[] = [
      'DRAFT',
      'DIAJUKAN',
      'DISETUJUI',
      'DITOLAK',
    ];
    return value && statuses.includes(value.status as EstimationBudgetApprovalStatusDTO)
      ? [
          {
            status: value.status as EstimationBudgetApprovalStatusDTO,
            actor: row.user,
            reason: typeof value.reason === 'string' ? value.reason : null,
            at: row.createdAt.toISOString(),
          },
        ]
      : [];
  });

  return toBudgetDto(access.project, headers, approval, access.effectiveRole, approvalHistory);
}

// ---------------------------------------------------------------------------
// Header (tambah & hapus; kode otomatis, tanpa edit)
// ---------------------------------------------------------------------------

export async function createEstimationHeader(
  actorId: string,
  projectId: string,
  input: EstimationHeaderCreateInput,
): Promise<EstimationBudgetHeaderDTO> {
  const access = await authorizeProjectAccess(actorId, projectId, ESTIMATION_WRITE_ROLES, { mode: 'write' });
  const parsed = estimationHeaderCreateSchema.parse(input);

  assertFieldPermissions(
    access.effectiveRole,
    'EstimationBudgetHeader',
    {
      namaPekerjaan: parsed.namaPekerjaan,
      budgetKind: parsed.budgetKind,
      sourceReference: parsed.sourceReference ?? null,
    },
    'CREATE',
  );

  const created = await withTransaction(async (tx) => {
    await assertEstimationEditable(tx, projectId);
    const existing = await tx.estimationBudgetHeader.findMany({
      where: { projectId },
      select: { kodeBudget: true, sortOrder: true },
    });
    const kodeBudget = nextBudgetCode(existing.map((row) => row.kodeBudget));
    const sortOrder = existing.reduce((max, row) => Math.max(max, row.sortOrder), 0) + 1;

    const row = await tx.estimationBudgetHeader.create({
      data: {
        projectId,
        kodeBudget,
        namaPekerjaan: parsed.namaPekerjaan,
        budgetKind: parsed.budgetKind,
        sourceReference: parsed.sourceReference?.trim() || null,
        sortOrder,
      },
    });

    await logActivity(
      {
        userId: actorId,
        action: 'CREATE',
        entityName: 'EstimationBudgetHeader',
        entityId: row.id,
        newValue: headerAudit(row),
      },
      tx,
    );

    return { ...row, items: [] as EstimationBudgetItem[] };
  });

  return toHeaderDto(created);
}

export async function deleteEstimationHeader(
  actorId: string,
  projectId: string,
  headerId: string,
): Promise<{ id: string }> {
  const access = await authorizeProjectAccess(actorId, projectId, ESTIMATION_WRITE_ROLES, { mode: 'write' });

  assertFieldPermissions(access.effectiveRole, 'EstimationBudgetHeader', {}, 'DELETE');

  const header = await db.estimationBudgetHeader.findFirst({
    where: { id: headerId, projectId },
    include: { items: true },
  });

  if (!header) {
    throw new NotFoundError('Kode budget tidak ditemukan pada proyek ini.');
  }

  await withTransaction(async (tx) => {
    await assertEstimationEditable(tx, projectId);
    await tx.estimationBudgetHeader.delete({ where: { id: header.id } });
    await logActivity(
      {
        userId: actorId,
        action: 'DELETE',
        entityName: 'EstimationBudgetHeader',
        entityId: header.id,
        oldValue: {
          ...headerAudit(header),
          items: header.items.map(itemAudit),
        },
      },
      tx,
    );
  });

  return { id: header.id };
}

// ---------------------------------------------------------------------------
// Item (simpan per pekerjaan / seluruh proyek)
// ---------------------------------------------------------------------------

async function persistHeaderItems(
  tx: DbClient,
  actorId: string,
  actorRole: SystemRole,
  header: EstimationBudgetHeader,
  items: readonly EstimationItemInput[],
): Promise<HeaderWithItems> {
  const existing = await tx.estimationBudgetItem.findMany({
    where: { headerId: header.id },
    orderBy: [{ sortOrder: 'asc' }, { no: 'asc' }],
  });

  const materialIds = [...new Set(items.map((item) => item.materialMasterId))];
  const materials =
    materialIds.length === 0
      ? []
      : await tx.materialMaster.findMany({ where: { id: { in: materialIds } } });
  const materialById = new Map(materials.map((material) => [material.id, material]));
  const missingMaterialIds = materialIds.filter((id) => !materialById.has(id));

  if (missingMaterialIds.length > 0) {
    throw new ValidationError(
      'Material yang dipilih tidak ditemukan di Master Material. Muat ulang lalu pilih kembali.',
      { materialMasterIds: missingMaterialIds },
    );
  }

  const existingById = new Map(existing.map((row) => [row.id, row]));
  const seenIds = new Set<string>();
  const keptIds = new Set<string>();
  const knownNos = existing.map((row) => row.no);
  const saved: EstimationBudgetItem[] = [];
  let sortOrder = 0;

  for (const item of items) {
    const material = materialById.get(item.materialMasterId);

    if (!material) {
      throw new ValidationError('Material yang dipilih tidak ditemukan di Master Material.');
    }

    const data = {
      materialMasterId: material.id,
      materialName: material.name,
      specification: item.specification?.trim() ? item.specification.trim() : null,
      deskripsiTarikan: item.deskripsiTarikan ?? '',
      qty: new Decimal(item.qty),
      uom: item.uom,
      hargaSatuan: new Decimal(item.hargaSatuan),
      sortOrder: sortOrder++,
    };

    if (item.id) {
      const before = existingById.get(item.id);

      if (!before || seenIds.has(item.id)) {
        throw new NotFoundError('Baris estimasi tidak ditemukan pada pekerjaan ini.');
      }

      seenIds.add(item.id);
      keptIds.add(item.id);
      assertFieldPermissions(
        actorRole,
        'EstimationBudgetItem',
        itemPermissionPayload(item),
        'UPDATE',
      );

      const after = await tx.estimationBudgetItem.update({
        where: { id: before.id },
        data,
      });
      const diff = buildAuditDiff(itemAudit(before), itemAudit(after));

      if (diff) {
        await logActivity(
          {
            userId: actorId,
            action: 'UPDATE',
            entityName: 'EstimationBudgetItem',
            entityId: after.id,
            oldValue: diff.oldValue,
            newValue: diff.newValue,
          },
          tx,
        );
      }

      saved.push(after);
      continue;
    }

    assertFieldPermissions(
      actorRole,
      'EstimationBudgetItem',
      itemPermissionPayload(item),
      'CREATE',
    );

    const no = nextItemNo(header.kodeBudget, knownNos);
    knownNos.push(no);

    const created = await tx.estimationBudgetItem.create({
      data: { headerId: header.id, no, ...data },
    });

    await logActivity(
      {
        userId: actorId,
        action: 'CREATE',
        entityName: 'EstimationBudgetItem',
        entityId: created.id,
        newValue: itemAudit(created),
      },
      tx,
    );

    saved.push(created);
  }

  for (const row of existing) {
    if (keptIds.has(row.id)) {
      continue;
    }

    assertFieldPermissions(actorRole, 'EstimationBudgetItem', {}, 'DELETE');

    await tx.estimationBudgetItem.delete({ where: { id: row.id } });
    await logActivity(
      {
        userId: actorId,
        action: 'DELETE',
        entityName: 'EstimationBudgetItem',
        entityId: row.id,
        oldValue: itemAudit(row),
      },
      tx,
    );
  }

  return { ...header, items: saved };
}

/** Simpan perubahan item pada satu Kode Budget aktif. */
export async function saveEstimationHeaderItems(
  actorId: string,
  projectId: string,
  headerId: string,
  input: SaveEstimationHeaderInput,
): Promise<EstimationBudgetHeaderDTO> {
  const access = await authorizeProjectAccess(actorId, projectId, ESTIMATION_WRITE_ROLES, { mode: 'write' });
  const parsed = saveEstimationHeaderSchema.parse(input);

  const saved = await withTransaction(async (tx) => {
    await assertEstimationEditable(tx, projectId);
    const header = await tx.estimationBudgetHeader.findFirst({
      where: { id: headerId, projectId },
    });

    if (!header) {
      throw new NotFoundError('Kode budget tidak ditemukan pada proyek ini.');
    }

    return persistHeaderItems(tx, actorId, access.effectiveRole, header, parsed.items);
  });

  return toHeaderDto(saved);
}

/** Simpan seluruh Kode Budget + item sekaligus (satu transaksi). */
export async function saveEstimationBudget(
  actorId: string,
  projectId: string,
  input: SaveEstimationBudgetInput,
): Promise<EstimationBudgetDTO> {
  const access = await authorizeProjectAccess(actorId, projectId, ESTIMATION_WRITE_ROLES, { mode: 'write' });
  const parsed = saveEstimationBudgetSchema.parse(input);

  await withTransaction(async (tx) => {
    await assertEstimationEditable(tx, projectId);
    const headers = await tx.estimationBudgetHeader.findMany({ where: { projectId } });
    const byId = new Map(headers.map((header) => [header.id, header]));

    for (const entry of parsed.headers) {
      const header = byId.get(entry.headerId);

      if (!header) {
        throw new NotFoundError('Salah satu kode budget tidak ditemukan pada proyek ini.');
      }

      await persistHeaderItems(tx, actorId, access.effectiveRole, header, entry.items);
    }
  });

  return getEstimationBudget(actorId, projectId);
}

// ---------------------------------------------------------------------------
// Approval Direksi (per proyek, seluruh budget)
// ---------------------------------------------------------------------------

/** Ajukan (ADMIN/ESTIMATOR) atau setujui/tolak (DIREKSI) Budget Estimasi satu proyek. */
export async function actOnEstimationBudget(
  actorId: string,
  projectId: string,
  input: unknown,
): Promise<EstimationBudgetDTO> {
  const parsed: EstimationBudgetActionInput = estimationBudgetActionSchema.parse(input);
  const isDecision = parsed.action === 'approve' || parsed.action === 'reject';

  const access = await authorizeProjectAccess(
    actorId,
    projectId,
    isDecision ? ['DIREKSI'] : ESTIMATION_WRITE_ROLES,
    { mode: isDecision ? 'read' : 'write', allowDireksiWrite: isDecision },
  );

  if (parsed.action === 'resetDraft' && access.user.role !== 'ADMIN') {
    throw new ForbiddenError('Hanya ADMIN yang dapat mengembalikan Budget Estimasi ke draft.');
  }

  await withTransaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects WHERE id = ${projectId} FOR UPDATE`;
    const existing = await tx.estimationBudgetApproval.findUnique({ where: { projectId } });
    const status: EstimationBudgetApprovalStatus = existing?.status ?? 'DRAFT';
    const now = new Date();
    let data: {
      status: EstimationBudgetApprovalStatus;
      submittedAt?: Date | null;
      submittedById?: string | null;
      approvedAt?: Date | null;
      approvedById?: string | null;
      rejectedReason?: string | null;
    };

    if (parsed.action === 'submit') {
      if (status !== 'DRAFT' && status !== 'DITOLAK') {
        throw new ConflictError('Hanya budget Estimasi DRAFT/DITOLAK yang dapat diajukan.');
      }
      const itemCount = await tx.estimationBudgetItem.count({
        where: { header: { projectId } },
      });
      if (itemCount === 0) {
        throw new ValidationError('Budget Estimasi minimal memiliki satu item sebelum diajukan.');
      }
      data = {
        status: 'DIAJUKAN',
        submittedAt: now,
        submittedById: actorId,
        approvedAt: null,
        approvedById: null,
        rejectedReason: null,
      };
    } else if (parsed.action === 'approve') {
      if (status !== 'DIAJUKAN') {
        throw new ConflictError('Hanya budget Estimasi DIAJUKAN yang dapat disetujui.');
      }
      data = {
        status: 'DISETUJUI',
        approvedAt: now,
        approvedById: actorId,
        rejectedReason: null,
      };
    } else if (parsed.action === 'resetDraft') {
      if (status !== 'DISETUJUI') {
        throw new ConflictError('Hanya budget Estimasi DISETUJUI yang dapat dikembalikan ke draft oleh ADMIN.');
      }
      const [activeFpb, activeBudgetFpb] = await Promise.all([
        tx.materialRequest.count({ where: { projectId, status: { not: 'DIBATALKAN' } } }),
        tx.budgetFpb.count({ where: { projectId, status: { not: 'DIBATALKAN' } } }),
      ]);
      if (activeFpb + activeBudgetFpb > 0) {
        throw new ConflictError(
          'Budget Estimasi tidak dapat dikembalikan ke draft karena masih dipakai FPB. Selesaikan/minta pembatalan FPB terkait lebih dulu (FPB harus dibatalkan sebelum Budget dibuka).',
        );
      }
      data = {
        status: 'DRAFT',
        submittedAt: null,
        submittedById: null,
        approvedAt: null,
        approvedById: null,
        rejectedReason: null,
      };
    } else {
      if (status !== 'DIAJUKAN') {
        throw new ConflictError('Hanya budget Estimasi DIAJUKAN yang dapat ditolak.');
      }
      data = {
        status: 'DITOLAK',
        approvedAt: null,
        approvedById: null,
        rejectedReason: parsed.reason?.trim() ?? null,
      };
    }

    const approval = await tx.estimationBudgetApproval.upsert({
      where: { projectId },
      create: { projectId, ...data },
      update: data,
    });

    // Siklus notifikasi = jumlah pengajuan sebelumnya + 1 (unik per pengajuan ulang).
    const cycle =
      parsed.action === 'submit'
        ? (await tx.activityLog.count({
            where: { entityName: 'EstimationBudgetApproval', entityId: approval.id },
          })) + 1
        : 0;

    await logActivity(
      {
        userId: actorId,
        action: 'UPDATE',
        entityName: 'EstimationBudgetApproval',
        entityId: approval.id,
        oldValue: { status },
        newValue: { status: approval.status, reason: parsed.reason?.trim() ?? null },
      },
      tx,
    );

    if (parsed.action === 'submit') {
      const [recipients, project] = await Promise.all([
        tx.user.findMany({
          where: { role: 'DIREKSI', isActive: true },
          select: { id: true },
        }),
        tx.project.findUnique({
          where: { id: projectId },
          select: { code: true, name: true },
        }),
      ]);

      if (recipients.length > 0 && project) {
        await tx.notification.createMany({
          data: recipients.map((user) => ({
            userId: user.id,
            projectId,
            estimationBudgetApprovalId: approval.id,
            approvalStep: cycle,
            installmentType: 'ESTIMATION_BUDGET_APPROVAL',
            title: 'Approval Budget Estimasi menunggu keputusan',
            message: `${project.code} ${project.name} · Budget Estimasi diajukan ke Direksi`,
            dueDate: now,
            amount: new Prisma.Decimal(0),
          })),
          skipDuplicates: true,
        });
      }
    } else {
      await tx.notification.updateMany({
        where: { estimationBudgetApprovalId: approval.id, isRead: false },
        data: { isRead: true },
      });
    }
  });

  return getEstimationBudget(actorId, projectId);
}
