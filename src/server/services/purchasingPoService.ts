import type { Prisma } from '@prisma/client';

import { wibPeriodParts } from '@/core/engine/operational';
import {
  calculatePurchasingHeaderTotals,
  calculatePurchasingLine,
  calculatePurchasingTotal,
  isQtyWithinFpb,
} from '@/core/engine/purchasingPo';
import { db, withTransaction, type DbClient } from '../db';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors';
import {
  assertFieldPermissions,
  authorizeGlobalAccess,
  authorizeProjectAccess,
  logActivity,
} from '../rbac';
import { formatDatabaseDate } from '../validation/dates';
import {
  linkPurchaseOrderSchema,
  purchasingPoActionSchema,
  purchasingPoCreateSchema,
  purchasingPoLinesQuerySchema,
  purchasingPoListQuerySchema,
  purchasingPoUpdateSchema,
  type PurchasingPoActionInput,
  type PurchasingPoCreateInput,
  type PurchasingPoLineInput,
  type PurchasingPoListQueryInput,
  type PurchasingPoLinesQueryInput,
} from '../validation';

export const PURCHASING_PO_READ_ROLES = ['ADMIN', 'DIREKSI', 'PURCHASING'] as const;
export const PURCHASING_PO_WRITE_ROLES = ['ADMIN', 'PURCHASING'] as const;

export interface PurchasingPoLineDTO {
  id: string;
  materialRequestItemId: string | null;
  budgetFpbItemId: string | null;
  materialMasterId: string | null;
  materialName: string;
  specification: string | null;
  uom: string;
  qty: string;
  unitPrice: string;
  discountAmount: string;
  budgetUnitPrice: string | null;
  budgetKind: 'KONTRAK' | 'ADDENDUM' | 'OVERBUDGET' | null;
  lineTotal: string;
  budgetWarning: 'PRICE_OVER_BUDGET' | 'QTY_OVERBUDGET' | null;
}

