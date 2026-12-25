import { Prisma } from '@prisma/client';
import type {
  MaterialIssueItem,
  MaterialReceiptItem,
  ProjectStock,
  ProjectStockMovement,
  SystemRole,
} from '@prisma/client';
import Decimal from 'decimal.js';

import {
  assertReceiptQtyWithinOrder,
  buildFieldDocumentNumber,
  nextStockQty,
  remainingPoQty,
  sumQty,
  wibPeriodParts,
} from '@/core/engine';
import { db, withTransaction } from '../db';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import { authorizeProjectAccess, logActivity } from '../rbac';
import { decimalToString } from '../serializers';
import { formatDatabaseDate, toDatabaseDate } from '../validation/dates';
import {
  LOGISTICS_PAGE_SIZE,
  materialIssueCreateSchema,
  materialIssueListQuerySchema,
  materialReceiptCreateSchema,
  materialReceiptListQuerySchema,
  projectStockQuerySchema,
  type MaterialIssueCreateInput,
  type MaterialIssueListQuery,
  type MaterialReceiptCreateInput,
  type MaterialReceiptListQuery,
  type ProjectStockQuery,
} from '../validation';

/**
 * Layanan Logistik Lapangan: TTM (material masuk), Gudang Proyek (saldo stok),
 * dan FPMP (material keluar).
 *
 * Stok disimpan sebagai saldo (`ProjectStock`) sekaligus ledger
 * (`ProjectStockMovement`). Semua qty memakai `decimal.js` dan mutasi berjalan
 * dalam satu transaksi dengan `ActivityLog`.
 */

const READ_ROLES: readonly SystemRole[] = [
  'ADMIN',
  'DIREKSI',
  'PIC_PROYEK',
  'PM_PROYEK',
  'KEUANGAN',
  'PURCHASING',
];

const WRITE_ROLES: readonly SystemRole[] = ['ADMIN'];

// ---------------------------------------------------------------------------
// DTO
// ---------------------------------------------------------------------------

export interface LogisticsPartyDTO {
  id: string;
  name: string;
  role: string;
}

export interface LogisticsProjectDTO {
  id: string;
  code: string;
  name: string;
}

export interface MaterialReceiptItemDTO {
  id: string;
  purchaseOrderLineId: string;
  materialMasterId: string | null;
  materialName: string;
  specification: string | null;
  uom: string;
  qtyReceived: string;
}

export interface MaterialReceiptSummaryDTO {
  id: string;
  receiptNumber: string;
  formNumber: string | null;
  projectId: string;
  project: LogisticsProjectDTO;
  purchaseOrderId: string;
  poNumber: string;
  supplierName: string;
  receivedDate: string;
  notes: string | null;
  receivedBy: LogisticsPartyDTO;
  itemCount: number;
  totalQty: string;
  qtyByUom: Array<{ uom: string; qty: string }>;
  createdAt: string;
}

export interface MaterialReceiptDTO extends MaterialReceiptSummaryDTO {
  items: MaterialReceiptItemDTO[];
}

