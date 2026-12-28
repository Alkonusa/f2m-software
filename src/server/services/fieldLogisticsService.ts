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
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { authorizeProjectAccess, logActivity } from '../rbac';
import { decimalToString } from '../serializers';
import { formatDatabaseDate, toDatabaseDate } from '../validation/dates';
import {
  LOGISTICS_PAGE_SIZE,
  logisticsDocumentActionSchema,
  fpmpSourceQuerySchema,
  materialIssueCreateSchema,
  materialIssueListQuerySchema,
  materialReceiptCreateSchema,
  materialReceiptListQuerySchema,
  projectStockQuerySchema,
  type LogisticsDocumentActionInput,
  type FpmpSourceQuery,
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

/** Pemilik dokumen logistik: membuat, mengajukan, dan memposting TTM/FPMP. */
const WRITE_ROLES: readonly SystemRole[] = ['ADMIN', 'PIC_PROYEK', 'PM_PROYEK'];
const POST_ROLES: readonly SystemRole[] = WRITE_ROLES;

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
  status: string;
  submittedAt: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  rejectedReason: string | null;
  postedAt: string | null;
  hasActiveNotaBeli: boolean;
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
  status: string;
  submittedAt: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  rejectedReason: string | null;
  postedAt: string | null;
  revisionStatus: string | null;
  revisionReviewNote: string | null;
}

export interface MaterialIssueDTO extends MaterialIssueSummaryDTO {
  items: MaterialIssueItemDTO[];
  revisionReason: string | null;
  revisionRequestedByName: string | null;
  revisionRequestedAt: string | null;
  revisionReviewedByName: string | null;
  revisionReviewedAt: string | null;
}

