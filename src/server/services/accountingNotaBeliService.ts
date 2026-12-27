import { db, withTransaction } from '../db';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import { authorizeProjectAccess, logActivity } from '../rbac';
import { toDatabaseDate } from '../validation/dates';
import {
  purchaseInvoiceCreateSchema,
  purchaseInvoiceUpdateSchema,
  purchaseInvoiceVoidSchema,
  type PurchaseInvoiceCreateInput,
  type PurchaseInvoiceUpdateInput,
  type PurchaseInvoiceVoidInput,
} from '../validation';

/**
 * Layanan Accounting → Nota Beli (SRS 3.5), tersimpan penuh di database.
 *
 * Kandidat adalah TTM berstatus DIPOSTING (`MaterialReceipt` →
 * `PurchaseOrder`). Nota Beli aktif tertaut lewat
 * `MaterialReceipt.purchaseInvoiceId`; TTM ber-Nota Beli AKTIF hanya
 * dapat direvisi lewat Nota Belinya (edit/void di sini).
 */

export interface NotaBeliProjectDTO {
  id: string;
  code: string;
  name: string;
  status: string;
  receiptCount: number;
  purchaseOrderCount: number;
}

export interface NotaBeliCandidateDTO {
  id: string;
  /** Created Time: waktu TTM dibuat di sistem. */
  createdAt: string;
  /** Transaction Time: waktu transaksi Nota Beli; sebelum ada nota = tanggal terima TTM. */
  transactionAt: string;
  poNumber: string;
  receiptNumber: string;
  supplierName: string;
  /** Urutan TTM ke- sekian pada PO yang sama. */
  invoiceKe: number;
  /** Surat Jalan = nomor formulir manual TTM (`formNumber`), boleh kosong. */
  suratJalan: string | null;
  receivedDate: string;
  itemCount: number;
  /** Nota Beli AKTIF tertaut (null bila belum diinput / sudah dibatalkan). */
  invoiceId: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  paymentDeadline: string | null;
}

export interface NotaBeliProjectDetailDTO {
  project: NotaBeliProjectDTO;
  candidates: NotaBeliCandidateDTO[];
}

export async function listNotaBeliProjects(): Promise<NotaBeliProjectDTO[]> {
  const projects = await db.project.findMany({
    select: {
      id: true,
      code: true,
      name: true,
      status: true,
      _count: { select: { materialReceipts: true, purchaseOrders: true } },
    },
    orderBy: [{ name: 'asc' }, { code: 'asc' }],
  });

  return projects.map((project) => ({
    id: project.id,
    code: project.code,
    name: project.name,
    status: project.status,
    receiptCount: project._count.materialReceipts,
    purchaseOrderCount: project._count.purchaseOrders,
  }));
}

export async function getNotaBeliProjectDetail(
  projectId: string,
): Promise<NotaBeliProjectDetailDTO> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      code: true,
      name: true,
      status: true,
      _count: { select: { materialReceipts: true, purchaseOrders: true } },
    },
  });

  if (!project) {
    throw new NotFoundError('Proyek tidak ditemukan.');
  }

  const dto: NotaBeliProjectDTO = {
    id: project.id,
    code: project.code,
    name: project.name,
    status: project.status,
    receiptCount: project._count.materialReceipts,
    purchaseOrderCount: project._count.purchaseOrders,
  };

  const receipts = await db.materialReceipt.findMany({
    where: { projectId, status: 'DIPOSTING' },
    select: {
      id: true,
      receiptNumber: true,
      formNumber: true,
      receivedDate: true,
      createdAt: true,
      purchaseOrder: { select: { poNumber: true, supplierName: true } },
      purchaseInvoice: {
        select: {
          id: true,
          invoiceNumber: true,
          invoiceDate: true,
          paymentDeadline: true,
          status: true,
          transactionAt: true,
        },
      },
      _count: { select: { items: true } },
    },
    orderBy: [{ receivedDate: 'asc' }, { createdAt: 'asc' }],
  });

  const seenPerPo = new Map<string, number>();
  const candidates = receipts.map((receipt) => {
    const poNumber = receipt.purchaseOrder.poNumber;
    const invoiceKe = (seenPerPo.get(poNumber) ?? 0) + 1;
    seenPerPo.set(poNumber, invoiceKe);
    const receivedDate = receipt.receivedDate.toISOString().slice(0, 10);
    const invoice =
      receipt.purchaseInvoice?.status === 'AKTIF' ? receipt.purchaseInvoice : null;

    return {
      id: receipt.id,
      createdAt: receipt.createdAt.toISOString(),
      transactionAt: invoice ? invoice.transactionAt.toISOString() : receivedDate,
      poNumber,
      receiptNumber: receipt.receiptNumber,
      supplierName: receipt.purchaseOrder.supplierName,
      invoiceKe,
      suratJalan: receipt.formNumber,
      receivedDate,
      itemCount: receipt._count.items,
      invoiceId: invoice?.id ?? null,
      invoiceNumber: invoice?.invoiceNumber ?? null,
      invoiceDate: invoice?.invoiceDate ? invoice.invoiceDate.toISOString().slice(0, 10) : null,
      paymentDeadline: invoice?.paymentDeadline
        ? invoice.paymentDeadline.toISOString().slice(0, 10)
        : null,
    };
  });

  return { project: dto, candidates };
}

