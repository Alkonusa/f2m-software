import Decimal from 'decimal.js';

import { printDate, printMoney, printPercent, printQty } from './format';
import type { PoPrintLine, PoPrintModel, PrintSignature } from './types';

/** Subset DTO `PurchasingPoDTO` yang dibutuhkan formulir Purchase Order. */
export interface PoPrintSource {
  poNumber: string;
  poDate: string;
  supplierName: string;
  note: string | null;
  projectCode: string;
  projectName: string;
  projectLocation?: string | null;
  subtotalAmount: string;
  disc1Type: 'PERCENTAGE' | 'AMOUNT';
  disc1Value: string;
  disc2Type: 'PERCENTAGE' | 'AMOUNT';
  disc2Value: string;
  disc3Type: 'PERCENTAGE' | 'AMOUNT';
  disc3Value: string;
  taxPercent: string;
  taxAmount: string;
  totalAmount: string;
  approvedAt: string | null;
  createdAt: string;
  createdByName?: string | null;
  approvedByName?: string | null;
  fpbNumber?: string | null;
  contactPerson?: string | null;
  contractNumber?: string | null;
  lines: Array<{
    materialName: string;
    specification: string | null;
    qty: string;
    uom: string;
    unitPrice: string;
    discountAmount: string;
    lineTotal: string;
  }>;
}

/** Baris item PO per halaman cetak. */
export const PO_LINES_PER_PAGE = 10;

function discountAmount(
  base: Decimal,
  type: 'PERCENTAGE' | 'AMOUNT',
  value: string,
): Decimal {
  const parsed = new Decimal(value || 0);

  if (parsed.lte(0)) {
    return new Decimal(0);
  }

  const amount = type === 'PERCENTAGE' ? base.mul(parsed).div(100) : parsed;

  return Decimal.min(amount, base);
}

function toLines(lines: PoPrintSource['lines']): PoPrintLine[] {
  return lines.map((line, index) => ({
    no: index + 1,
    description: [line.materialName, line.specification].filter(Boolean).join(' - '),
    qty: printQty(line.qty),
    uom: line.uom,
    unitPrice: printMoney(line.unitPrice),
    discount: printMoney(line.discountAmount),
    amount: printMoney(line.lineTotal),
  }));
}

function toSignatures(source: PoPrintSource): PrintSignature[] {
  return [
    { label: 'Purchasing', name: source.createdByName ?? null },
    { label: 'Menyetujui', name: source.approvedByName ?? null },
    { label: 'Supplier', name: source.supplierName || null },
  ];
}

/** Membangun model cetak PO Master Purchasing. */
export function buildPoPrintModel(source: PoPrintSource): PoPrintModel {
  const subtotal = new Decimal(source.subtotalAmount || 0);
  let base = subtotal;
  const disc1 = discountAmount(base, source.disc1Type, source.disc1Value);
  base = base.minus(disc1);
  const disc2 = discountAmount(base, source.disc2Type, source.disc2Value);
  base = base.minus(disc2);
  const disc3 = discountAmount(base, source.disc3Type, source.disc3Value);

  return {
    poNumber: source.poNumber,
    poDate: printDate(source.poDate, 'po'),
    supplierName: source.supplierName,
    contactPerson: source.contactPerson ?? '',
    contractNumber: source.contractNumber ?? '',
    fpbNumber: source.fpbNumber ?? '',
    note: source.note ?? '',
    projectCode: source.projectCode,
    projectName: source.projectName,
    deliveryAddress: source.projectLocation ?? '',
    items: toLines(source.lines),
    disc1Amount: printMoney(disc1.toFixed(2)),
    disc2Amount: printMoney(disc2.toFixed(2)),
    disc3Amount: printMoney(disc3.toFixed(2)),
    subtotal: printMoney(subtotal.toFixed(2)),
    taxPercent: printPercent(source.taxPercent),
    taxAmount: printMoney(source.taxAmount),
    total: printMoney(source.totalAmount),
    approvedDate: source.approvedAt ? printDate(source.approvedAt, 'po') : '',
    postedDate: printDate(source.createdAt, 'po'),
    signatures: toSignatures(source),
    linesPerPage: PO_LINES_PER_PAGE,
  };
}
