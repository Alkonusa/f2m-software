import type {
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
import { NotFoundError, ValidationError } from '../errors';
import {
  assertFieldPermissions,
  authorizeGlobalAccess,
  authorizeProjectAccess,
  buildAuditDiff,
  logActivity,
} from '../rbac';
import { decimalToMoneyString, decimalToString } from '../serializers';
import {
  estimationHeaderCreateSchema,
  saveEstimationBudgetSchema,
  saveEstimationHeaderSchema,
  type EstimationHeaderCreateInput,
  type EstimationItemInput,
  type SaveEstimationBudgetInput,
  type SaveEstimationHeaderInput,
} from '../validation';

/** Role yang boleh membaca modul Estimasi; QS hanya membaca. */
const ESTIMATION_READ_ROLES = ['ADMIN', 'ESTIMATOR', 'QS'] as const;

/** Role yang boleh mengubah budget Estimasi. */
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

export interface EstimationBudgetDTO {
  project: EstimationBudgetProjectDTO;
  headers: EstimationBudgetHeaderDTO[];
  totals: {
    totalEstimasi: string;
    headerCount: number;
    itemCount: number;
  };
}

export interface EstimationProjectRowDTO {
  project: EstimationBudgetProjectDTO;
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

function toBudgetDto(project: Project, headers: readonly HeaderWithItems[]): EstimationBudgetDTO {
  const headerDtos = headers.map(toHeaderDto);
  const allItems = headers.flatMap((header) => header.items);

  return {
    project: toProjectDto(project),
    headers: headerDtos,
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

/** Daftar proyek beserta ringkasan estimasi (ADMIN, ESTIMATOR, QS). */
export async function listEstimationProjects(
  actorId: string,
): Promise<EstimationProjectListDTO> {
  const actor = await authorizeGlobalAccess(actorId, ESTIMATION_READ_ROLES);

  const projects = await db.project.findMany({
    where: actor.role === 'ADMIN' ? {} : { members: { some: { userId: actorId } } },
    orderBy: [{ name: 'asc' }],
    include: {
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

  return toBudgetDto(access.project, headers);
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
