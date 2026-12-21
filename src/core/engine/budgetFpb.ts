import Decimal from 'decimal.js';

import {
  formatDocumentPeriod,
  normalizeDocumentSegment,
  OPERATIONAL_BRANCH_CODE,
} from './operational';

/**
 * Engine murni FPB Addendum & Overbudget.
 *
 * Modul ini bebas I/O, React, Next, dan Prisma. Nomor dokumen memakai segmen
 * `KT` (kerja tambah) atau `OVER` setelah kode `FPB-P`; agregasi qty material
 * memakai `decimal.js` agar tidak terjadi pembulatan float.
 */

export type BudgetFpbKindValue = 'ADDENDUM' | 'OVERBUDGET';

export const BUDGET_FPB_KIND_SEGMENTS: Readonly<Record<BudgetFpbKindValue, string>> =
  Object.freeze({
    ADDENDUM: 'KT',
    OVERBUDGET: 'OVER',
  });

export interface BudgetFpbNumberInput {
  /** Nomor urut global FPB, dimulai dari 1. */
  sequence: number;
  kind: BudgetFpbKindValue;
  /** Kode proyek yang menjadi segmen utama. */
  subjectCode: string;
  periodYear: number;
  periodMonth: number;
  branch?: string;
}

/**
 * Menyusun nomor FPB budget:
 * `{urut 4 digit}/FPB-P/{KT|OVER}/{kode proyek}/{branch}/{MM-yy}`.
 */
export function buildBudgetFpbNumber(input: BudgetFpbNumberInput): string {
  const sequence = Math.trunc(input.sequence);

  if (!Number.isFinite(sequence) || sequence < 1) {
    throw new RangeError('Nomor urut dokumen minimal 1.');
  }

  const kindSegment = BUDGET_FPB_KIND_SEGMENTS[input.kind];

  if (!kindSegment) {
    throw new RangeError('Jenis FPB budget tidak dikenal.');
  }

  return [
    String(sequence).padStart(4, '0'),
    'FPB-P',
    kindSegment,
    normalizeDocumentSegment(input.subjectCode),
    normalizeDocumentSegment(input.branch ?? OPERATIONAL_BRANCH_CODE),
    formatDocumentPeriod(input.periodYear, input.periodMonth),
  ].join('/');
}

export interface BudgetFpbMaterialRowInput {
  budgetFpbId: string;
  requestNumber: string;
  materialMasterId: string | null;
  materialCode: string;
  materialName: string;
  uom: string;
  qtyRequested: Decimal.Value;
}

export interface BudgetFpbMaterialSummaryRow {
  /** Kunci gabungan material + UOM untuk kebutuhan UI. */
  key: string;
  materialMasterId: string | null;
  materialCode: string;
  materialName: string;
  uom: string;
  totalQty: Decimal;
  fpbCount: number;
  requestNumbers: string[];
}

/**
 * Menjumlahkan qty per material + UOM dari beberapa FPB.
 * Contoh: FPB1 material 001 qty 5 dan FPB2 material 001 qty 3 menjadi total 8.
 */
export function summarizeBudgetFpbMaterials(
  rows: readonly BudgetFpbMaterialRowInput[],
): BudgetFpbMaterialSummaryRow[] {
  const groups = new Map<
    string,
    {
      materialMasterId: string | null;
      materialCode: string;
      materialName: string;
      uom: string;
      totalQty: Decimal;
      requestNumbers: Set<string>;
    }
  >();

  for (const row of rows) {
    const materialKey = row.materialMasterId
      ? `id:${row.materialMasterId}`
      : `name:${row.materialName.trim().toLowerCase()}`;
    const key = `${materialKey}|uom:${row.uom.trim().toLowerCase()}`;
    const qty = new Decimal(row.qtyRequested);
    const existing = groups.get(key);

    if (existing) {
      existing.totalQty = existing.totalQty.plus(qty);
      existing.requestNumbers.add(row.requestNumber);
      continue;
    }

    groups.set(key, {
      materialMasterId: row.materialMasterId,
      materialCode: row.materialCode,
      materialName: row.materialName,
      uom: row.uom,
      totalQty: qty,
      requestNumbers: new Set([row.requestNumber]),
    });
  }

  return [...groups.entries()]
    .map(([key, group]) => ({
      key,
      materialMasterId: group.materialMasterId,
      materialCode: group.materialCode,
      materialName: group.materialName,
      uom: group.uom,
      totalQty: group.totalQty,
      fpbCount: group.requestNumbers.size,
      requestNumbers: [...group.requestNumbers].sort((a, b) => a.localeCompare(b)),
    }))
    .sort(
      (a, b) =>
        a.materialCode.localeCompare(b.materialCode) || a.uom.localeCompare(b.uom),
    );
}