export interface PurchaseInvoiceDTO {
  id: string;
  invoiceNumber: string;
  supplierName: string | null;
  invoiceDate: string | null;
  paymentDeadline: string | null;
  transactionAt: string;
  status: string;
  receiptCount: number;
}

function toPurchaseInvoiceDTO(
  invoice: {
    id: string;
    invoiceNumber: string;
    supplierName: string | null;
    invoiceDate: Date | null;
    paymentDeadline: Date | null;
    transactionAt: Date;
    status: string;
  },
  receiptCount: number,
): PurchaseInvoiceDTO {
  return {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    supplierName: invoice.supplierName,
    invoiceDate: invoice.invoiceDate ? invoice.invoiceDate.toISOString().slice(0, 10) : null,
    paymentDeadline: invoice.paymentDeadline
      ? invoice.paymentDeadline.toISOString().slice(0, 10)
      : null,
    transactionAt: invoice.transactionAt.toISOString(),
    status: invoice.status,
    receiptCount,
  };
}

/**
 * Pencatatan Nota Beli: satu invoice dapat menampung beberapa TTM
 * dari proyek + supplier yang sama. TTM yang sudah tertaut nota AKTIF
 * tidak dapat lagi direvisi/dikembalikan ke draft.
 */
export async function createPurchaseInvoice(
  actorId: string,
  projectId: string,
  input: PurchaseInvoiceCreateInput,
): Promise<PurchaseInvoiceDTO> {
  await authorizeProjectAccess(actorId, projectId, ['ADMIN', 'ACCOUNTING', 'KEUANGAN'], {
    mode: 'write',
  });
  const parsed = purchaseInvoiceCreateSchema.parse(input);

  return withTransaction(async (tx) => {
    const receipts = await tx.materialReceipt.findMany({
      where: { id: { in: parsed.receiptIds }, projectId },
      select: {
        id: true,
        status: true,
        purchaseInvoice: { select: { status: true } },
        purchaseOrder: { select: { supplierName: true } },
      },
    });
    if (receipts.length !== new Set(parsed.receiptIds).size) {
      throw new NotFoundError('Sebagian TTM tidak ditemukan pada proyek ini.');
    }
    if (receipts.some((receipt) => receipt.status !== 'DIPOSTING')) {
      throw new ConflictError('Nota Beli hanya dapat dibuat dari TTM yang sudah DIPOSTING.');
    }
    if (receipts.some((receipt) => receipt.purchaseInvoice?.status === 'AKTIF')) {
      throw new ConflictError('Sebagian TTM sudah memiliki Nota Beli aktif.');
    }
    const suppliers = new Set(receipts.map((receipt) => receipt.purchaseOrder.supplierName));
    if (suppliers.size !== 1) {
      throw new ValidationError('Satu Nota Beli hanya boleh untuk satu supplier.');
    }
    const supplierName = [...suppliers][0];
    const duplicate = await tx.purchaseInvoice.findUnique({
      where: { invoiceNumber: parsed.invoiceNumber },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError(`Nomor invoice ${parsed.invoiceNumber} sudah dipakai.`);
    }

    const invoice = await tx.purchaseInvoice.create({
      data: {
        invoiceNumber: parsed.invoiceNumber,
        projectId,
        supplierName,
        invoiceDate: toDatabaseDate(parsed.invoiceDate),
        paymentDeadline: toDatabaseDate(parsed.paymentDeadline),
        notes: parsed.notes?.trim() || null,
        createdById: actorId,
      },
    });
    await tx.materialReceipt.updateMany({
      where: { id: { in: parsed.receiptIds }, projectId },
      data: { purchaseInvoiceId: invoice.id },
    });
    await logActivity(
      {
        userId: actorId,
        action: 'CREATE',
        entityName: 'PurchaseInvoice',
        entityId: invoice.id,
        newValue: { invoiceNumber: invoice.invoiceNumber, receiptIds: parsed.receiptIds },
      },
      tx,
    );

    return toPurchaseInvoiceDTO(invoice, parsed.receiptIds.length);
  });
}

const PURCHASE_INVOICE_WRITE_ROLES = ['ADMIN', 'ACCOUNTING', 'KEUANGAN'] as const;

/** Revisi field manual Nota Beli aktif (nomor, tanggal invoice, deadline). */
export async function updatePurchaseInvoice(
  actorId: string,
  projectId: string,
  invoiceId: string,
  input: PurchaseInvoiceUpdateInput,
): Promise<PurchaseInvoiceDTO> {
  await authorizeProjectAccess(actorId, projectId, [...PURCHASE_INVOICE_WRITE_ROLES], {
    mode: 'write',
  });
  const parsed = purchaseInvoiceUpdateSchema.parse(input);

  return withTransaction(async (tx) => {
    const existing = await tx.purchaseInvoice.findFirst({
      where: { id: invoiceId, projectId },
    });
    if (!existing) throw new NotFoundError('Nota Beli tidak ditemukan pada proyek ini.');
    if (existing.status !== 'AKTIF') {
      throw new ConflictError('Nota Beli yang sudah dibatalkan tidak dapat diubah.');
    }
    const duplicate = await tx.purchaseInvoice.findUnique({
      where: { invoiceNumber: parsed.invoiceNumber },
      select: { id: true },
    });
    if (duplicate && duplicate.id !== invoiceId) {
      throw new ConflictError(`Nomor invoice ${parsed.invoiceNumber} sudah dipakai.`);
    }

    const updated = await tx.purchaseInvoice.update({
      where: { id: invoiceId },
      data: {
        invoiceNumber: parsed.invoiceNumber,
        invoiceDate: toDatabaseDate(parsed.invoiceDate),
        paymentDeadline: toDatabaseDate(parsed.paymentDeadline),
        notes: parsed.notes?.trim() || null,
        transactionAt: new Date(),
      },
    });
    await logActivity(
      {
        userId: actorId,
        action: 'UPDATE',
        entityName: 'PurchaseInvoice',
        entityId: invoiceId,
        oldValue: {
          invoiceNumber: existing.invoiceNumber,
          invoiceDate: existing.invoiceDate?.toISOString().slice(0, 10) ?? null,
          paymentDeadline: existing.paymentDeadline?.toISOString().slice(0, 10) ?? null,
        },
        newValue: {
          invoiceNumber: updated.invoiceNumber,
          invoiceDate: parsed.invoiceDate,
          paymentDeadline: parsed.paymentDeadline,
        },
      },
      tx,
    );

    const receiptCount = await tx.materialReceipt.count({
      where: { purchaseInvoiceId: invoiceId },
    });
    return toPurchaseInvoiceDTO(updated, receiptCount);
  });
}

/** Batalkan Nota Beli aktif dengan alasan; TTM-nya bebas ditagihkan ulang. */
export async function voidPurchaseInvoice(
  actorId: string,
  projectId: string,
  invoiceId: string,
  input: PurchaseInvoiceVoidInput,
): Promise<PurchaseInvoiceDTO> {
  await authorizeProjectAccess(actorId, projectId, [...PURCHASE_INVOICE_WRITE_ROLES], {
    mode: 'write',
  });
  const parsed = purchaseInvoiceVoidSchema.parse(input);

  return withTransaction(async (tx) => {
    const existing = await tx.purchaseInvoice.findFirst({
      where: { id: invoiceId, projectId },
    });
    if (!existing) throw new NotFoundError('Nota Beli tidak ditemukan pada proyek ini.');
    if (existing.status !== 'AKTIF') {
      throw new ConflictError('Nota Beli ini sudah dibatalkan.');
    }

    const updated = await tx.purchaseInvoice.update({
      where: { id: invoiceId },
      data: { status: 'DIBATALKAN', voidReason: parsed.reason, transactionAt: new Date() },
    });
    await logActivity(
      {
        userId: actorId,
        action: 'UPDATE',
        entityName: 'PurchaseInvoice',
        entityId: invoiceId,
        oldValue: { status: existing.status, invoiceNumber: existing.invoiceNumber },
        newValue: { status: 'DIBATALKAN', voidReason: parsed.reason },
      },
      tx,
    );

    const receiptCount = await tx.materialReceipt.count({
      where: { purchaseInvoiceId: invoiceId },
    });
    return toPurchaseInvoiceDTO(updated, receiptCount);
  });
}
