import { db, withTransaction } from '../db';
import { ConflictError, NotFoundError } from '../errors';
import { authorizeProjectAccess, logActivity } from '../rbac';
import { toDatabaseDate } from '../validation/dates';
import {
  purchaseInvoiceCreateSchema,
  type PurchaseInvoiceCreateInput,
} from '../validation';

/**
 * Layanan mockup Accounting → Nota Beli (SRS 3.5).
 *
 * Read-only terhadap data existing: daftar proyek + kandidat TTM
 * (`MaterialReceipt` → `PurchaseOrder`) yang akan dijadikan Nota Beli.
 * Belum ada model `PurchaseInvoice`; input invoice pada UI mockup
 * hanya disimpan di state klien. Bila proyek belum memiliki TTM,
 * dikembalikan baris dummy berbentuk sama dengan skema TTM/PO
 * (`isDummy: true`) supaya mockup tetap bisa ditinjau.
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
  isDummy: boolean;
  /** Created Time: waktu TTM dibuat di sistem. */
  createdAt: string;
  /** Transaction Time (mockup): tanggal terima TTM; berubah saat invoice "disimpan" di UI. */
  transactionAt: string;
  poNumber: string;
  receiptNumber: string;
  supplierName: string;
  /** Urutan TTM ke- sekian pada PO yang sama (Invoice Ke versi mockup). */
  invoiceKe: number;
  /** Surat Jalan = nomor formulir manual TTM (`formNumber`), boleh kosong. */
  suratJalan: string | null;
  receivedDate: string;
  itemCount: number;
}

export interface NotaBeliProjectDetailDTO {
  project: NotaBeliProjectDTO;
  candidates: NotaBeliCandidateDTO[];
  isDummy: boolean;
}

function dummyCandidates(projectCode: string): NotaBeliCandidateDTO[] {
  const base = [
    {
      poNumber: 'PO-DUMMY-001',
      receiptNumber: 'TTM-DUMMY-001',
      supplierName: 'PT Contoh Material',
      suratJalan: 'SJ-DUMMY-001',
      itemCount: 4,
      day: '2026-12-20T08:30:00.000Z',
    },
    {
      poNumber: 'PO-DUMMY-002',
      receiptNumber: 'TTM-DUMMY-002',
      supplierName: 'CV Contohpasokan',
      suratJalan: null,
      itemCount: 2,
      day: '2026-12-22T09:15:00.000Z',
    },
    {
      poNumber: 'PO-DUMMY-001',
      receiptNumber: 'TTM-DUMMY-003',
      supplierName: 'PT Contoh Material',
      suratJalan: 'SJ-DUMMY-003',
      itemCount: 1,
      day: '2026-12-24T10:05:00.000Z',
    },
  ];
  const seenPerPo = new Map<string, number>();

  return base.map((row, index) => {
    const invoiceKe = (seenPerPo.get(row.poNumber) ?? 0) + 1;
    seenPerPo.set(row.poNumber, invoiceKe);
    return {
      id: `dummy-${projectCode}-${index + 1}`,
      isDummy: true,
      createdAt: row.day,
      transactionAt: row.day,
      poNumber: row.poNumber,
      receiptNumber: row.receiptNumber,
      supplierName: row.supplierName,
      invoiceKe,
      suratJalan: row.suratJalan,
      receivedDate: row.day.slice(0, 10),
      itemCount: row.itemCount,
    };
  });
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
      _count: { select: { items: true } },
    },
    orderBy: [{ receivedDate: 'asc' }, { createdAt: 'asc' }],
  });

  if (receipts.length === 0) {
    return { project: dto, candidates: dummyCandidates(project.code), isDummy: true };
  }

  const seenPerPo = new Map<string, number>();
  const candidates = receipts.map((receipt) => {
    const poNumber = receipt.purchaseOrder.poNumber;
    const invoiceKe = (seenPerPo.get(poNumber) ?? 0) + 1;
    seenPerPo.set(poNumber, invoiceKe);
    const receivedDate = receipt.receivedDate.toISOString().slice(0, 10);

    return {
      id: receipt.id,
      isDummy: false,
      createdAt: receipt.createdAt.toISOString(),
      transactionAt: receivedDate,
      poNumber,
      receiptNumber: receipt.receiptNumber,
      supplierName: receipt.purchaseOrder.supplierName,
      invoiceKe,
      suratJalan: receipt.formNumber,
      receivedDate,
      itemCount: receipt._count.items,
    };
  });

  return { project: dto, candidates, isDummy: false };
}

export interface PurchaseInvoiceDTO {
  id: string;
  invoiceNumber: string;
  status: string;
  receiptCount: number;
}

/**
 * Pencatatan Nota Beli minimal (belum ada revisi nota).
 * TTM yang sudah tertaut nota AKTIF tidak dapat lagi dikembalikan ke draft.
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
      select: { id: true, status: true, purchaseInvoice: { select: { status: true } } },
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
        invoiceDate: parsed.invoiceDate ? toDatabaseDate(parsed.invoiceDate) : null,
        paymentDeadline: parsed.paymentDeadline ? toDatabaseDate(parsed.paymentDeadline) : null,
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

    return {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      receiptCount: parsed.receiptIds.length,
    };
  });
}