export interface PurchasingPoDTO {
  id: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  projectLocation: string | null;
  poType: 'PROJECT' | 'NON_PROJECT';
  poNumber: string;
  poDate: string;
  supplierName: string;
  brand: string;
  note: string | null;
  subtotalAmount: string;
  disc1Type: 'PERCENTAGE' | 'AMOUNT';
  disc1Value: string;
  disc2Type: 'PERCENTAGE' | 'AMOUNT';
  disc2Value: string;
  disc3Type: 'PERCENTAGE' | 'AMOUNT';
  disc3Value: string;
  discountAmount: string;
  taxMode: 'NON_TAX' | 'TAXABLE' | 'INCLUDE_TAX';
  taxPercent: string;
  taxAmount: string;
  totalAmount: string;
  status: 'DRAFT' | 'DIAJUKAN' | 'DISETUJUI' | 'DITOLAK';
  submittedAt: string | null;
  approvedAt: string | null;
  approvedById: string | null;
  createdByName: string | null;
  approvedByName: string | null;
  rejectedReason: string | null;
  linkedF2mItemId: string | null;
  lineCount: number;
  lines: PurchasingPoLineDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface PurchasingPoPageDTO {
  rows: PurchasingPoDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface PurchasingPoLinesPageDTO {
  lines: PurchasingPoLineDTO[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface FpbSourceItemDTO {
  sourceKey: string;
  sourceType: 'MATERIAL_REQUEST' | 'BUDGET_FPB';
  materialRequestId: string | null;
  materialRequestItemId: string | null;
  budgetFpbId: string | null;
  budgetFpbItemId: string | null;
  requestNumber: string;
  materialMasterId: string | null;
  materialName: string;
  specification: string | null;
  uom: string;
  approvedQty: string;
  usedQty: string;
  remainingQty: string;
  budgetUnitPrice: string | null;
  budgetKind: 'KONTRAK' | 'ADDENDUM' | 'OVERBUDGET' | null;
}

export interface PurchasingProjectOptionDTO {
  id: string;
  code: string;
  name: string;
  status: string;
}

export interface ApprovedPurchaseOrderOptionDTO {
  id: string;
  poNumber: string;
  poDate: string;
  supplierName: string;
  brand: string;
  totalAmount: string;
  lineCount: number;
}

type PoWithRelations = Prisma.PurchaseOrderGetPayload<{
  include: {
    project: { select: { id: true; code: true; name: true; location: true } };
    lines: true;
    f2mItem: { select: { id: true } };
  };
}>;

const PO_INCLUDE = {
  project: { select: { id: true, code: true, name: true, location: true } },
  lines: { orderBy: { sortOrder: 'asc' } },
  f2mItem: { select: { id: true } },
} satisfies Prisma.PurchaseOrderInclude;

const PO_SUMMARY_INCLUDE = {
  project: { select: { id: true, code: true, name: true, location: true } },
  f2mItem: { select: { id: true } },
  _count: { select: { lines: true } },
} satisfies Prisma.PurchaseOrderInclude;

type PoSummaryWithRelations = Prisma.PurchaseOrderGetPayload<{
  include: {
    project: { select: { id: true; code: true; name: true; location: true } };
    f2mItem: { select: { id: true } };
    _count: { select: { lines: true } };
  };
}>;

function mapLine(line: PoWithRelations['lines'][number]): PurchasingPoLineDTO {
  const totals = calculatePurchasingLine({
    qty: line.qty.toString(),
    unitPrice: line.unitPrice.toString(),
    discountAmount: line.discountAmount.toString(),
    budgetUnitPrice: line.budgetUnitPrice?.toString() ?? null,
    budgetKind: line.budgetKind ?? null,
  });

  return {
    id: line.id,
    materialRequestItemId: line.materialRequestItemId,
    budgetFpbItemId: line.budgetFpbItemId,
    materialMasterId: line.materialMasterId,
    materialName: line.materialName,
    specification: line.specification,
    uom: line.uom,
    qty: line.qty.toString(),
    unitPrice: line.unitPrice.toString(),
    discountAmount: line.discountAmount.toString(),
    budgetUnitPrice: line.budgetUnitPrice?.toString() ?? null,
    budgetKind: line.budgetKind ?? null,
    lineTotal: line.lineTotal.toString(),
    budgetWarning: totals.budgetWarning,
  };
}

function mapPoRecord(
  record: Omit<PoWithRelations, 'lines'>,
  lineCount: number,
  lines: PurchasingPoLineDTO[],
): PurchasingPoDTO {
  return {
    id: record.id,
    projectId: record.projectId,
    projectCode: record.project.code,
    projectName: record.project.name,
    projectLocation: record.project.location,
    poType: record.poType,
    poNumber: record.poNumber,
    poDate: formatDatabaseDate(record.poDate) ?? '',
    supplierName: record.supplierName,
    brand: record.brand,
    note: record.note,
    subtotalAmount: record.subtotalAmount.toString(),
    disc1Type: record.disc1Type,
    disc1Value: record.disc1Value.toString(),
    disc2Type: record.disc2Type,
    disc2Value: record.disc2Value.toString(),
    disc3Type: record.disc3Type,
    disc3Value: record.disc3Value.toString(),
    discountAmount: record.discountAmount.toString(),
    taxMode: record.taxMode,
    taxPercent: record.taxPercent.toString(),
    taxAmount: record.taxAmount.toString(),
    totalAmount: record.totalAmount.toString(),
    status: record.status,
    submittedAt: record.submittedAt?.toISOString() ?? null,
    approvedAt: record.approvedAt?.toISOString() ?? null,
    approvedById: record.approvedById,
    createdByName: null,
    approvedByName: null,
    rejectedReason: record.rejectedReason,
    linkedF2mItemId: record.f2mItem?.id ?? null,
    lineCount,
    lines,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function mapPo(record: PoWithRelations): PurchasingPoDTO {
  return mapPoRecord(record, record.lines.length, record.lines.map(mapLine));
}

function mapPoSummary(record: PoSummaryWithRelations): PurchasingPoDTO {
  return mapPoRecord(record, record._count.lines, []);
}

function buildPoNumber(sequence: number, projectCode: string, year: number, month: number): string {
  const seq = String(sequence).padStart(4, '0');
  const period = `${String(month).padStart(2, '0')}-${String(year).slice(-2)}`;
  return `${seq}/PO/${projectCode}/ATI-SBY/${period}`;
}

async function accessibleProjectIds(
  client: DbClient,
  userId: string,
  role: string,
): Promise<string[] | null> {
  if (role === 'ADMIN' || role === 'DIREKSI') {
    return null;
  }

  const memberships = await client.projectMember.findMany({
    where: { userId },
    select: { projectId: true },
  });

  return memberships.map((membership) => membership.projectId);
}

async function assertFpbQuantities(
  client: DbClient,
  projectId: string,
  lines: readonly PurchasingPoLineInput[],
  excludePurchaseOrderId?: string,
): Promise<void> {
  for (const line of lines) {
    if (line.materialRequestItemId && line.budgetFpbItemId) {
      throw new ValidationError('Baris PO hanya boleh menautkan satu sumber FPB.');
    }
  }

  const sourceIds = [
    ...new Set(
      lines
        .map((line) => line.materialRequestItemId)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const budgetSourceIds = [
    ...new Set(
      lines
        .map((line) => line.budgetFpbItemId)
        .filter((value): value is string => Boolean(value)),
    ),
  ];

  if (sourceIds.length > 0) {
    const sources = await client.materialRequestItem.findMany({
      where: { id: { in: sourceIds } },
      select: {
        id: true,
        qtyRequested: true,
        materialRequest: { select: { projectId: true, status: true } },
      },
    });
    const sourceMap = new Map(sources.map((source) => [source.id, source]));

    const usedLines = await client.purchaseOrderLine.findMany({
      where: {
        materialRequestItemId: { in: sourceIds },
        ...(excludePurchaseOrderId ? { purchaseOrderId: { not: excludePurchaseOrderId } } : {}),
      },
      select: {
        materialRequestItemId: true,
        qty: true,
        purchaseOrder: { select: { status: true } },
      },
    });

    const usedMap = new Map<string, number>();
    for (const used of usedLines) {
      if (!used.materialRequestItemId || used.purchaseOrder.status === 'DITOLAK') continue;
      usedMap.set(
        used.materialRequestItemId,
        (usedMap.get(used.materialRequestItemId) ?? 0) + Number(used.qty),
      );
    }

    for (const line of lines) {
      if (!line.materialRequestItemId) continue;
      const source = sourceMap.get(line.materialRequestItemId);
      if (!source) throw new NotFoundError('Item FPB sumber tidak ditemukan.');
      if (source.materialRequest.status !== 'DISETUJUI') {
        throw new ConflictError('FPB sumber harus berstatus DISETUJUI sebelum dijadikan PO.');
      }
      if (!source.materialRequest.projectId || source.materialRequest.projectId !== projectId) {
        throw new ValidationError('Item FPB berasal dari proyek yang berbeda.');
      }
      const used = usedMap.get(source.id) ?? 0;
      if (!isQtyWithinFpb(line.qty, source.qtyRequested.toString(), used)) {
        throw new ValidationError(
          `Qty ${line.materialName} melebihi sisa FPB (disetujui ${source.qtyRequested.toString()}, terpakai ${used}).`,
        );
      }
    }
  }

  if (budgetSourceIds.length > 0) {
    const sources = await client.budgetFpbItem.findMany({
      where: { id: { in: budgetSourceIds } },
      select: {
        id: true,
        qtyRequested: true,
        budgetFpb: { select: { projectId: true, status: true } },
      },
    });
    const sourceMap = new Map(sources.map((source) => [source.id, source]));

    const usedLines = await client.purchaseOrderLine.findMany({
      where: {
        budgetFpbItemId: { in: budgetSourceIds },
        ...(excludePurchaseOrderId ? { purchaseOrderId: { not: excludePurchaseOrderId } } : {}),
      },
      select: {
        budgetFpbItemId: true,
        qty: true,
        purchaseOrder: { select: { status: true } },
      },
    });

    const usedMap = new Map<string, number>();
    for (const used of usedLines) {
      if (!used.budgetFpbItemId || used.purchaseOrder.status === 'DITOLAK') continue;
      usedMap.set(
        used.budgetFpbItemId,
        (usedMap.get(used.budgetFpbItemId) ?? 0) + Number(used.qty),
      );
    }

    for (const line of lines) {
      if (!line.budgetFpbItemId) continue;
      const source = sourceMap.get(line.budgetFpbItemId);
      if (!source) throw new NotFoundError('Item FPB Addendum/Overbudget sumber tidak ditemukan.');
      if (source.budgetFpb.status !== 'DISETUJUI') {
        throw new ConflictError('FPB Addendum/Overbudget sumber harus berstatus DISETUJUI sebelum dijadikan PO.');
      }
      if (source.budgetFpb.projectId !== projectId) {
        throw new ValidationError('Item FPB Addendum/Overbudget berasal dari proyek yang berbeda.');
      }
      const used = usedMap.get(source.id) ?? 0;
      if (!isQtyWithinFpb(line.qty, source.qtyRequested.toString(), used)) {
        throw new ValidationError(
          `Qty ${line.materialName} melebihi sisa FPB (disetujui ${source.qtyRequested.toString()}, terpakai ${used}).`,
        );
      }
    }
  }
}

function buildLineCreateData(line: PurchasingPoLineInput, sortOrder: number) {
  const totals = calculatePurchasingLine({
    qty: line.qty,
    unitPrice: line.unitPrice,
    discountAmount: line.discountAmount,
    budgetUnitPrice: line.budgetUnitPrice,
    budgetKind: line.budgetKind,
  });

  return {
    materialRequestItemId: line.materialRequestItemId ?? null,
    budgetFpbItemId: line.budgetFpbItemId ?? null,
    materialMasterId: line.materialMasterId ?? null,
    materialName: line.materialName,
    specification: line.specification ?? null,
    uom: line.uom,
    qty: line.qty,
    unitPrice: line.unitPrice,
    discountAmount: line.discountAmount ?? '0',
    budgetUnitPrice: line.budgetUnitPrice ?? null,
    budgetKind: line.budgetKind ?? null,
    lineTotal: totals.lineTotal.toFixed(2),
    sortOrder,
  };
}

export async function listPurchasingPos(
  actorId: string,
  queryInput: unknown = {},
  options: { summaryOnly?: boolean } = {},
): Promise<PurchasingPoPageDTO> {
  const query = purchasingPoListQuerySchema.parse(queryInput) as PurchasingPoListQueryInput;
  const actor = await authorizeGlobalAccess(actorId, PURCHASING_PO_READ_ROLES);
  const scopedProjectIds = await accessibleProjectIds(db, actorId, actor.role);

  const where: Prisma.PurchaseOrderWhereInput = {};

  if (query.projectId) {
    if (scopedProjectIds && !scopedProjectIds.includes(query.projectId)) {
      where.projectId = '__no_access__';
    } else {
      where.projectId = query.projectId;
    }
  } else if (scopedProjectIds) {
    where.projectId = { in: scopedProjectIds };
  }

  if (query.status) {
    where.status = query.status;
  }

  if (query.q?.trim()) {
    const q = query.q.trim();
    where.OR = [
      { poNumber: { contains: q, mode: 'insensitive' } },
      { supplierName: { contains: q, mode: 'insensitive' } },
      { brand: { contains: q, mode: 'insensitive' } },
      { project: { code: { contains: q, mode: 'insensitive' } } },
      { project: { name: { contains: q, mode: 'insensitive' } } },
    ];
  }

  const total = await db.purchaseOrder.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  const page = Math.min(query.page, totalPages);

  if (options.summaryOnly) {
    const rows = await db.purchaseOrder.findMany({
      where,
      include: PO_SUMMARY_INCLUDE,
      orderBy: [{ poDate: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * query.pageSize,
      take: query.pageSize,
    });

    return {
      rows: rows.map(mapPoSummary),
      total,
      page,
      pageSize: query.pageSize,
      totalPages,
    };
  }

  const rows = await db.purchaseOrder.findMany({
    where,
    include: PO_INCLUDE,
    orderBy: [{ poDate: 'desc' }, { createdAt: 'desc' }],
    skip: (page - 1) * query.pageSize,
    take: query.pageSize,
  });

  return {
    rows: rows.map(mapPo),
    total,
    page,
    pageSize: query.pageSize,
    totalPages,
  };
}

export async function listPurchasingPoLines(
  actorId: string,
  poId: string,
  queryInput: unknown = {},
): Promise<PurchasingPoLinesPageDTO> {
  const query = purchasingPoLinesQuerySchema.parse(queryInput) as PurchasingPoLinesQueryInput;
  const actor = await authorizeGlobalAccess(actorId, PURCHASING_PO_READ_ROLES);
  const scopedProjectIds = await accessibleProjectIds(db, actorId, actor.role);
  const po = await db.purchaseOrder.findUnique({
    where: { id: poId },
    select: { id: true, projectId: true },
  });

  if (!po) {
    throw new NotFoundError('Purchase Order tidak ditemukan.');
  }
  if (scopedProjectIds && !scopedProjectIds.includes(po.projectId)) {
    throw new NotFoundError('Purchase Order tidak ditemukan.');
  }

  const total = await db.purchaseOrderLine.count({ where: { purchaseOrderId: poId } });
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  const page = Math.min(query.page, totalPages);
  const lines = await db.purchaseOrderLine.findMany({
    where: { purchaseOrderId: poId },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    skip: (page - 1) * query.pageSize,
    take: query.pageSize,
  });

  return {
    lines: lines.map(mapLine),
    page,
    pageSize: query.pageSize,
    total,
    totalPages,
    hasMore: page < totalPages,
  };
}

export async function getPurchasingPo(actorId: string, poId: string): Promise<PurchasingPoDTO> {
  const actor = await authorizeGlobalAccess(actorId, PURCHASING_PO_READ_ROLES);
  const scopedProjectIds = await accessibleProjectIds(db, actorId, actor.role);
  const record = await db.purchaseOrder.findUnique({ where: { id: poId }, include: PO_INCLUDE });

  if (!record) {
    throw new NotFoundError('Purchase Order tidak ditemukan.');
  }
  if (scopedProjectIds && !scopedProjectIds.includes(record.projectId)) {
    throw new NotFoundError('Purchase Order tidak ditemukan.');
  }

  const dto = mapPo(record);
  const userIds = [record.createdById, record.approvedById].filter(
    (id): id is string => Boolean(id),
  );

  if (userIds.length > 0) {
    const users = await db.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true },
    });
    const nameById = new Map(users.map((user) => [user.id, user.name]));

    dto.createdByName = record.createdById ? nameById.get(record.createdById) ?? null : null;
    dto.approvedByName = record.approvedById ? nameById.get(record.approvedById) ?? null : null;
  }

  return dto;
}

export async function createPurchasingPo(
  actorId: string,
  input: unknown,
): Promise<PurchasingPoDTO> {
  const parsed = purchasingPoCreateSchema.parse(input) as PurchasingPoCreateInput;
  const access = await authorizeProjectAccess(actorId, parsed.projectId, PURCHASING_PO_WRITE_ROLES, {
    mode: 'write',
  });

  return withTransaction(async (tx) => {
    assertFieldPermissions(
      access.user.role,
      'PurchaseOrder',
      {
        poType: parsed.poType,
        poDate: parsed.poDate,
        supplierName: parsed.supplierName,
        brand: parsed.brand,
        note: parsed.note,
        disc1Type: parsed.disc1Type,
        disc1Value: parsed.disc1Value,
        disc2Type: parsed.disc2Type,
        disc2Value: parsed.disc2Value,
        disc3Type: parsed.disc3Type,
        disc3Value: parsed.disc3Value,
        taxMode: parsed.taxMode,
        taxPercent: parsed.taxPercent,
      },
      'CREATE',
    );
    parsed.lines.forEach((line) =>
      assertFieldPermissions(
        access.user.role,
        'PurchaseOrderLine',
        {
          materialRequestItemId: line.materialRequestItemId,
          budgetFpbItemId: line.budgetFpbItemId,
          materialMasterId: line.materialMasterId,
          materialName: line.materialName,
          specification: line.specification,
          uom: line.uom,
          qty: line.qty,
          unitPrice: line.unitPrice,
          discountAmount: line.discountAmount,
          budgetUnitPrice: line.budgetUnitPrice,
          budgetKind: line.budgetKind,
        },
        'CREATE',
      ),
    );

    await assertFpbQuantities(tx, access.project.id, parsed.lines);

    const counter = await tx.operationalDocumentCounter.upsert({
      where: { key: `PO:${access.project.id}` },
      create: { key: `PO:${access.project.id}`, lastNumber: 1 },
      update: { lastNumber: { increment: 1 } },
    });
    const now = new Date();
    const { periodYear, periodMonth } = wibPeriodParts(now);
    const poNumber = buildPoNumber(counter.lastNumber, access.project.code, periodYear, periodMonth);
    const lineData = parsed.lines.map((line, index) => buildLineCreateData(line, index));
    const headerTotals = calculatePurchasingHeaderTotals({
      subtotal: calculatePurchasingTotal(parsed.lines),
      discounts: [
        { type: parsed.disc1Type, value: parsed.disc1Value },
        { type: parsed.disc2Type, value: parsed.disc2Value },
        { type: parsed.disc3Type, value: parsed.disc3Value },
      ],
      taxMode: parsed.taxMode,
      taxPercent: parsed.taxPercent,
    });

    const created = await tx.purchaseOrder.create({
      data: {
        projectId: access.project.id,
        poType: parsed.poType,
        poNumber,
        poDate: new Date(`${parsed.poDate}T00:00:00.000Z`),
        supplierName: parsed.supplierName,
        brand: parsed.brand,
        note: parsed.note?.trim() || null,
        subtotalAmount: headerTotals.subtotal.toFixed(2),
        disc1Type: parsed.disc1Type,
        disc1Value: parsed.disc1Value,
        disc2Type: parsed.disc2Type,
        disc2Value: parsed.disc2Value,
        disc3Type: parsed.disc3Type,
        disc3Value: parsed.disc3Value,
        discountAmount: headerTotals.discountAmount.toFixed(2),
        taxMode: parsed.taxMode,
        taxPercent: parsed.taxPercent,
        taxAmount: headerTotals.taxAmount.toFixed(2),
        totalAmount: headerTotals.totalAmount.toFixed(2),
        createdById: actorId,
        lines: { create: lineData },
      },
      include: PO_INCLUDE,
    });

    await logActivity(
      {
        userId: actorId,
        action: 'CREATE',
        entityName: 'PurchaseOrder',
        entityId: created.id,
        newValue: {
          poNumber,
          poType: parsed.poType,
          totalAmount: headerTotals.totalAmount.toFixed(2),
          taxAmount: headerTotals.taxAmount.toFixed(2),
          lineCount: lineData.length,
        },
      },
      tx,
    );

    return mapPo(created);
  });
}

export async function updatePurchasingPo(
  actorId: string,
  poId: string,
  input: unknown,
): Promise<PurchasingPoDTO> {
  const parsed = purchasingPoUpdateSchema.parse(input) as PurchasingPoCreateInput;

  return withTransaction(async (tx) => {
    const existing = await tx.purchaseOrder.findUnique({
      where: { id: poId },
      include: { lines: true, f2mItem: { select: { id: true } } },
    });

    if (!existing) {
      throw new NotFoundError('Purchase Order tidak ditemukan.');
    }

    const access = await authorizeProjectAccess(
      actorId,
      existing.projectId,
      PURCHASING_PO_WRITE_ROLES,
      { mode: 'write', client: tx },
    );

    if (parsed.projectId !== existing.projectId) {
      throw new ValidationError('Proyek PO tidak boleh dipindahkan.');
    }
    if (existing.status !== 'DRAFT' && existing.status !== 'DITOLAK') {
      throw new ConflictError('Hanya PO berstatus DRAFT atau DITOLAK yang dapat diubah.');
    }
    if (existing.f2mItem) {
      throw new ConflictError('PO yang sudah tertaut ke F2M tidak dapat diubah.');
    }

    assertFieldPermissions(
      access.user.role,
      'PurchaseOrder',
      {
        poType: parsed.poType,
        poDate: parsed.poDate,
        supplierName: parsed.supplierName,
        brand: parsed.brand,
        note: parsed.note,
        disc1Type: parsed.disc1Type,
        disc1Value: parsed.disc1Value,
        disc2Type: parsed.disc2Type,
        disc2Value: parsed.disc2Value,
        disc3Type: parsed.disc3Type,
        disc3Value: parsed.disc3Value,
        taxMode: parsed.taxMode,
        taxPercent: parsed.taxPercent,
      },
      'UPDATE',
    );

    await assertFpbQuantities(tx, existing.projectId, parsed.lines, poId);

    const lineData = parsed.lines.map((line, index) => buildLineCreateData(line, index));
    const headerTotals = calculatePurchasingHeaderTotals({
      subtotal: calculatePurchasingTotal(parsed.lines),
      discounts: [
        { type: parsed.disc1Type, value: parsed.disc1Value },
        { type: parsed.disc2Type, value: parsed.disc2Value },
        { type: parsed.disc3Type, value: parsed.disc3Value },
      ],
      taxMode: parsed.taxMode,
      taxPercent: parsed.taxPercent,
    });

    await tx.purchaseOrderLine.deleteMany({ where: { purchaseOrderId: poId } });

    const updated = await tx.purchaseOrder.update({
      where: { id: poId },
      data: {
        poType: parsed.poType,
        poDate: new Date(`${parsed.poDate}T00:00:00.000Z`),
        supplierName: parsed.supplierName,
        brand: parsed.brand,
        note: parsed.note?.trim() || null,
        subtotalAmount: headerTotals.subtotal.toFixed(2),
        disc1Type: parsed.disc1Type,
        disc1Value: parsed.disc1Value,
        disc2Type: parsed.disc2Type,
        disc2Value: parsed.disc2Value,
        disc3Type: parsed.disc3Type,
        disc3Value: parsed.disc3Value,
        discountAmount: headerTotals.discountAmount.toFixed(2),
        taxMode: parsed.taxMode,
        taxPercent: parsed.taxPercent,
        taxAmount: headerTotals.taxAmount.toFixed(2),
        totalAmount: headerTotals.totalAmount.toFixed(2),
        status: 'DRAFT',
        rejectedReason: null,
        lines: { create: lineData },
      },
      include: PO_INCLUDE,
    });

    await logActivity(
      {
        userId: actorId,
        action: 'UPDATE',
        entityName: 'PurchaseOrder',
        entityId: poId,
        oldValue: { totalAmount: existing.totalAmount.toString(), status: existing.status },
        newValue: {
          totalAmount: headerTotals.totalAmount.toFixed(2),
          taxAmount: headerTotals.taxAmount.toFixed(2),
          lineCount: lineData.length,
          status: 'DRAFT',
        },
      },
      tx,
    );

    return mapPo(updated);
  });
}

export async function actOnPurchasingPo(
  actorId: string,
  poId: string,
  input: unknown,
  options: { summaryOnly?: boolean } = {},
): Promise<PurchasingPoDTO> {
  const parsed = purchasingPoActionSchema.parse(input) as PurchasingPoActionInput;

  return withTransaction(async (tx) => {
    const existing = await tx.purchaseOrder.findUnique({
      where: { id: poId },
      include: { lines: true },
    });

    if (!existing) {
      throw new NotFoundError('Purchase Order tidak ditemukan.');
    }

    const isDecision = parsed.action === 'approve' || parsed.action === 'reject';
    const access = await authorizeProjectAccess(
      actorId,
      existing.projectId,
      isDecision ? ['DIREKSI'] : PURCHASING_PO_WRITE_ROLES,
      { mode: isDecision ? 'read' : 'write', allowDireksiWrite: isDecision, client: tx },
    );

    let data: Prisma.PurchaseOrderUpdateInput;

    if (parsed.action === 'submit') {
      if (existing.status !== 'DRAFT' && existing.status !== 'DITOLAK') {
        throw new ConflictError('Hanya PO DRAFT/DITOLAK yang dapat diajukan.');
      }
      if (existing.lines.length === 0) {
        throw new ValidationError('PO minimal memiliki satu baris material sebelum diajukan.');
      }
      data = { status: 'DIAJUKAN', submittedAt: new Date(), rejectedReason: null };
    } else if (parsed.action === 'approve') {
      if (existing.status !== 'DIAJUKAN') {
        throw new ConflictError('Hanya PO DIAJUKAN yang dapat disetujui.');
      }
      data = {
        status: 'DISETUJUI',
        approvedAt: new Date(),
        approvedById: access.user.id,
        rejectedReason: null,
      };
    } else if (parsed.action === 'resetDraft') {
      if (access.user.role !== 'ADMIN') {
        throw new ForbiddenError('Hanya ADMIN yang dapat mengembalikan PO ke draft.');
      }
      if (existing.status !== 'DISETUJUI') {
        throw new ConflictError('Hanya PO DISETUJUI yang dapat dikembalikan ke draft oleh ADMIN.');
      }
      const [f2mItem, receiptCount] = await Promise.all([
        tx.purchaseOrderItem.findUnique({
          where: { purchaseOrderId: poId },
          select: { id: true },
        }),
        tx.materialReceipt.count({ where: { purchaseOrderId: poId } }),
      ]);
      if (f2mItem) {
        throw new ConflictError(
          'PO tidak dapat dikembalikan ke draft karena sudah tertaut ke F2M. Lepaskan tautan di F2M lebih dulu.',
        );
      }
      if (receiptCount > 0) {
        throw new ConflictError(
          'PO tidak dapat dikembalikan ke draft karena sudah memiliki TTM. Selesaikan TTM terkait lebih dulu.',
        );
      }
      data = {
        status: 'DRAFT',
        submittedAt: null,
        approvedAt: null,
        approvedById: null,
        rejectedReason: null,
      };
    } else {
      if (existing.status !== 'DIAJUKAN') {
        throw new ConflictError('Hanya PO DIAJUKAN yang dapat ditolak.');
      }
      data = {
        status: 'DITOLAK',
        rejectedReason: parsed.reason?.trim() || null,
        approvedAt: null,
        approvedById: null,
      };
    }

    if (options.summaryOnly) {
      const updated = await tx.purchaseOrder.update({
        where: { id: poId },
        data,
        include: PO_SUMMARY_INCLUDE,
      });

      await logActivity(
        {
          userId: actorId,
          action: 'UPDATE',
          entityName: 'PurchaseOrder',
          entityId: poId,
          oldValue: { status: existing.status },
          newValue: { status: updated.status, reason: parsed.reason ?? null },
        },
        tx,
      );

      return mapPoSummary(updated);
    }

    const updated = await tx.purchaseOrder.update({
      where: { id: poId },
      data,
      include: PO_INCLUDE,
    });

    await logActivity(
      {
        userId: actorId,
        action: 'UPDATE',
        entityName: 'PurchaseOrder',
        entityId: poId,
        oldValue: { status: existing.status },
        newValue: { status: updated.status, reason: parsed.reason ?? null },
      },
      tx,
    );

    return mapPo(updated);
  });
}

export async function deletePurchasingPo(actorId: string, poId: string): Promise<void> {
  await withTransaction(async (tx) => {
    const existing = await tx.purchaseOrder.findUnique({
      where: { id: poId },
      include: { f2mItem: { select: { id: true } } },
    });

    if (!existing) {
      throw new NotFoundError('Purchase Order tidak ditemukan.');
    }

    await authorizeProjectAccess(actorId, existing.projectId, PURCHASING_PO_WRITE_ROLES, {
      mode: 'write',
      client: tx,
    });

    if (existing.f2mItem) {
      throw new ConflictError('PO yang sudah tertaut ke F2M tidak dapat dihapus.');
    }
    if (existing.status === 'DISETUJUI' || existing.status === 'DIAJUKAN') {
      throw new ConflictError('PO yang sudah diajukan/disetejui Direksi tidak dapat dihapus.');
    }
    if ((await tx.materialReceipt.count({ where: { purchaseOrderId: poId } })) > 0) {
      throw new ConflictError('PO yang sudah memiliki TTM tidak dapat dihapus.');
    }

    await tx.purchaseOrder.delete({ where: { id: poId } });
    await logActivity(
      {
        userId: actorId,
        action: 'DELETE',
        entityName: 'PurchaseOrder',
        entityId: poId,
        oldValue: { poNumber: existing.poNumber, status: existing.status },
      },
      tx,
    );
  });
}

export async function listFpbSourceItems(
  actorId: string,
  projectId: string,
  poType: 'PROJECT' | 'NON_PROJECT',
): Promise<FpbSourceItemDTO[]> {
  await authorizeProjectAccess(actorId, projectId, PURCHASING_PO_READ_ROLES, { mode: 'read' });

  const types =
    poType === 'PROJECT' ? (['MATERIAL_UTAMA', 'MATERIAL_BANTU'] as const) : (['NON_PROJECT'] as const);

  const requests = await db.materialRequest.findMany({
    where: { projectId, status: 'DISETUJUI', type: { in: [...types] } },
    include: {
      items: {
        include: {
          estimationBudgetItem: {
            select: { hargaSatuan: true, header: { select: { budgetKind: true } } },
          },
        },
        orderBy: { sortOrder: 'asc' },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  const itemIds = requests.flatMap((request) => request.items.map((item) => item.id));
  const usedLines =
    itemIds.length === 0
      ? []
      : await db.purchaseOrderLine.findMany({
          where: { materialRequestItemId: { in: itemIds } },
          select: {
            materialRequestItemId: true,
            qty: true,
            purchaseOrder: { select: { status: true } },
          },
        });
  const usedMap = new Map<string, number>();

  for (const used of usedLines) {
    if (!used.materialRequestItemId || used.purchaseOrder.status === 'DITOLAK') {
      continue;
    }
    usedMap.set(
      used.materialRequestItemId,
      (usedMap.get(used.materialRequestItemId) ?? 0) + Number(used.qty),
    );
  }

  const materialRequestItems: FpbSourceItemDTO[] = requests.flatMap((request) =>
    request.items
      .map((item) => {
        const used = usedMap.get(item.id) ?? 0;
        const remaining = Math.max(Number(item.qtyRequested) - used, 0);
        const budgetKind =
          request.budgetPool ?? item.estimationBudgetItem?.header.budgetKind ?? null;

        return {
          sourceKey: `mr:${item.id}`,
          sourceType: 'MATERIAL_REQUEST' as const,
          materialRequestId: request.id,
          materialRequestItemId: item.id,
          budgetFpbId: null,
          budgetFpbItemId: null,
          requestNumber: request.requestNumber,
          materialMasterId: item.materialMasterId,
          materialName: item.materialName,
          specification: item.specification,
          uom: item.uom,
          approvedQty: item.qtyRequested.toString(),
          usedQty: String(used),
          remainingQty: String(remaining),
          budgetUnitPrice: item.estimationBudgetItem?.hargaSatuan.toString() ?? null,
          budgetKind,
        } satisfies FpbSourceItemDTO;
      })
      .filter((item) => Number(item.remainingQty) > 0),
  );

  if (poType !== 'PROJECT') {
    return materialRequestItems;
  }

  const budgetRequests = await db.budgetFpb.findMany({
    where: { projectId, status: 'DISETUJUI', kind: { in: ['ADDENDUM', 'OVERBUDGET'] } },
    include: {
      items: { orderBy: { sortOrder: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const budgetItemIds = budgetRequests.flatMap((request) => request.items.map((item) => item.id));
  const budgetUsedLines =
    budgetItemIds.length === 0
      ? []
      : await db.purchaseOrderLine.findMany({
          where: { budgetFpbItemId: { in: budgetItemIds } },
          select: {
            budgetFpbItemId: true,
            qty: true,
            purchaseOrder: { select: { status: true } },
          },
        });
  const budgetUsedMap = new Map<string, number>();

  for (const used of budgetUsedLines) {
    if (!used.budgetFpbItemId || used.purchaseOrder.status === 'DITOLAK') {
      continue;
    }
    budgetUsedMap.set(
      used.budgetFpbItemId,
      (budgetUsedMap.get(used.budgetFpbItemId) ?? 0) + Number(used.qty),
    );
  }

  const budgetItems: FpbSourceItemDTO[] = budgetRequests.flatMap((request) =>
    request.items
      .map((item) => {
        const used = budgetUsedMap.get(item.id) ?? 0;
        const remaining = Math.max(Number(item.qtyRequested) - used, 0);

        return {
          sourceKey: `bf:${item.id}`,
          sourceType: 'BUDGET_FPB' as const,
          materialRequestId: null,
          materialRequestItemId: null,
          budgetFpbId: request.id,
          budgetFpbItemId: item.id,
          requestNumber: request.requestNumber,
          materialMasterId: item.materialMasterId,
          materialName: item.materialName,
          specification: item.specification,
          uom: item.uom,
          approvedQty: item.qtyRequested.toString(),
          usedQty: String(used),
          remainingQty: String(remaining),
          budgetUnitPrice: null,
          budgetKind: request.kind,
        } satisfies FpbSourceItemDTO;
      })
      .filter((item) => Number(item.remainingQty) > 0),
  );

  return [...materialRequestItems, ...budgetItems];
}

export async function listPurchasingProjectOptions(
  actorId: string,
): Promise<PurchasingProjectOptionDTO[]> {
  const actor = await authorizeGlobalAccess(actorId, PURCHASING_PO_READ_ROLES);
  const scopedProjectIds = await accessibleProjectIds(db, actorId, actor.role);

  const projects = await db.project.findMany({
    where: scopedProjectIds ? { id: { in: scopedProjectIds } } : {},
    select: { id: true, code: true, name: true, status: true },
    orderBy: { code: 'asc' },
  });

  return projects;
}

export async function listApprovedPurchaseOrderOptions(
  actorId: string,
  projectId: string,
): Promise<ApprovedPurchaseOrderOptionDTO[]> {
  await authorizeProjectAccess(actorId, projectId, PURCHASING_PO_READ_ROLES, { mode: 'read' });

  const records = await db.purchaseOrder.findMany({
    where: { projectId, status: 'DISETUJUI', f2mItem: null },
    include: { lines: { select: { id: true } } },
    orderBy: [{ poDate: 'desc' }, { poNumber: 'asc' }],
  });

  return records.map((record) => ({
    id: record.id,
    poNumber: record.poNumber,
    poDate: formatDatabaseDate(record.poDate) ?? '',
    supplierName: record.supplierName,
    brand: record.brand,
    totalAmount: record.totalAmount.toString(),
    lineCount: record.lines.length,
  }));
}

export async function linkPurchaseOrderToItem(
  actorId: string,
  projectId: string,
  purchaseOrderItemId: string,
  input: unknown,
): Promise<{ purchaseOrderItemId: string; purchaseOrderId: string; poValue: string }> {
  const parsed = linkPurchaseOrderSchema.parse(input);

  return withTransaction(async (tx) => {
    const access = await authorizeProjectAccess(
      actorId,
      projectId,
      ['ADMIN', 'PURCHASING'],
      { mode: 'write', client: tx },
    );

    const item = await tx.purchaseOrderItem.findUnique({
      where: { id: purchaseOrderItemId },
      include: {
        budgetItem: { select: { projectId: true } },
        paymentTerms: { select: { id: true } },
      },
    });

    if (!item || item.budgetItem.projectId !== projectId) {
      throw new NotFoundError('Item PO tidak ditemukan pada proyek ini.');
    }
    if (item.purchaseOrderId) {
      throw new ConflictError('Item PO ini sudah tertaut ke PO Master.');
    }

    const master = await tx.purchaseOrder.findUnique({
      where: { id: parsed.purchaseOrderId },
      include: { f2mItem: { select: { id: true } } },
    });

    if (!master) {
      throw new NotFoundError('PO Master tidak ditemukan.');
    }
    if (master.projectId !== projectId) {
      throw new ValidationError('PO Master berasal dari proyek yang berbeda.');
    }
    if (master.status !== 'DISETUJUI') {
      throw new ConflictError('Hanya PO Master yang sudah disetujui dapat ditautkan.');
    }
    if (master.f2mItem) {
      throw new ConflictError('PO Master sudah dipakai item PO lain (1 PO = 1 item).');
    }

    assertFieldPermissions(
      access.user.role,
      'PurchaseOrderItem',
      {
        purchaseOrderId: master.id,
        poNumber: master.poNumber,
        supplierName: master.supplierName,
        brand: master.brand,
        poValue: master.totalAmount.toString(),
        isForecast: false,
      },
      'UPDATE',
    );

    await tx.purchaseOrderItem.update({
      where: { id: purchaseOrderItemId },
      data: {
        purchaseOrderId: master.id,
        poNumber: master.poNumber,
        supplierName: master.supplierName,
        brand: master.brand,
        poValue: master.totalAmount,
        isForecast: false,
      },
    });

    if (item.paymentTerms.length === 0) {
      await tx.poPaymentTerm.create({
        data: {
          purchaseOrderItemId,
          label: 'Pelunasan',
          percentage: 100,
          amount: master.totalAmount,
          sortOrder: 0,
        },
      });
    }

    await logActivity(
      {
        userId: actorId,
        action: 'UPDATE',
        entityName: 'PurchaseOrderItem',
        entityId: purchaseOrderItemId,
        oldValue: { purchaseOrderId: null },
        newValue: { purchaseOrderId: master.id, poNumber: master.poNumber },
      },
      tx,
    );

    return {
      purchaseOrderItemId,
      purchaseOrderId: master.id,
      poValue: master.totalAmount.toString(),
    };
  });
}
