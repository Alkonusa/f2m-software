import type { PurchasingPoDTO } from '@/lib/dto';

export type PurchasingBudgetKind = 'KONTRAK' | 'ADDENDUM' | 'OVERBUDGET';

export interface PurchasingPoDraftLine {
  key: string;
  materialRequestItemId: string | null;
  budgetFpbItemId: string | null;
  materialMasterId: string | null;
  materialName: string;
  specification: string;
  uom: string;
  qty: string;
  unitPrice: string;
  discountAmount: string;
  budgetUnitPrice: string | null;
  budgetKind: PurchasingBudgetKind | null;
  fpbRemaining: string | null;
}

export interface PurchasingPoDraft {
  id: string | null;
  projectId: string;
  poType: 'PROJECT' | 'NON_PROJECT';
  poDate: string;
  supplierName: string;
  brand: string;
  note: string;
  disc1Type: 'PERCENTAGE' | 'AMOUNT';
  disc1Value: string;
  disc2Type: 'PERCENTAGE' | 'AMOUNT';
  disc2Value: string;
  disc3Type: 'PERCENTAGE' | 'AMOUNT';
  disc3Value: string;
  taxMode: 'NON_TAX' | 'TAXABLE' | 'INCLUDE_TAX';
  taxPercent: string;
  lines: PurchasingPoDraftLine[];
}

let lineCounter = 0;

export function newDraftLine(overrides: Partial<PurchasingPoDraftLine> = {}): PurchasingPoDraftLine {
  lineCounter += 1;

  return {
    key: `line-${lineCounter}`,
    materialRequestItemId: null,
    budgetFpbItemId: null,
    materialMasterId: null,
    materialName: '',
    specification: '',
    uom: 'pcs',
    qty: '1',
    unitPrice: '0',
    discountAmount: '0',
    budgetUnitPrice: null,
    budgetKind: null,
    fpbRemaining: null,
    ...overrides,
  };
}

export function emptyPurchasingPoDraft(projectId: string): PurchasingPoDraft {
  return {
    id: null,
    projectId,
    poType: 'PROJECT',
    poDate: new Date().toISOString().slice(0, 10),
    supplierName: '',
    brand: '',
    note: '',
    disc1Type: 'PERCENTAGE',
    disc1Value: '0',
    disc2Type: 'PERCENTAGE',
    disc2Value: '0',
    disc3Type: 'PERCENTAGE',
    disc3Value: '0',
    taxMode: 'NON_TAX',
    taxPercent: '11',
    lines: [newDraftLine()],
  };
}

export function draftFromPurchasingPo(po: PurchasingPoDTO): PurchasingPoDraft {
  return {
    id: po.id,
    projectId: po.projectId,
    poType: po.poType,
    poDate: po.poDate,
    supplierName: po.supplierName,
    brand: po.brand,
    note: po.note ?? '',
    disc1Type: po.disc1Type,
    disc1Value: po.disc1Value,
    disc2Type: po.disc2Type,
    disc2Value: po.disc2Value,
    disc3Type: po.disc3Type,
    disc3Value: po.disc3Value,
    taxMode: po.taxMode,
    taxPercent: po.taxPercent,
    lines: po.lines.map((line) =>
      newDraftLine({
        materialRequestItemId: line.materialRequestItemId,
        budgetFpbItemId: line.budgetFpbItemId,
        materialMasterId: line.materialMasterId,
        materialName: line.materialName,
        specification: line.specification ?? '',
        uom: line.uom,
        qty: line.qty,
        unitPrice: line.unitPrice,
        discountAmount: line.discountAmount,
        budgetUnitPrice: line.budgetUnitPrice,
        budgetKind: line.budgetKind,
        fpbRemaining: null,
      }),
    ),
  };
}