export interface MaterialReceiptListDTO {
  receipts: MaterialReceiptSummaryDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ProjectStockDTO {
  id: string;
  materialMasterId: string;
  materialName: string;
  uom: string;
  qtyOnHand: string;
  qtyIn: string;
  qtyOut: string;
}

export interface ProjectStockMovementDTO {
  id: string;
  materialName: string;
  uom: string;
  qty: string;
  source: 'TTM' | 'FPMP';
  sourceId: string;
  sourceNumber: string;
  movementDate: string;
}

export interface ProjectWarehouseDTO {
  project: LogisticsProjectDTO;
  stocks: ProjectStockDTO[];
  movements: ProjectStockMovementDTO[];
  totals: {
    materialCount: number;
    qtyByUom: Array<{ uom: string; onHand: string; qtyIn: string; qtyOut: string }>;
  };
}

export interface MaterialIssueItemDTO {
  id: string;
  projectStockId: string;
  materialMasterId: string | null;
  materialName: string;
  uom: string;
  qtyIssued: string;
}

export interface MaterialIssueSummaryDTO {
  id: string;
  issueNumber: string;
  formNumber: string | null;
  projectId: string;
  issueDate: string;
  notes: string | null;
  issuedBy: LogisticsPartyDTO;
  itemCount: number;
  totalQty: string;
  qtyByUom: Array<{ uom: string; qty: string }>;
  createdAt: string;
}

export interface MaterialIssueDTO extends MaterialIssueSummaryDTO {
  items: MaterialIssueItemDTO[];
}

export interface MaterialIssueListDTO {
  issues: MaterialIssueSummaryDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ReceiptSourceLineDTO {
  id: string;
  materialMasterId: string | null;
  materialName: string;
  specification: string | null;
  uom: string;
  orderedQty: string;
  receivedQty: string;
  remainingQty: string;
}

export interface ReceiptSourceDTO {
  purchaseOrderId: string;
  poNumber: string;
  poDate: string;
  supplierName: string;
  status: string;
  lines: ReceiptSourceLineDTO[];
}

// ---------------------------------------------------------------------------
// Include & mapper
// ---------------------------------------------------------------------------

const RECEIPT_INCLUDE = {
  project: { select: { id: true, code: true, name: true } },
  purchaseOrder: { select: { id: true, poNumber: true, supplierName: true } },
  receivedBy: { select: { id: true, name: true, role: true } },
  items: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.MaterialReceiptInclude;

type ReceiptRow = Prisma.MaterialReceiptGetPayload<{ include: typeof RECEIPT_INCLUDE }>;

const ISSUE_INCLUDE = {
  issuedBy: { select: { id: true, name: true, role: true } },
  items: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.MaterialIssueInclude;

type IssueRow = Prisma.MaterialIssueGetPayload<{ include: typeof ISSUE_INCLUDE }>;

function qtyByUomOf(
  items: ReadonlyArray<{ uom: string; qty: Decimal | Prisma.Decimal }>,
): Array<{ uom: string; qty: string }> {
  const totals = new Map<string, Decimal>();

  for (const item of items) {
    const previous = totals.get(item.uom) ?? new Decimal(0);
    totals.set(item.uom, previous.plus(item.qty.toString()));
  }

  return [...totals.entries()]
    .map(([uom, qty]) => ({ uom, qty: qty.toString() }))
    .sort((a, b) => a.uom.localeCompare(b.uom));
}

function totalQtyOf(items: ReadonlyArray<{ qty: Decimal | Prisma.Decimal }>): string {
  return sumQty(items.map((item) => item.qty.toString())).toString();
}

function toReceiptItemDto(item: MaterialReceiptItem): MaterialReceiptItemDTO {
  return {
    id: item.id,
    purchaseOrderLineId: item.purchaseOrderLineId,
    materialMasterId: item.materialMasterId,
    materialName: item.materialName,
    specification: item.specification,
    uom: item.uom,
    qtyReceived: decimalToString(item.qtyReceived),
  };
}

function toReceiptSummaryDto(row: ReceiptRow): MaterialReceiptSummaryDTO {
  return {
    id: row.id,
    receiptNumber: row.receiptNumber,
    formNumber: row.formNumber,
    projectId: row.projectId,
    project: { id: row.project.id, code: row.project.code, name: row.project.name },
    purchaseOrderId: row.purchaseOrderId,
    poNumber: row.purchaseOrder.poNumber,
    supplierName: row.purchaseOrder.supplierName,
    receivedDate: formatDatabaseDate(row.receivedDate) ?? '',
    notes: row.notes,
    receivedBy: { id: row.receivedBy.id, name: row.receivedBy.name, role: row.receivedBy.role },
    itemCount: row.items.length,
    totalQty: totalQtyOf(row.items.map((item) => ({ qty: item.qtyReceived }))),
    qtyByUom: qtyByUomOf(row.items.map((item) => ({ uom: item.uom, qty: item.qtyReceived }))),
    createdAt: row.createdAt.toISOString(),
  };
}

function toReceiptDto(row: ReceiptRow): MaterialReceiptDTO {
  return { ...toReceiptSummaryDto(row), items: row.items.map(toReceiptItemDto) };
}

function toIssueItemDto(item: MaterialIssueItem): MaterialIssueItemDTO {
  return {
    id: item.id,
    projectStockId: item.projectStockId,
    materialMasterId: item.materialMasterId,
    materialName: item.materialName,
    uom: item.uom,
    qtyIssued: decimalToString(item.qtyIssued),
  };
}

function toIssueSummaryDto(row: IssueRow): MaterialIssueSummaryDTO {
  return {
    id: row.id,
    issueNumber: row.issueNumber,
    formNumber: row.formNumber,
    projectId: row.projectId,
    issueDate: formatDatabaseDate(row.issueDate) ?? '',
    notes: row.notes,
    issuedBy: { id: row.issuedBy.id, name: row.issuedBy.name, role: row.issuedBy.role },
    itemCount: row.items.length,
    totalQty: totalQtyOf(row.items.map((item) => ({ qty: item.qtyIssued }))),
    qtyByUom: qtyByUomOf(row.items.map((item) => ({ uom: item.uom, qty: item.qtyIssued }))),
    createdAt: row.createdAt.toISOString(),
  };
}

function toIssueDto(row: IssueRow): MaterialIssueDTO {
  return { ...toIssueSummaryDto(row), items: row.items.map(toIssueItemDto) };
}

function toStockDto(row: ProjectStock): ProjectStockDTO {
  return {
    id: row.id,
    materialMasterId: row.materialMasterId,
    materialName: row.materialName,
    uom: row.uom,
    qtyOnHand: decimalToString(row.qtyOnHand),
    qtyIn: decimalToString(row.qtyIn),
    qtyOut: decimalToString(row.qtyOut),
  };
}

function toMovementDto(row: ProjectStockMovement): ProjectStockMovementDTO {
  return {
    id: row.id,
    materialName: row.materialName,
    uom: row.uom,
    qty: decimalToString(row.qty),
    source: row.source,
    sourceId: row.sourceId,
    sourceNumber: row.sourceNumber,
    movementDate: formatDatabaseDate(row.movementDate) ?? '',
  };
}

function receiptAudit(row: ReceiptRow): Record<string, unknown> {
  return {
    receiptNumber: row.receiptNumber,
    formNumber: row.formNumber,
    projectId: row.projectId,
    purchaseOrderId: row.purchaseOrderId,
    receivedDate: formatDatabaseDate(row.receivedDate),
    notes: row.notes,
    items: row.items.map((item) => ({
      purchaseOrderLineId: item.purchaseOrderLineId,
      materialName: item.materialName,
      uom: item.uom,
      qtyReceived: decimalToString(item.qtyReceived),
    })),
  };
}

function issueAudit(row: IssueRow): Record<string, unknown> {
  return {
    issueNumber: row.issueNumber,
    formNumber: row.formNumber,
    projectId: row.projectId,
    issueDate: formatDatabaseDate(row.issueDate),
    notes: row.notes,
    items: row.items.map((item) => ({
      projectStockId: item.projectStockId,
      materialName: item.materialName,
      uom: item.uom,
      qtyIssued: decimalToString(item.qtyIssued),
    })),
  };
}

function resolvePage(
  page: number | undefined,
  pageSize: number | undefined,
  total: number,
): { page: number; pageSize: number; skip: number; totalPages: number } {
  const size = pageSize ?? LOGISTICS_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const safePage = Math.min(Math.max(page ?? 1, 1), totalPages);

  return { page: safePage, pageSize: size, skip: (safePage - 1) * size, totalPages };
}

async function lockRow(
  tx: Prisma.TransactionClient,
  table: 'po_detail' | 'project_stocks' | 'material_receipts' | 'material_issues',
  id: string,
): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM ${Prisma.raw(table)} WHERE id = ${id} FOR UPDATE
  `;

  if (rows.length === 0) {
    throw new NotFoundError('Data yang diminta tidak ditemukan.');
  }
}

async function nextDocumentNumber(
  tx: Prisma.TransactionClient,
  key: string,
  prefix: string,
  projectCode: string,
  now: Date,
): Promise<string> {
  const counter = await tx.operationalDocumentCounter.upsert({
    where: { key },
    create: { key, lastNumber: 1 },
    update: { lastNumber: { increment: 1 } },
  });
  const { periodYear, periodMonth } = wibPeriodParts(now);

  return buildFieldDocumentNumber({
    sequence: counter.lastNumber,
    prefix,
    subjectCode: projectCode,
    periodYear,
    periodMonth,
  });
}

// ---------------------------------------------------------------------------
// TTM
// ---------------------------------------------------------------------------

export async function listMaterialReceipts(
  actorId: string,
  projectId: string,
  query: Partial<MaterialReceiptListQuery> = {},
): Promise<MaterialReceiptListDTO> {
  await authorizeProjectAccess(actorId, projectId, READ_ROLES, { mode: 'read' });
  const parsed = materialReceiptListQuerySchema.parse(query);

  const where: Prisma.MaterialReceiptWhereInput = { projectId };

  if (parsed.purchaseOrderId) {
    where.purchaseOrderId = parsed.purchaseOrderId;
  }

  if (parsed.q) {
    where.OR = [
      { receiptNumber: { contains: parsed.q, mode: 'insensitive' } },
      { formNumber: { contains: parsed.q, mode: 'insensitive' } },
      { notes: { contains: parsed.q, mode: 'insensitive' } },
      { purchaseOrder: { poNumber: { contains: parsed.q, mode: 'insensitive' } } },
      { purchaseOrder: { supplierName: { contains: parsed.q, mode: 'insensitive' } } },
    ];
  }

  const total = await db.materialReceipt.count({ where });
  const pageInfo = resolvePage(parsed.page, parsed.pageSize, total);
  const rows = await db.materialReceipt.findMany({
    where,
    include: RECEIPT_INCLUDE,
    orderBy: [{ receivedDate: 'desc' }, { createdAt: 'desc' }],
    skip: pageInfo.skip,
    take: pageInfo.pageSize,
  });

  return {
    receipts: rows.map(toReceiptSummaryDto),
    total,
    page: pageInfo.page,
    pageSize: pageInfo.pageSize,
    totalPages: pageInfo.totalPages,
  };
}

export async function getMaterialReceipt(
  actorId: string,
  projectId: string,
  receiptId: string,
): Promise<MaterialReceiptDTO> {
  await authorizeProjectAccess(actorId, projectId, READ_ROLES, { mode: 'read' });

  const row = await db.materialReceipt.findFirst({
    where: { id: receiptId, projectId },
    include: RECEIPT_INCLUDE,
  });

  if (!row) {
    throw new NotFoundError('TTM tidak ditemukan pada proyek ini.');
  }

  return toReceiptDto(row);
}

export async function listReceiptSources(
  actorId: string,
  projectId: string,
): Promise<ReceiptSourceDTO[]> {
  await authorizeProjectAccess(actorId, projectId, READ_ROLES, { mode: 'read' });

  const orders = await db.purchaseOrder.findMany({
    where: { projectId, status: 'DISETUJUI' },
    select: {
      id: true,
      poNumber: true,
      poDate: true,
      supplierName: true,
      status: true,
      lines: {
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          materialMasterId: true,
          materialName: true,
          specification: true,
          uom: true,
          qty: true,
        },
      },
    },
    orderBy: [{ poDate: 'desc' }, { poNumber: 'desc' }],
  });

  if (orders.length === 0) {
    return [];
  }

  const lineIds = orders.flatMap((order) => order.lines.map((line) => line.id));
  const grouped = await db.materialReceiptItem.groupBy({
    by: ['purchaseOrderLineId'],
    where: { purchaseOrderLineId: { in: lineIds } },
    _sum: { qtyReceived: true },
  });
  const receivedByLine = new Map(
    grouped.map((row) => [
      row.purchaseOrderLineId,
      new Decimal(row._sum.qtyReceived?.toString() ?? '0'),
    ]),
  );

  return orders.map((order) => ({
    purchaseOrderId: order.id,
    poNumber: order.poNumber,
    poDate: formatDatabaseDate(order.poDate) ?? '',
    supplierName: order.supplierName,
    status: order.status,
    lines: order.lines.map((line) => {
      const received = receivedByLine.get(line.id) ?? new Decimal(0);

      return {
        id: line.id,
        materialMasterId: line.materialMasterId,
        materialName: line.materialName,
        specification: line.specification,
        uom: line.uom,
        orderedQty: decimalToString(line.qty),
        receivedQty: received.toString(),
        remainingQty: remainingPoQty(line.qty.toString(), received.toString()).toString(),
      };
    }),
  }));
}

export async function createMaterialReceipt(
  actorId: string,
  projectId: string,
  input: MaterialReceiptCreateInput,
): Promise<MaterialReceiptDTO> {
  const access = await authorizeProjectAccess(actorId, projectId, WRITE_ROLES, { mode: 'write' });
  const parsed = materialReceiptCreateSchema.parse(input);

  const created = await withTransaction(async (tx) => {
    const duplicate = await tx.materialReceipt.findFirst({
      where: { projectId, formNumber: parsed.formNumber },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictError(
        `Nomor formulir ${parsed.formNumber} sudah dipakai TTM lain pada proyek ini.`,
      );
    }

    const order = await tx.purchaseOrder.findFirst({
      where: { id: parsed.purchaseOrderId, projectId },
      include: { lines: { orderBy: { sortOrder: 'asc' } } },
    });

    if (!order) {
      throw new NotFoundError('PO tidak ditemukan pada proyek ini.');
    }

    if (order.status !== 'DISETUJUI') {
      throw new ConflictError('TTM hanya dapat dibuat untuk PO yang sudah disetujui Direksi.');
    }

    const lineById = new Map(order.lines.map((line) => [line.id, line]));

    for (const item of parsed.items) {
      const line = lineById.get(item.purchaseOrderLineId);

      if (!line) {
        throw new ValidationError('Ada baris PO yang tidak berasal dari PO yang dipilih.');
      }

      if (!line.materialMasterId) {
        throw new ValidationError(
          `Baris PO "${line.materialName}" belum tertaut ke Master Material sehingga tidak dapat masuk gudang.`,
        );
      }
    }

    // Kunci baris PO satu per satu (urut id) agar penerimaan bersamaan tidak melebihi qty PO.
    const lineIds = [...parsed.items.map((item) => item.purchaseOrderLineId)].sort();

    for (const lineId of lineIds) {
      await lockRow(tx, 'po_detail', lineId);
    }

    const grouped = await tx.materialReceiptItem.groupBy({
      by: ['purchaseOrderLineId'],
      where: { purchaseOrderLineId: { in: lineIds } },
      _sum: { qtyReceived: true },
    });
    const receivedByLine = new Map(
      grouped.map((row) => [
        row.purchaseOrderLineId,
        new Decimal(row._sum.qtyReceived?.toString() ?? '0'),
      ]),
    );

    const resolved = parsed.items.map((item) => {
      const line = lineById.get(item.purchaseOrderLineId)!;
      const received = receivedByLine.get(line.id) ?? new Decimal(0);

      try {
        assertReceiptQtyWithinOrder(line.qty.toString(), received.toString(), item.qtyReceived, line.materialName);
      } catch (error) {
        if (error instanceof RangeError) {
          throw new ValidationError(error.message);
        }

        throw error;
      }

      return {
        purchaseOrderLineId: line.id,
        materialMasterId: line.materialMasterId!,
        materialName: line.materialName,
        specification: line.specification,
        uom: line.uom,
        qtyReceived: new Decimal(item.qtyReceived).toFixed(4),
        sortOrder: 0,
      };
    });

    resolved.forEach((item, index) => {
      item.sortOrder = index;
    });

    const now = new Date();
    const receiptNumber = await nextDocumentNumber(
      tx,
      `TTM:${projectId}`,
      'TTM',
      access.project.code,
      now,
    );

    const header = await tx.materialReceipt.create({
      data: {
        receiptNumber,
        formNumber: parsed.formNumber,
        projectId,
        purchaseOrderId: order.id,
        receivedDate: toDatabaseDate(parsed.receivedDate)!,
        notes: parsed.notes?.trim() || null,
        receivedById: actorId,
        items: { create: resolved },
      },
      include: RECEIPT_INCLUDE,
    });

    const movementData: Prisma.ProjectStockMovementCreateManyInput[] = [];
    for (const item of header.items) {
      // eslint-disable-next-line prisma-n1/no-n1-loop -- sequential upsert: needs stock row result and per-key atomic increment
      const stock = await tx.projectStock.upsert({
        where: {
          projectId_materialMasterId_uom: {
            projectId,
            materialMasterId: item.materialMasterId!,
            uom: item.uom,
          },
        },
        create: {
          projectId,
          materialMasterId: item.materialMasterId!,
          materialName: item.materialName,
          uom: item.uom,
          qtyOnHand: item.qtyReceived,
          qtyIn: item.qtyReceived,
        },
        update: {
          materialName: item.materialName,
          qtyOnHand: { increment: item.qtyReceived },
          qtyIn: { increment: item.qtyReceived },
        },
      });

      movementData.push({
        projectId,
        materialMasterId: stock.materialMasterId,
        materialName: stock.materialName,
        uom: stock.uom,
        qty: item.qtyReceived,
        source: 'TTM',
        sourceId: header.id,
        sourceNumber: header.formNumber ?? header.receiptNumber,
        movementDate: header.receivedDate,
      });
    }
    if (movementData.length > 0) {
      await tx.projectStockMovement.createMany({ data: movementData });
    }

    await logActivity(
      {
        userId: actorId,
        action: 'CREATE',
        entityName: 'MaterialReceipt',
        entityId: header.id,
        newValue: receiptAudit(header),
      },
      tx,
    );

    return header;
  });

  return toReceiptDto(created);
}

export async function deleteMaterialReceipt(
  actorId: string,
  projectId: string,
  receiptId: string,
): Promise<void> {
  await authorizeProjectAccess(actorId, projectId, WRITE_ROLES, { mode: 'write' });

  await withTransaction(async (tx) => {
    await lockRow(tx, 'material_receipts', receiptId);

    const header = await tx.materialReceipt.findFirst({
      where: { id: receiptId, projectId },
      include: RECEIPT_INCLUDE,
    });

    if (!header) {
      throw new NotFoundError('TTM tidak ditemukan pada proyek ini.');
    }

    const stockKeys = Array.from(
      new Map(
        header.items
          .filter((item) => item.materialMasterId)
          .map((item) => [
            `${item.materialMasterId}\0${item.uom}`,
            { materialMasterId: item.materialMasterId as string, uom: item.uom },
          ]),
      ).values(),
    );
    const stocks = stockKeys.length
      ? await tx.projectStock.findMany({
          where: { projectId, OR: stockKeys },
        })
      : [];
    const stockMap = new Map(
      stocks.map((stock) => [`${stock.materialMasterId}\0${stock.uom}`, stock]),
    );

    const stockUpdates: { id: string; qtyReceived: Decimal }[] = [];
    for (const item of header.items) {
      if (!item.materialMasterId) {
        throw new ConflictError(
          `TTM tidak dapat dihapus: material "${item.materialName}" belum tertaut Master Material.`,
        );
      }

      const stock = stockMap.get(`${item.materialMasterId}\0${item.uom}`);
      if (!stock) {
        throw new ConflictError('Saldo gudang untuk material TTM ini tidak ditemukan.');
      }

      await lockRow(tx, 'project_stocks', stock.id);

      const remaining = stock.qtyOnHand.minus(item.qtyReceived);
      if (remaining.lt(0)) {
        throw new ConflictError(
          `TTM tidak dapat dihapus: material "${item.materialName}" sudah keluar lewat FPMP. Batalkan FPMP terkait lebih dulu.`,
        );
      }

      stockUpdates.push({ id: stock.id, qtyReceived: item.qtyReceived });
    }

    if (stockUpdates.length > 0) {
      await Promise.all(
        stockUpdates.map((u) =>
          tx.projectStock.update({
            where: { id: u.id },
            data: {
              qtyOnHand: { decrement: u.qtyReceived },
              qtyIn: { decrement: u.qtyReceived },
            },
          }),
        ),
      );
    }

    await tx.projectStockMovement.deleteMany({
      where: { source: 'TTM', sourceId: header.id },
    });

    await tx.materialReceipt.delete({ where: { id: header.id } });

    await logActivity(
      {
        userId: actorId,
        action: 'DELETE',
        entityName: 'MaterialReceipt',
        entityId: header.id,
        oldValue: receiptAudit(header),
      },
      tx,
    );
  });
}

// ---------------------------------------------------------------------------
// Gudang Proyek
// ---------------------------------------------------------------------------

export async function getProjectWarehouse(
  actorId: string,
  projectId: string,
  query: Partial<ProjectStockQuery> = {},
): Promise<ProjectWarehouseDTO> {
  const access = await authorizeProjectAccess(actorId, projectId, READ_ROLES, { mode: 'read' });
  const parsed = projectStockQuerySchema.parse(query);

  const where: Prisma.ProjectStockWhereInput = { projectId };

  if (parsed.q) {
    where.OR = [
      { materialName: { contains: parsed.q, mode: 'insensitive' } },
      { uom: { contains: parsed.q, mode: 'insensitive' } },
    ];
  }

  const [stocks, movements] = await Promise.all([
    db.projectStock.findMany({
      where,
      orderBy: [{ materialName: 'asc' }, { uom: 'asc' }],
    }),
    db.projectStockMovement.findMany({
      where: { projectId },
      orderBy: [{ movementDate: 'desc' }, { createdAt: 'desc' }],
      take: parsed.movementLimit ?? 50,
    }),
  ]);

  const totalsByUom = new Map<
    string,
    { onHand: Decimal; qtyIn: Decimal; qtyOut: Decimal }
  >();

  for (const stock of stocks) {
    const current = totalsByUom.get(stock.uom) ?? {
      onHand: new Decimal(0),
      qtyIn: new Decimal(0),
      qtyOut: new Decimal(0),
    };
    current.onHand = current.onHand.plus(stock.qtyOnHand.toString());
    current.qtyIn = current.qtyIn.plus(stock.qtyIn.toString());
    current.qtyOut = current.qtyOut.plus(stock.qtyOut.toString());
    totalsByUom.set(stock.uom, current);
  }

  return {
    project: { id: access.project.id, code: access.project.code, name: access.project.name },
    stocks: stocks.map(toStockDto),
    movements: movements.map(toMovementDto),
    totals: {
      materialCount: stocks.length,
      qtyByUom: [...totalsByUom.entries()]
        .map(([uom, value]) => ({
          uom,
          onHand: value.onHand.toString(),
          qtyIn: value.qtyIn.toString(),
          qtyOut: value.qtyOut.toString(),
        }))
        .sort((a, b) => a.uom.localeCompare(b.uom)),
    },
  };
}

// ---------------------------------------------------------------------------
// FPMP
// ---------------------------------------------------------------------------

export async function listMaterialIssues(
  actorId: string,
  projectId: string,
  query: Partial<MaterialIssueListQuery> = {},
): Promise<MaterialIssueListDTO> {
  await authorizeProjectAccess(actorId, projectId, READ_ROLES, { mode: 'read' });
  const parsed = materialIssueListQuerySchema.parse(query);

  const where: Prisma.MaterialIssueWhereInput = { projectId };

  if (parsed.q) {
    where.OR = [
      { issueNumber: { contains: parsed.q, mode: 'insensitive' } },
      { formNumber: { contains: parsed.q, mode: 'insensitive' } },
      { notes: { contains: parsed.q, mode: 'insensitive' } },
      { items: { some: { materialName: { contains: parsed.q, mode: 'insensitive' } } } },
    ];
  }

  const total = await db.materialIssue.count({ where });
  const pageInfo = resolvePage(parsed.page, parsed.pageSize, total);
  const rows = await db.materialIssue.findMany({
    where,
    include: ISSUE_INCLUDE,
    orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
    skip: pageInfo.skip,
    take: pageInfo.pageSize,
  });

  return {
    issues: rows.map(toIssueSummaryDto),
    total,
    page: pageInfo.page,
    pageSize: pageInfo.pageSize,
    totalPages: pageInfo.totalPages,
  };
}

export async function getMaterialIssue(
  actorId: string,
  projectId: string,
  issueId: string,
): Promise<MaterialIssueDTO> {
  await authorizeProjectAccess(actorId, projectId, READ_ROLES, { mode: 'read' });

  const row = await db.materialIssue.findFirst({
    where: { id: issueId, projectId },
    include: ISSUE_INCLUDE,
  });

  if (!row) {
    throw new NotFoundError('FPMP tidak ditemukan pada proyek ini.');
  }

  return toIssueDto(row);
}

export async function createMaterialIssue(
  actorId: string,
  projectId: string,
  input: MaterialIssueCreateInput,
): Promise<MaterialIssueDTO> {
  const access = await authorizeProjectAccess(actorId, projectId, WRITE_ROLES, { mode: 'write' });
  const parsed = materialIssueCreateSchema.parse(input);

  const created = await withTransaction(async (tx) => {
    const duplicate = await tx.materialIssue.findFirst({
      where: { projectId, formNumber: parsed.formNumber },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictError(
        `Nomor formulir ${parsed.formNumber} sudah dipakai FPMP lain pada proyek ini.`,
      );
    }

    const stockIds = [...parsed.items.map((item) => item.projectStockId)].sort();

    for (const stockId of stockIds) {
      await lockRow(tx, 'project_stocks', stockId);
    }

    const stocks = await tx.projectStock.findMany({
      where: { id: { in: stockIds }, projectId },
    });
    const stockById = new Map(stocks.map((stock) => [stock.id, stock]));

    const resolved = parsed.items.map((item, index) => {
      const stock = stockById.get(item.projectStockId);

      if (!stock) {
        throw new ValidationError('Ada baris stok gudang yang tidak ditemukan pada proyek ini.');
      }

      try {
        nextStockQty(stock.qtyOnHand.toString(), new Decimal(item.qtyIssued).negated().toString());
      } catch (error) {
        if (error instanceof RangeError) {
          throw new ConflictError(`Stok "${stock.materialName}" tidak mencukupi. ${error.message}`);
        }

        throw error;
      }

      return {
        projectStockId: stock.id,
        materialMasterId: stock.materialMasterId,
        materialName: stock.materialName,
        uom: stock.uom,
        qtyIssued: new Decimal(item.qtyIssued),
        sortOrder: index,
      };
    });

    const now = new Date();
    const issueNumber = await nextDocumentNumber(
      tx,
      `FPMP:${projectId}`,
      'FPMP',
      access.project.code,
      now,
    );

    const header = await tx.materialIssue.create({
      data: {
        issueNumber,
        formNumber: parsed.formNumber,
        projectId,
        issueDate: toDatabaseDate(parsed.issueDate)!,
        notes: parsed.notes?.trim() || null,
        issuedById: actorId,
        items: { create: resolved },
      },
      include: ISSUE_INCLUDE,
    });

    const issueMovements: Prisma.ProjectStockMovementCreateManyInput[] = [];
    const stockDecrements = header.items.map((item) => {
      const stock = stockById.get(item.projectStockId)!;
      issueMovements.push({
        projectId,
        materialMasterId: stock.materialMasterId,
        materialName: stock.materialName,
        uom: stock.uom,
        qty: item.qtyIssued.negated(),
        source: 'FPMP',
        sourceId: header.id,
        sourceNumber: header.formNumber ?? header.issueNumber,
        movementDate: header.issueDate,
      });
      return tx.projectStock.update({
        where: { id: stock.id },
        data: {
          qtyOnHand: { decrement: item.qtyIssued },
          qtyOut: { increment: item.qtyIssued },
        },
      });
    });

    if (stockDecrements.length > 0) await Promise.all(stockDecrements);
    if (issueMovements.length > 0) {
      await tx.projectStockMovement.createMany({ data: issueMovements });
    }

    await logActivity(
      {
        userId: actorId,
        action: 'CREATE',
        entityName: 'MaterialIssue',
        entityId: header.id,
        newValue: issueAudit(header),
      },
      tx,
    );

    return header;
  });

  return toIssueDto(created);
}

export async function deleteMaterialIssue(
  actorId: string,
  projectId: string,
  issueId: string,
): Promise<void> {
  await authorizeProjectAccess(actorId, projectId, WRITE_ROLES, { mode: 'write' });

  await withTransaction(async (tx) => {
    await lockRow(tx, 'material_issues', issueId);

    const header = await tx.materialIssue.findFirst({
      where: { id: issueId, projectId },
      include: ISSUE_INCLUDE,
    });

    if (!header) {
      throw new NotFoundError('FPMP tidak ditemukan pada proyek ini.');
    }

    const stockRestores: { id: string; qtyIssued: Decimal }[] = [];
    for (const item of header.items) {
      await lockRow(tx, 'project_stocks', item.projectStockId);
      stockRestores.push({ id: item.projectStockId, qtyIssued: item.qtyIssued });
    }
    if (stockRestores.length > 0) {
      await Promise.all(
        stockRestores.map((u) =>
          tx.projectStock.update({
            where: { id: u.id },
            data: { qtyOnHand: { increment: u.qtyIssued }, qtyOut: { decrement: u.qtyIssued } },
          }),
        ),
      );
    }

    await tx.projectStockMovement.deleteMany({
      where: { source: 'FPMP', sourceId: header.id },
    });

    await tx.materialIssue.delete({ where: { id: header.id } });

    await logActivity(
      {
        userId: actorId,
        action: 'DELETE',
        entityName: 'MaterialIssue',
        entityId: header.id,
        oldValue: issueAudit(header),
      },
      tx,
    );
  });
}