export interface MaterialIssueListDTO {
  issues: MaterialIssueSummaryDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface FpmpSourceItemDTO {
  projectStockId: string;
  materialMasterId: string;
  materialName: string;
  uom: string;
  qtyOnHand: string;
  ttmNumbers: string[];
  ttmSoftware: string[];
  ttmManual: string[];
}
export interface FpmpSourceListDTO {
  items: FpmpSourceItemDTO[];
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
  approvedBy: { select: { name: true } },
  purchaseInvoice: { select: { id: true, invoiceNumber: true, status: true } },
  items: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.MaterialReceiptInclude;

type ReceiptRow = Prisma.MaterialReceiptGetPayload<{ include: typeof RECEIPT_INCLUDE }>;

const ISSUE_INCLUDE = {
  issuedBy: { select: { id: true, name: true, role: true } },
  approvedBy: { select: { name: true } },
  revisionRequestedBy: { select: { name: true } },
  revisionReviewedBy: { select: { name: true } },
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
    status: row.status,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    approvedByName: row.approvedBy?.name ?? null,
    rejectedReason: row.rejectedReason,
    postedAt: row.postedAt?.toISOString() ?? null,
    hasActiveNotaBeli: row.purchaseInvoice?.status === 'AKTIF',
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
    status: row.status,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    approvedByName: row.approvedBy?.name ?? null,
    rejectedReason: row.rejectedReason,
    postedAt: row.postedAt?.toISOString() ?? null,
    revisionStatus: row.revisionStatus,
    revisionReviewNote: row.revisionReviewNote,
  };
}

function toIssueDto(row: IssueRow): MaterialIssueDTO {
  return {
    ...toIssueSummaryDto(row),
    items: row.items.map(toIssueItemDto),
    revisionReason: row.revisionReason,
    revisionRequestedByName: row.revisionRequestedBy?.name ?? null,
    revisionRequestedAt: row.revisionRequestedAt?.toISOString() ?? null,
    revisionReviewedByName: row.revisionReviewedBy?.name ?? null,
    revisionReviewedAt: row.revisionReviewedAt?.toISOString() ?? null,
  };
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
    status: row.status,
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
    status: row.status,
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

type ReceiptLineRow = {
  id: string;
  materialMasterId: string | null;
  materialName: string;
  specification: string | null;
  uom: string;
  qty: Prisma.Decimal;
};

function resolveReceiptItems(
  lines: readonly ReceiptLineRow[],
  items: MaterialReceiptCreateInput['items'],
) {
  const lineById = new Map(lines.map((line) => [line.id, line]));
  return items.map((item, index) => {
    const line = lineById.get(item.purchaseOrderLineId);
    if (!line) {
      throw new ValidationError('Ada baris PO yang tidak berasal dari PO yang dipilih.');
    }
    if (!line.materialMasterId) {
      throw new ValidationError(
        `Baris PO "${line.materialName}" belum tertaut ke Master Material sehingga tidak dapat masuk gudang.`,
      );
    }
    return {
      purchaseOrderLineId: line.id,
      materialMasterId: line.materialMasterId,
      materialName: line.materialName,
      specification: line.specification,
      uom: line.uom,
      qtyReceived: new Decimal(item.qtyReceived).toFixed(4),
      sortOrder: index,
    };
  });
}

async function resolveIssueItems(
  tx: Prisma.TransactionClient,
  projectId: string,
  items: MaterialIssueCreateInput['items'],
) {
  const stockIds = [...new Set(items.map((item) => item.projectStockId))];
  const stocks = await tx.projectStock.findMany({ where: { id: { in: stockIds }, projectId } });
  const stockById = new Map(stocks.map((stock) => [stock.id, stock]));
  return items.map((item, index) => {
    const stock = stockById.get(item.projectStockId);
    if (!stock) {
      throw new ValidationError('Ada baris stok gudang yang tidak ditemukan pada proyek ini.');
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
}

/** Validasi qty terhadap total TTM yang sudah DIPOSTING (draft tidak mereservasi qty PO). */
async function assertReceiptQtyForPosting(
  tx: Prisma.TransactionClient,
  receiptId: string,
  items: ReadonlyArray<{ purchaseOrderLineId: string; materialName: string; qtyReceived: Prisma.Decimal }>,
): Promise<void> {
  const lineIds = [...new Set(items.map((item) => item.purchaseOrderLineId))].sort();
  for (const lineId of lineIds) {
    await lockRow(tx, 'po_detail', lineId);
  }
  const lines = await tx.purchaseOrderLine.findMany({ where: { id: { in: lineIds } } });
  const grouped = await tx.materialReceiptItem.groupBy({
    by: ['purchaseOrderLineId'],
    where: {
      purchaseOrderLineId: { in: lineIds },
      materialReceipt: { status: 'DIPOSTING', id: { not: receiptId } },
    },
    _sum: { qtyReceived: true },
  });
  const receivedByLine = new Map(
    grouped.map((row) => [
      row.purchaseOrderLineId,
      new Decimal(row._sum.qtyReceived?.toString() ?? '0'),
    ]),
  );
  const lineById = new Map(lines.map((line) => [line.id, line]));
  for (const item of items) {
    const line = lineById.get(item.purchaseOrderLineId);
    if (!line) throw new ValidationError('Baris PO penerimaan tidak ditemukan.');
    try {
      assertReceiptQtyWithinOrder(
        line.qty.toString(),
        (receivedByLine.get(line.id) ?? new Decimal(0)).toString(),
        item.qtyReceived.toString(),
        item.materialName,
      );
    } catch (error) {
      if (error instanceof RangeError) throw new ValidationError(error.message);
      throw error;
    }
  }
}

function aggregateByStockKey<T extends { materialMasterId: string | null; uom: string }>(
  items: readonly T[],
  qtyOf: (item: T) => Decimal,
): Map<string, Decimal> {
  const totals = new Map<string, Decimal>();
  for (const item of items) {
    if (!item.materialMasterId) continue;
    const key = `${item.materialMasterId}\0${item.uom}`;
    totals.set(key, (totals.get(key) ?? new Decimal(0)).plus(qtyOf(item)));
  }
  return totals;
}

async function assertLogisticsActionAccess(
  actorId: string,
  projectId: string,
  action: LogisticsDocumentActionInput['action'],
) {
  if (action === 'approve' || action === 'reject') {
    return authorizeProjectAccess(actorId, projectId, ['DIREKSI'], {
      mode: 'read',
      allowDireksiWrite: true,
    });
  }
  if (action === 'resetDraft' || action === 'approveRevision' || action === 'rejectRevision') {
    const access = await authorizeProjectAccess(actorId, projectId, ['ADMIN'], { mode: 'write' });
    if (access.user.role !== 'ADMIN') {
      throw new ForbiddenError(
        action === 'resetDraft'
          ? 'Hanya ADMIN yang dapat mengembalikan dokumen ke draft.'
          : 'Hanya ADMIN yang dapat menyetujui atau menolak revisi FPMP.',
      );
    }
    return access;
  }
  const access = await authorizeProjectAccess(actorId, projectId, WRITE_ROLES, { mode: 'write' });
  if (
    action === 'requestRevision' &&
    access.effectiveRole !== 'PIC_PROYEK' &&
    access.effectiveRole !== 'PM_PROYEK'
  ) {
    throw new ForbiddenError(
      'Hanya PIC/PM Proyek yang dapat mengajukan revisi FPMP terposting kepada ADMIN.',
    );
  }
  if (action === 'post' && !POST_ROLES.includes(access.effectiveRole)) {
    throw new ForbiddenError('Posting hanya dapat dilakukan oleh PIC/PM Proyek pemilik dokumen.');
  }
  return access;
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
    where: {
      purchaseOrderLineId: { in: lineIds },
      materialReceipt: { status: 'DIPOSTING' },
    },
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

    // Draft tidak menyentuh stok dan tidak mereservasi qty PO; validasi qty dilakukan saat posting.
    const resolved = resolveReceiptItems(order.lines, parsed.items);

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

export async function updateMaterialReceipt(
  actorId: string,
  projectId: string,
  receiptId: string,
  input: MaterialReceiptCreateInput,
): Promise<MaterialReceiptDTO> {
  await authorizeProjectAccess(actorId, projectId, WRITE_ROLES, { mode: 'write' });
  const parsed = materialReceiptCreateSchema.parse(input);

  const updated = await withTransaction(async (tx) => {
    await lockRow(tx, 'material_receipts', receiptId);
    const existing = await tx.materialReceipt.findFirst({
      where: { id: receiptId, projectId },
      include: { items: true },
    });
    if (!existing) throw new NotFoundError('TTM tidak ditemukan pada proyek ini.');
    if (existing.status !== 'DRAFT' && existing.status !== 'DITOLAK') {
      throw new ConflictError('Hanya TTM berstatus DRAFT atau DITOLAK yang dapat diubah.');
    }
    if (parsed.purchaseOrderId !== existing.purchaseOrderId) {
      throw new ConflictError('PO pada TTM tidak boleh dipindahkan saat revisi.');
    }
    const duplicate = await tx.materialReceipt.findFirst({
      where: { projectId, formNumber: parsed.formNumber, NOT: { id: receiptId } },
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
    if (!order) throw new NotFoundError('PO tidak ditemukan pada proyek ini.');
    const resolved = resolveReceiptItems(order.lines, parsed.items);

    const after = await tx.materialReceipt.update({
      where: { id: receiptId },
      data: {
        status: 'DRAFT',
        formNumber: parsed.formNumber,
        receivedDate: toDatabaseDate(parsed.receivedDate)!,
        notes: parsed.notes?.trim() || null,
        submittedAt: null,
        approvedAt: null,
        approvedById: null,
        rejectedReason: null,
        items: { deleteMany: {}, create: resolved },
      },
      include: RECEIPT_INCLUDE,
    });
    await logActivity(
      {
        userId: actorId,
        action: 'UPDATE',
        entityName: 'MaterialReceipt',
        entityId: receiptId,
        oldValue: { status: existing.status },
        newValue: receiptAudit(after),
      },
      tx,
    );
    return after;
  });

  return toReceiptDto(updated);
}

export async function actOnMaterialReceipt(
  actorId: string,
  projectId: string,
  receiptId: string,
  input: unknown,
): Promise<MaterialReceiptDTO> {
  const parsed: LogisticsDocumentActionInput = logisticsDocumentActionSchema.parse(input);
  if (
    parsed.action === 'requestRevision' ||
    parsed.action === 'approveRevision' ||
    parsed.action === 'rejectRevision'
  ) {
    throw new ValidationError('Aksi revisi hanya berlaku untuk FPMP.');
  }
  await assertLogisticsActionAccess(actorId, projectId, parsed.action);

  const updated = await withTransaction(async (tx) => {
    await lockRow(tx, 'material_receipts', receiptId);
    const header = await tx.materialReceipt.findFirst({
      where: { id: receiptId, projectId },
      include: RECEIPT_INCLUDE,
    });
    if (!header) throw new NotFoundError('TTM tidak ditemukan pada proyek ini.');
    const now = new Date();
    const reason = parsed.reason?.trim() || null;

    if (parsed.action === 'submit') {
      if (header.status !== 'DRAFT' && header.status !== 'DITOLAK') {
        throw new ConflictError('Hanya TTM DRAFT/DITOLAK yang dapat diajukan.');
      }
      if (header.items.length === 0) throw new ValidationError('TTM minimal memiliki satu item.');
      const after = await tx.materialReceipt.update({
        where: { id: receiptId },
        data: { status: 'DIAJUKAN', submittedAt: now, rejectedReason: null },
        include: RECEIPT_INCLUDE,
      });
      await logActivity(
        { userId: actorId, action: 'UPDATE', entityName: 'MaterialReceipt', entityId: receiptId, oldValue: { status: header.status }, newValue: { status: after.status, reason } },
        tx,
      );
      return after;
    }

    if (parsed.action === 'approve' || parsed.action === 'reject') {
      if (header.status !== 'DIAJUKAN') {
        throw new ConflictError(`Hanya TTM DIAJUKAN yang dapat ${parsed.action === 'approve' ? 'disetujui' : 'ditolak'}.`);
      }
      const after = await tx.materialReceipt.update({
        where: { id: receiptId },
        data:
          parsed.action === 'approve'
            ? { status: 'DISETUJUI', approvedAt: now, approvedById: actorId, rejectedReason: null }
            : { status: 'DITOLAK', approvedAt: null, approvedById: null, rejectedReason: reason },
        include: RECEIPT_INCLUDE,
      });
      await logActivity(
        { userId: actorId, action: 'UPDATE', entityName: 'MaterialReceipt', entityId: receiptId, oldValue: { status: header.status }, newValue: { status: after.status, reason } },
        tx,
      );
      return after;
    }

    if (parsed.action === 'post') {
      if (header.status !== 'DRAFT' && header.status !== 'DIAJUKAN' && header.status !== 'DISETUJUI') {
        throw new ConflictError('Hanya TTM DRAFT yang dapat diposting.');
      }
      if (header.items.length === 0) throw new ValidationError('TTM minimal memiliki satu item.');
      const order = await tx.purchaseOrder.findFirst({
        where: { id: header.purchaseOrderId, projectId },
        include: { lines: true },
      });
      if (!order || order.status !== 'DISETUJUI') {
        throw new ConflictError('PO sumber TTM tidak lagi berstatus DISETUJUI.');
      }
      await assertReceiptQtyForPosting(tx, receiptId, header.items);
      const version = header.postingVersion + 1;
      const movements: Prisma.ProjectStockMovementCreateManyInput[] = [];
      for (const item of header.items) {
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
        movements.push({
          projectId,
          materialMasterId: stock.materialMasterId,
          materialName: stock.materialName,
          uom: stock.uom,
          qty: item.qtyReceived,
          source: 'TTM',
          sourceId: header.id,
          sourceNumber: header.formNumber ?? header.receiptNumber,
          movementDate: header.receivedDate,
          postingVersion: version,
        });
      }
      if (movements.length > 0) await tx.projectStockMovement.createMany({ data: movements });
      const after = await tx.materialReceipt.update({
        where: { id: receiptId },
        data: { status: 'DIPOSTING', postedAt: now, postedById: actorId, postingVersion: version },
        include: RECEIPT_INCLUDE,
      });
      await logActivity(
        { userId: actorId, action: 'UPDATE', entityName: 'MaterialReceipt', entityId: receiptId, oldValue: { status: header.status }, newValue: { status: after.status, postingVersion: version } },
        tx,
      );
      return after;
    }

    // resetDraft (ADMIN)
    if (header.status !== 'DISETUJUI' && header.status !== 'DIPOSTING') {
      throw new ConflictError('Hanya TTM DISETUJUI/DIPOSTING yang dapat dikembalikan ke draft oleh ADMIN.');
    }
    if (header.purchaseInvoice?.status === 'AKTIF') {
      throw new ConflictError(
        `TTM sudah memiliki Nota Beli ${header.purchaseInvoice.invoiceNumber}. TTM tidak dapat direvisi; koreksi harus dilakukan melalui revisi Nota Beli.`,
      );
    }
    if (header.status === 'DIPOSTING') {
      const totals = aggregateByStockKey(header.items, (item) => new Decimal(item.qtyReceived.toString()));
      const reversals: Prisma.ProjectStockMovementCreateManyInput[] = [];
      for (const [key, qty] of totals) {
        const [materialMasterId, uom] = key.split('\0');
        const stock = await tx.projectStock.findUnique({
          where: { projectId_materialMasterId_uom: { projectId, materialMasterId, uom } },
        });
        if (!stock) throw new ConflictError('Saldo gudang untuk material TTM ini tidak ditemukan.');
        await lockRow(tx, 'project_stocks', stock.id);
        if (stock.qtyOnHand.minus(qty).lt(0)) {
          throw new ConflictError(
            `Stok "${stock.materialName}" tidak mencukupi untuk membalik TTM ini (stok sudah terpakai FPMP). Batalkan/kembalikan FPMP terkait lebih dulu.`,
          );
        }
        await tx.projectStock.update({
          where: { id: stock.id },
          data: { qtyOnHand: { decrement: qty }, qtyIn: { decrement: qty } },
        });
        const originals = await tx.projectStockMovement.findMany({
          where: { source: 'TTM', sourceId: header.id, materialMasterId, uom, postingVersion: header.postingVersion },
          take: 1,
        });
        reversals.push({
          projectId,
          materialMasterId,
          materialName: stock.materialName,
          uom,
          qty: qty.negated(),
          source: 'TTM',
          sourceId: header.id,
          sourceNumber: header.formNumber ?? header.receiptNumber,
          movementDate: header.receivedDate,
          postingVersion: header.postingVersion,
          reversalOfId: originals[0]?.id ?? null,
        });
      }
      if (reversals.length > 0) await tx.projectStockMovement.createMany({ data: reversals });
    }
    const after = await tx.materialReceipt.update({
      where: { id: receiptId },
      data: {
        status: 'DRAFT',
        submittedAt: null,
        approvedAt: null,
        approvedById: null,
        rejectedReason: null,
        postedAt: null,
        postedById: null,
      },
      include: RECEIPT_INCLUDE,
    });
    await logActivity(
      { userId: actorId, action: 'UPDATE', entityName: 'MaterialReceipt', entityId: receiptId, oldValue: { status: header.status }, newValue: { status: after.status, reason } },
      tx,
    );
    return after;
  });

  return toReceiptDto(updated);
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

    if (header.status !== 'DRAFT' && header.status !== 'DITOLAK') {
      throw new ConflictError('Hanya TTM DRAFT/DITOLAK yang dapat dihapus. TTM yang sudah diajukan/disetujui/diposting hanya dapat dikembalikan ke draft oleh ADMIN.');
    }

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

export async function listFpmpSourceItems(
  actorId: string,
  projectId: string,
  query: Partial<FpmpSourceQuery> = {},
): Promise<FpmpSourceListDTO> {
  await authorizeProjectAccess(actorId, projectId, READ_ROLES, { mode: 'read' });
  const parsed = fpmpSourceQuerySchema.parse(query);
  const mode = parsed.mode ?? 'all';
  const where: Prisma.ProjectStockWhereInput = { projectId, qtyOnHand: { gt: 0 } };

  const ttmFilter = async () => {
    const receiptWhere: Prisma.MaterialReceiptWhereInput = { projectId, status: 'DIPOSTING' };
    if (mode === 'ttm_software') receiptWhere.formNumber = null;
    if (mode === 'ttm_manual') receiptWhere.formNumber = { not: null };
    if (parsed.q && mode !== 'material')
      receiptWhere.OR = [
        { receiptNumber: { contains: parsed.q, mode: 'insensitive' } },
        { formNumber: { contains: parsed.q, mode: 'insensitive' } },
      ];
    const receipts = await db.materialReceipt.findMany({ where: receiptWhere, select: { id: true } });
    if (!receipts.length) return false;
    const movements = await db.projectStockMovement.findMany({
      where: { projectId, source: 'TTM', sourceId: { in: receipts.map((r) => r.id) } },
      select: { materialMasterId: true, uom: true },
      distinct: ['materialMasterId', 'uom'],
    });
    if (!movements.length) return false;
    where.AND = [
      {
        OR: movements.map((m) => ({ materialMasterId: m.materialMasterId, uom: m.uom })),
      },
    ];
    return true;
  };

  if (mode === 'ttm_software' || mode === 'ttm_manual') {
    if (!(await ttmFilter())) return { items: [], total: 0, page: 1, pageSize: parsed.pageSize ?? LOGISTICS_PAGE_SIZE, totalPages: 1 };
  } else if (parsed.q) {
    // 'all'/'material': cari nama material/uom; bila tak ada hasil, coba nomor TTM
    const matWhere: Prisma.ProjectStockWhereInput = {
      ...where,
      OR: [
        { materialName: { contains: parsed.q, mode: 'insensitive' } },
        { uom: { contains: parsed.q, mode: 'insensitive' } },
      ],
    };
    if ((await db.projectStock.count({ where: matWhere })) === 0 && mode === 'all') {
      if (!(await ttmFilter())) return { items: [], total: 0, page: 1, pageSize: parsed.pageSize ?? LOGISTICS_PAGE_SIZE, totalPages: 1 };
    } else where.OR = matWhere.OR;
  }

  const total = await db.projectStock.count({ where });
  const pageInfo = resolvePage(parsed.page, parsed.pageSize, total);
  const rows = await db.projectStock.findMany({
    where,
    orderBy: [{ materialName: 'asc' }, { uom: 'asc' }],
    skip: pageInfo.skip,
    take: pageInfo.pageSize,
  });
  if (!rows.length) return { items: [], total, page: pageInfo.page, pageSize: pageInfo.pageSize, totalPages: pageInfo.totalPages };

  const movements = await db.projectStockMovement.findMany({
    where: { projectId, source: 'TTM', materialMasterId: { in: rows.map((r) => r.materialMasterId) } },
    select: { id: true, materialMasterId: true, uom: true, sourceId: true, sourceNumber: true, reversalOfId: true },
  });
  const reversed = new Set(movements.map((m) => m.reversalOfId).filter(Boolean) as string[]);
  const active = movements.filter((m) => !m.reversalOfId && !reversed.has(m.id));
  const receiptIds = [...new Set(active.map((m) => m.sourceId))];
  const receipts = receiptIds.length
    ? await db.materialReceipt.findMany({ where: { id: { in: receiptIds } }, select: { id: true, formNumber: true, receiptNumber: true } })
    : [];
  const receiptById = new Map(receipts.map((r) => [r.id, r]));
  const byKey = new Map<string, FpmpSourceItemDTO>();
  for (const row of rows) {
    byKey.set(`${row.materialMasterId}\0${row.uom}`, {
      projectStockId: row.id, materialMasterId: row.materialMasterId, materialName: row.materialName,
      uom: row.uom, qtyOnHand: row.qtyOnHand.toString(), ttmNumbers: [], ttmSoftware: [], ttmManual: [],
    });
  }
  for (const m of active) {
    const dto = byKey.get(`${m.materialMasterId}\0${m.uom}`);
    const receipt = receiptById.get(m.sourceId);
    if (!dto || !receipt) continue;
    if (!dto.ttmNumbers.includes(m.sourceNumber)) dto.ttmNumbers.push(m.sourceNumber);
    const isManual = Boolean(receipt.formNumber);
    const arr = isManual ? dto.ttmManual : dto.ttmSoftware;
    if (!arr.includes(m.sourceNumber)) arr.push(m.sourceNumber);
  }
  return { items: rows.map((r) => byKey.get(`${r.materialMasterId}\0${r.uom}`)!), total, page: pageInfo.page, pageSize: pageInfo.pageSize, totalPages: pageInfo.totalPages };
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

    // Draft FPMP tidak mengurangi stok; validasi kecukupan stok dilakukan saat posting.
    const resolved = await resolveIssueItems(tx, projectId, parsed.items);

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

export async function updateMaterialIssue(
  actorId: string,
  projectId: string,
  issueId: string,
  input: MaterialIssueCreateInput,
): Promise<MaterialIssueDTO> {
  await authorizeProjectAccess(actorId, projectId, WRITE_ROLES, { mode: 'write' });
  const parsed = materialIssueCreateSchema.parse(input);

  const updated = await withTransaction(async (tx) => {
    await lockRow(tx, 'material_issues', issueId);
    const existing = await tx.materialIssue.findFirst({
      where: { id: issueId, projectId },
      include: { items: true },
    });
    if (!existing) throw new NotFoundError('FPMP tidak ditemukan pada proyek ini.');
    if (existing.status !== 'DRAFT' && existing.status !== 'DITOLAK') {
      throw new ConflictError('Hanya FPMP berstatus DRAFT atau DITOLAK yang dapat diubah.');
    }
    const duplicate = await tx.materialIssue.findFirst({
      where: { projectId, formNumber: parsed.formNumber, NOT: { id: issueId } },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError(
        `Nomor formulir ${parsed.formNumber} sudah dipakai FPMP lain pada proyek ini.`,
      );
    }
    const resolved = await resolveIssueItems(tx, projectId, parsed.items);
    const after = await tx.materialIssue.update({
      where: { id: issueId },
      data: {
        status: 'DRAFT',
        formNumber: parsed.formNumber,
        issueDate: toDatabaseDate(parsed.issueDate)!,
        notes: parsed.notes?.trim() || null,
        submittedAt: null,
        approvedAt: null,
        approvedById: null,
        rejectedReason: null,
        items: { deleteMany: {}, create: resolved },
      },
      include: ISSUE_INCLUDE,
    });
    await logActivity(
      {
        userId: actorId,
        action: 'UPDATE',
        entityName: 'MaterialIssue',
        entityId: issueId,
        oldValue: { status: existing.status },
        newValue: issueAudit(after),
      },
      tx,
    );
    return after;
  });

  return toIssueDto(updated);
}

/** Balik stok FPMP yang sedang terposting; idempoten per postingVersion (lewati qty yang sudah dibalik, mis. habis Unpost lalu direvisi/dihapus). */
async function reversePostedIssueStock(
  tx: Prisma.TransactionClient,
  projectId: string,
  header: IssueRow,
): Promise<void> {
  const stockIds = [...new Set(header.items.map((item) => item.projectStockId))].sort();
  for (const stockId of stockIds) await lockRow(tx, 'project_stocks', stockId);
  const totalsByStock = new Map<string, Decimal>();
  for (const item of header.items) {
    totalsByStock.set(
      item.projectStockId,
      (totalsByStock.get(item.projectStockId) ?? new Decimal(0)).plus(item.qtyIssued.toString()),
    );
  }
  const reversals: Prisma.ProjectStockMovementCreateManyInput[] = [];
  for (const [stockId, qty] of totalsByStock) {
    const stock = await tx.projectStock.findUnique({ where: { id: stockId } });
    if (!stock || stock.projectId !== projectId) {
      throw new ConflictError('Saldo gudang untuk FPMP ini tidak ditemukan.');
    }
    const already = await tx.projectStockMovement.findMany({
      where: {
        source: 'FPMP',
        sourceId: header.id,
        postingVersion: header.postingVersion,
        materialMasterId: stock.materialMasterId,
        uom: stock.uom,
        reversalOfId: { not: null },
      },
      select: { qty: true },
    });
    const reversedQty = already.reduce(
      (sum, row) => sum.plus(row.qty.toString()),
      new Decimal(0),
    );
    const remaining = qty.minus(reversedQty);
    if (remaining.lte(0)) continue;
    if (stock.qtyOut.minus(remaining).lt(0)) {
      throw new ConflictError(`Saldo keluar gudang "${stock.materialName}" tidak mencukupi untuk membalik FPMP ini.`);
    }
    await tx.projectStock.update({
      where: { id: stockId },
      data: { qtyOnHand: { increment: remaining }, qtyOut: { decrement: remaining } },
    });
    const originals = await tx.projectStockMovement.findMany({
      where: {
        source: 'FPMP',
        sourceId: header.id,
        postingVersion: header.postingVersion,
        materialMasterId: stock.materialMasterId,
        uom: stock.uom,
        reversalOfId: null,
      },
      take: 1,
    });
    reversals.push({
      projectId,
      materialMasterId: stock.materialMasterId,
      materialName: stock.materialName,
      uom: stock.uom,
      qty: remaining,
      source: 'FPMP',
      sourceId: header.id,
      sourceNumber: header.formNumber ?? header.issueNumber,
      movementDate: header.issueDate,
      postingVersion: header.postingVersion,
      reversalOfId: originals[0]?.id ?? null,
    });
  }
  if (reversals.length > 0) await tx.projectStockMovement.createMany({ data: reversals });
}

export async function actOnMaterialIssue(
  actorId: string,
  projectId: string,
  issueId: string,
  input: unknown,
): Promise<MaterialIssueDTO> {
  const parsed: LogisticsDocumentActionInput = logisticsDocumentActionSchema.parse(input);
  await assertLogisticsActionAccess(actorId, projectId, parsed.action);

  const updated = await withTransaction(async (tx) => {
    await lockRow(tx, 'material_issues', issueId);
    const header = await tx.materialIssue.findFirst({
      where: { id: issueId, projectId },
      include: ISSUE_INCLUDE,
    });
    if (!header) throw new NotFoundError('FPMP tidak ditemukan pada proyek ini.');
    const now = new Date();
    const reason = parsed.reason?.trim() || null;
    const logUpdate = async (newStatus: string, extra?: Record<string, unknown>) =>
      logActivity(
        {
          userId: actorId,
          action: 'UPDATE',
          entityName: 'MaterialIssue',
          entityId: issueId,
          oldValue: { status: header.status },
          newValue: { status: newStatus, reason, ...extra },
        },
        tx,
      );

    if (parsed.action === 'submit') {
      if (header.status !== 'DRAFT' && header.status !== 'DITOLAK') {
        throw new ConflictError('Hanya FPMP DRAFT/DITOLAK yang dapat diajukan.');
      }
      if (header.items.length === 0) throw new ValidationError('FPMP minimal memiliki satu item.');
      const after = await tx.materialIssue.update({
        where: { id: issueId },
        data: { status: 'DIAJUKAN', submittedAt: now, rejectedReason: null },
        include: ISSUE_INCLUDE,
      });
      await logUpdate(after.status);
      return after;
    }

    if (parsed.action === 'approve' || parsed.action === 'reject') {
      if (header.status !== 'DIAJUKAN') {
        throw new ConflictError(`Hanya FPMP DIAJUKAN yang dapat ${parsed.action === 'approve' ? 'disetujui' : 'ditolak'}.`);
      }
      const after = await tx.materialIssue.update({
        where: { id: issueId },
        data:
          parsed.action === 'approve'
            ? { status: 'DISETUJUI', approvedAt: now, approvedById: actorId, rejectedReason: null }
            : { status: 'DITOLAK', approvedAt: null, approvedById: null, rejectedReason: reason },
        include: ISSUE_INCLUDE,
      });
      await logUpdate(after.status);
      return after;
    }

    if (parsed.action === 'post') {
      if (header.status !== 'DRAFT' && header.status !== 'DIAJUKAN' && header.status !== 'DISETUJUI') {
        throw new ConflictError('Hanya FPMP DRAFT yang dapat diposting.');
      }
      if (header.items.length === 0) throw new ValidationError('FPMP minimal memiliki satu item.');
      const stockIds = [...new Set(header.items.map((item) => item.projectStockId))].sort();
      for (const stockId of stockIds) await lockRow(tx, 'project_stocks', stockId);
      const stocks = await tx.projectStock.findMany({ where: { id: { in: stockIds }, projectId } });
      const stockById = new Map(stocks.map((stock) => [stock.id, stock]));
      const totalsByStock = new Map<string, Decimal>();
      for (const item of header.items) {
        totalsByStock.set(
          item.projectStockId,
          (totalsByStock.get(item.projectStockId) ?? new Decimal(0)).plus(item.qtyIssued.toString()),
        );
      }
      for (const [stockId, qty] of totalsByStock) {
        const stock = stockById.get(stockId);
        if (!stock) throw new ValidationError('Baris stok gudang FPMP tidak ditemukan.');
        try {
          nextStockQty(stock.qtyOnHand.toString(), qty.negated().toString());
        } catch (error) {
          if (error instanceof RangeError) {
            throw new ConflictError(`Stok "${stock.materialName}" tidak mencukupi untuk posting FPMP ini.`);
          }
          throw error;
        }
      }
      const version = header.postingVersion + 1;
      const movements: Prisma.ProjectStockMovementCreateManyInput[] = [];
      for (const item of header.items) {
        const stock = stockById.get(item.projectStockId)!;
        movements.push({
          projectId,
          materialMasterId: stock.materialMasterId,
          materialName: stock.materialName,
          uom: stock.uom,
          qty: item.qtyIssued.negated(),
          source: 'FPMP',
          sourceId: header.id,
          sourceNumber: header.formNumber ?? header.issueNumber,
          movementDate: header.issueDate,
          postingVersion: version,
        });
      }
      for (const [stockId, qty] of totalsByStock) {
        await tx.projectStock.update({
          where: { id: stockId },
          data: { qtyOnHand: { decrement: qty }, qtyOut: { increment: qty } },
        });
      }
      if (movements.length > 0) await tx.projectStockMovement.createMany({ data: movements });
      const after = await tx.materialIssue.update({
        where: { id: issueId },
        data: {
          status: 'DIPOSTING',
          postedAt: now,
          postedById: actorId,
          postingVersion: version,
          revisionStatus: null,
          revisionReason: null,
          revisionRequestedById: null,
          revisionRequestedAt: null,
          revisionReviewedById: null,
          revisionReviewedAt: null,
          revisionReviewNote: null,
        },
        include: ISSUE_INCLUDE,
      });
      await logUpdate(after.status, { postingVersion: version });
      return after;
    }

    if (parsed.action === 'requestRevision') {
      if (header.status !== 'DIPOSTING') {
        throw new ConflictError('Hanya FPMP DIPOSTING yang dapat diajukan revisi kepada ADMIN.');
      }
      if (header.revisionStatus === 'MENUNGGU') {
        throw new ConflictError('Permintaan revisi FPMP ini sudah menunggu keputusan ADMIN.');
      }
      const after = await tx.materialIssue.update({
        where: { id: issueId },
        data: {
          revisionStatus: 'MENUNGGU',
          revisionReason: reason,
          revisionRequestedById: actorId,
          revisionRequestedAt: now,
          revisionReviewedById: null,
          revisionReviewedAt: null,
          revisionReviewNote: null,
        },
        include: ISSUE_INCLUDE,
      });
      await logUpdate(after.status, { revisionStatus: after.revisionStatus });
      return after;
    }

    if (parsed.action === 'approveRevision' || parsed.action === 'rejectRevision') {
      if (header.revisionStatus !== 'MENUNGGU') {
        throw new ConflictError('Tidak ada permintaan revisi FPMP yang menunggu keputusan ADMIN.');
      }
      if (parsed.action === 'rejectRevision') {
        const after = await tx.materialIssue.update({
          where: { id: issueId },
          data: {
            revisionStatus: 'DITOLAK',
            revisionReviewedById: actorId,
            revisionReviewedAt: now,
            revisionReviewNote: reason,
          },
          include: ISSUE_INCLUDE,
        });
        await logUpdate(after.status, { revisionStatus: after.revisionStatus });
        return after;
      }
      if (header.status !== 'DIPOSTING') {
        throw new ConflictError('Hanya FPMP DIPOSTING yang dapat disetujui revisinya.');
      }
      await reversePostedIssueStock(tx, projectId, header);
      const after = await tx.materialIssue.update({
        where: { id: issueId },
        data: {
          status: 'DRAFT',
          submittedAt: null,
          approvedAt: null,
          approvedById: null,
          rejectedReason: null,
          postedAt: null,
          postedById: null,
          revisionStatus: 'DISETUJUI',
          revisionReviewedById: actorId,
          revisionReviewedAt: now,
          revisionReviewNote: reason,
        },
        include: ISSUE_INCLUDE,
      });
      await logUpdate(after.status, { revisionStatus: after.revisionStatus });
      return after;
    }

    // resetDraft (ADMIN): unpost mengembalikan stok + mutasi balik, tanpa membuat stok minus.
    if (header.revisionStatus === 'MENUNGGU') {
      throw new ConflictError(
        'Permintaan revisi FPMP ini masih menunggu keputusan. Setujui atau tolak revisi terlebih dulu.',
      );
    }
    if (header.status !== 'DISETUJUI' && header.status !== 'DIPOSTING') {
      throw new ConflictError('Hanya FPMP DISETUJUI/DIPOSTING yang dapat dikembalikan ke draft oleh ADMIN.');
    }
    if (header.status === 'DIPOSTING') {
      await reversePostedIssueStock(tx, projectId, header);
    }
    const after = await tx.materialIssue.update({
      where: { id: issueId },
      data: {
        status: 'DRAFT',
        submittedAt: null,
        approvedAt: null,
        approvedById: null,
        rejectedReason: null,
        postedAt: null,
        postedById: null,
        revisionStatus: null,
        revisionReason: null,
        revisionRequestedById: null,
        revisionRequestedAt: null,
        revisionReviewedById: null,
        revisionReviewedAt: null,
        revisionReviewNote: null,
      },
      include: ISSUE_INCLUDE,
    });
    await logUpdate(after.status);
    return after;
  });

  return toIssueDto(updated);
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

    if (header.status === 'DIPOSTING') {
      throw new ConflictError(
        'FPMP yang sudah diposting tidak dapat dihapus. Ajukan revisi kepada ADMIN; bila disetujui, FPMP dikembalikan ke draft untuk diperbaiki.',
      );
    }
    if (header.status === 'DIAJUKAN' || header.status === 'DISETUJUI') {
      throw new ConflictError('FPMP yang sudah diajukan/disetujui tidak dapat dihapus. Tolak FPMP ini lebih dulu, atau kembalikan ke draft oleh ADMIN.');
    }

    // FPMP DRAFT hasil unpost/revisi persetujuan stoknya sudah dibalik saat unpost;
    // bersihkan ledger FPMP ini agar tidak menggantung setelah dokumen dihapus.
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
        newValue: { stockReversed: false },
      },
      tx,
    );
  });
}
