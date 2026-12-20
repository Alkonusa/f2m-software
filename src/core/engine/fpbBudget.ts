import Decimal from 'decimal.js';

/**
 * Engine murni FPB berbasis volume.
 *
 * FPB adalah dokumen qty/volume: tidak ada harga di sini. Semua keputusan
 * overbudget dihitung dari qty per baris budget, dan rantai approval mengikuti
 * jenis pool budget. Bebas I/O, React, Next, dan Prisma.
 */

export type FpbBudgetPool = 'KONTRAK' | 'ADDENDUM' | 'OVERBUDGET';

export type FpbApprovalRole = 'DIREKSI' | 'QS' | 'PIC_PROYEK';

/**
 * Rantai approval FPB per pool:
 * - `KONTRAK`    → Direksi
 * - `ADDENDUM`   → QS → Direksi
 * - `OVERBUDGET` → PIC Proyek → Direksi
 */
export const FPB_APPROVAL_CHAINS: Readonly<
  Record<FpbBudgetPool, readonly FpbApprovalRole[]>
> = Object.freeze({
  KONTRAK: Object.freeze(['DIREKSI'] as const),
  ADDENDUM: Object.freeze(['QS', 'DIREKSI'] as const),
  OVERBUDGET: Object.freeze(['PIC_PROYEK', 'DIREKSI'] as const),
});

/**
 * FPB tanpa pool (Material Bantu / Non Project) tetap berakhir di Direksi.
 * Pool yang tidak dikenal diperlakukan sama, agar data lama tidak melempar error.
 */
export function fpbApprovalChainFor(
  pool: FpbBudgetPool | null | undefined,
): readonly FpbApprovalRole[] {
  return pool ? FPB_APPROVAL_CHAINS[pool] : FPB_APPROVAL_CHAINS.KONTRAK;
}

export interface FpbBudgetLineInput {
  /** Kunci baris: id item budget atau id material. */
  key: string;
  budgetQty: Decimal.Value;
  usedQty?: Decimal.Value;
  requestedQty: Decimal.Value;
}

export interface FpbBudgetLineResult {
  key: string;
  budgetQty: Decimal;
  usedQty: Decimal;
  /** Sisa mentah; boleh negatif bila FPB aktif sudah melebihi budget. */
  remainingQty: Decimal;
  requestedQty: Decimal;
  /** Qty yang melebihi sisa; tidak pernah negatif. */
  overQty: Decimal;
  isOver: boolean;
}

function nonNegativeDecimal(value: Decimal.Value | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }

  const decimal = new Decimal(value);
  if (decimal.isNaN()) return new Decimal(0);

  return decimal.isNegative() ? new Decimal(0) : decimal;
}

/**
 * Menghitung sisa dan kelebihan qty per baris budget.
 *
 * `usedQty` adalah qty dari FPB aktif lain (diajukan/klarifikasi/disetujui).
 * Sisa boleh negatif agar kondisi sudah over tidak disembunyikan; kelebihan
 * baris dihitung dari sisa mentah tersebut lalu dijepit minimal 0.
 */
export function calculateFpbBudgetLines(
  lines: readonly FpbBudgetLineInput[],
): FpbBudgetLineResult[] {
  return lines.map((line) => {
    const budgetQty = nonNegativeDecimal(line.budgetQty);
    const usedQty = nonNegativeDecimal(line.usedQty ?? 0);
    const requestedQty = nonNegativeDecimal(line.requestedQty);
    const remainingQty = budgetQty.minus(usedQty);
    const rawOver = requestedQty.minus(remainingQty);
    const overQty = rawOver.isNegative() ? new Decimal(0) : rawOver;

    return {
      key: line.key,
      budgetQty,
      usedQty,
      remainingQty,
      requestedQty,
      overQty,
      isOver: overQty.gt(0),
    };
  });
}

/** Total kelebihan qty dari sekumpulan baris FPB. */
export function totalOverQty(lines: readonly { overQty: Decimal.Value }[]): Decimal {
  return lines.reduce(
    (total, line) => total.plus(nonNegativeDecimal(line.overQty)),
    new Decimal(0),
  );
}

export interface FpbQtyByUom {
  uom: string;
  qty: Decimal;
}

/**
 * Ringkasan qty per UOM (pengganti total Rupiah). UOM dinormalkan ke huruf besar;
 * qty 0 dibuang; hasil diurutkan berdasarkan UOM agar tampilan stabil.
 */
export function summarizeQtyByUom(
  items: readonly { uom: string; qty: Decimal.Value }[],
): FpbQtyByUom[] {
  const byUom = new Map<string, Decimal>();

  for (const item of items) {
    const uom = item.uom.trim().toUpperCase() || 'TANPA-UOM';
    const qty = nonNegativeDecimal(item.qty);
    byUom.set(uom, (byUom.get(uom) ?? new Decimal(0)).plus(qty));
  }

  return [...byUom.entries()]
    .map(([uom, qty]) => ({ uom, qty }))
    .filter((row) => row.qty.gt(0))
    .sort((a, b) => a.uom.localeCompare(b.uom));
}

export type FpbApprovalStepStatus =
  | 'MENUNGGU'
  | 'DISETUJUI'
  | 'DITOLAK'
  | 'KLARIFIKASI'
  | 'DIBATALKAN';

/** Tahap aktif: baris pertama yang masih MENUNGGU atau sedang KLARIFIKASI. */
export function activeApprovalStep<T extends { status: FpbApprovalStepStatus }>(
  steps: readonly T[],
): T | null {
  return (
    steps.find((step) => step.status === 'MENUNGGU' || step.status === 'KLARIFIKASI') ?? null
  );
}

/** Semua tahap selesai disetujui. */
export function isFinalApproval(
  steps: readonly { status: FpbApprovalStepStatus }[],
): boolean {
  return steps.length > 0 && steps.every((step) => step.status === 'DISETUJUI');
}
