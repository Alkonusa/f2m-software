import Decimal from 'decimal.js';

import { printDate, printMoney, printQty } from './format';
import type { FpbPrintLine, FpbPrintModel, PrintSignature } from './types';

/** Subset DTO `MaterialRequestDTO` yang dibutuhkan formulir FPB. */
export interface FpbPrintSource {
  requestNumber: string;
  formNumber: string | null;
  status: string;
  project: { code: string; name: string; location: string | null } | null;
  requestedBy: { name: string };
  notes: string | null;
  submittedAt: string | null;
  createdAt: string;
  approvedAt: string | null;
  items: Array<{
    materialName: string;
    specification: string | null;
    qtyRequested: string;
    uom: string;
    estimatedUnitPrice?: string | null;
    lineEstimate?: string | null;
  }>;
  approvals: Array<{
    step?: number;
    approverRole: string;
    status: string;
    decidedBy: { name: string } | null;
  }>;
}

/** Subset DTO `BudgetFpbDetailDTO` (FPB Addendum/Overbudget). */
export interface BudgetFpbPrintSource {
  requestNumber: string;
  formNumber: string | null;
  kind: 'ADDENDUM' | 'OVERBUDGET';
  status: string;
  project: { code: string; name: string; location: string | null };
  requestedBy: { name: string };
  notes: string | null;
  submittedAt: string | null;
  createdAt: string;
  approvedAt: string | null;
  items: Array<{
    materialName: string;
    specification: string | null;
    qtyRequested: string;
    uom: string;
  }>;
  approvals: Array<{
    step?: number;
    approverRole: string;
    status: string;
    decidedBy: { name: string } | null;
  }>;
}

/** Baris item FPB per halaman (formulir asli memuat sedikit baris). */
export const FPB_LINES_PER_PAGE = 14;

function lineAmount(unitPrice: string | null | undefined, qty: string): string {
  if (unitPrice === null || unitPrice === undefined || unitPrice === '') {
    return '';
  }

  try {
    return new Decimal(unitPrice).mul(new Decimal(qty || 0)).toFixed(2);
  } catch {
    return '';
  }
}

function statusLabel(status: string): string {
  // Dokumen legacy mencetak "POSTX" untuk FPB yang sudah diposting/disetujui.
  return status === 'DISETUJUI' ? 'POSTX' : status;
}

function toItems(
  items: ReadonlyArray<{
    materialName: string;
    specification: string | null;
    qtyRequested: string;
    uom: string;
    estimatedUnitPrice?: string | null;
    lineEstimate?: string | null;
  }>,
): FpbPrintLine[] {
  return items.map((item, index) => ({
    no: index + 1,
    description: [item.materialName, item.specification].filter(Boolean).join(' - '),
    qty: printQty(item.qtyRequested),
    uom: item.uom,
    unitPrice: printMoney(item.estimatedUnitPrice),
    amount: printMoney(item.lineEstimate ?? lineAmount(item.estimatedUnitPrice, item.qtyRequested)),
    note: '',
  }));
}

/**
 * Kolom tanda tangan formulir asli: Diterima Purchasing, Menyetujui SM,
 * Menyetujui PM, Hormat Kami/Logistik Proyek. Nama diambil dari keputusan
 * approval yang sudah ada (tahap pertama & terakhir) dan pengaju FPB.
 */
function toSignatures(
  requestedByName: string,
  approvals: ReadonlyArray<{
    step?: number;
    status: string;
    decidedBy: { name: string } | null;
  }>,
): PrintSignature[] {
  const decided = [...approvals]
    .filter((approval) => approval.decidedBy)
    .sort((left, right) => (left.step ?? 0) - (right.step ?? 0));
  const first = decided[0]?.decidedBy?.name ?? null;
  const last = decided[decided.length - 1]?.decidedBy?.name ?? null;

  return [
    { label: 'Diterima Purchasing', name: null },
    { label: 'Menyetujui SM', name: first },
    { label: 'Menyetujui PM', name: last },
    { label: 'Hormat Kami / Logistik Proyek', name: requestedByName },
  ];
}

/** Membangun model cetak FPB dari DTO FPB utama. */
export function buildFpbPrintModel(source: FpbPrintSource): FpbPrintModel {
  return {
    formNumber: source.formNumber ?? '',
    requestNumber: source.requestNumber,
    date: printDate(source.submittedAt ?? source.createdAt, 'fpb'),
    projectCode: source.project?.code ?? '',
    projectName: source.project?.name ?? '',
    projectLocation: source.project?.location ?? '',
    revision: '0',
    statusLabel: statusLabel(source.status),
    items: toItems(source.items),
    note: source.notes ?? '',
    approvedDate: source.approvedAt ? printDate(source.approvedAt, 'fpb') : '',
    signatures: toSignatures(source.requestedBy.name, source.approvals),
    linesPerPage: FPB_LINES_PER_PAGE,
  };
}

/** Membangun model cetak FPB Addendum/Overbudget (tanpa harga, sesuai kebijakan FPB volume). */
export function buildBudgetFpbPrintModel(source: BudgetFpbPrintSource): FpbPrintModel {
  return buildFpbPrintModel({
    requestNumber: source.requestNumber,
    formNumber: source.formNumber,
    status: source.status,
    project: source.project,
    requestedBy: source.requestedBy,
    notes: source.notes,
    submittedAt: source.submittedAt,
    createdAt: source.createdAt,
    approvedAt: source.approvedAt,
    items: source.items,
    approvals: source.approvals,
  });
}
