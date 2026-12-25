import Decimal from 'decimal.js';

import { percentOf, roundMoney, toDecimal, type NumericInput } from './decimal';

/**
 * Engine murni rekap perbandingan Budget Estimasi vs FPB (qty).
 *
 * Grain: satu baris budget estimasi (`EstimationBudgetItem`).
 * Qty FPB "aktif/terpakai" mengikuti status FPB yang sama dengan modul FPB:
 * DIAJUKAN + PERLU_KLARIFIKASI + DISETUJUI (DRAFT/DITOLAK/DIBATALKAN tidak dihitung).
 */
export const FPB_ACTIVE_STATUSES = [
  'DIAJUKAN',
  'PERLU_KLARIFIKASI',
  'DISETUJUI',
] as const;

export type FpbActiveStatus = (typeof FPB_ACTIVE_STATUSES)[number];

export type FpbCompareStatus = 'AMAN' | 'MENDEKATI' | 'OVER';

export interface BudgetFpbComparisonInput {
  budgetQty: NumericInput;
  hargaSatuan: NumericInput;
  /** Total qty FPB berstatus aktif (diajukan/klarifikasi/disetujui). */
  qtyFpbAktif: NumericInput;
  /** Total qty FPB berstatus DISETUJUI. */
  qtyFpbDisetujui: NumericInput;
  /** Total qty FPB berstatus DIAJUKAN/PERLU_KLARIFIKASI. */
  qtyFpbMenunggu: NumericInput;
}

export interface BudgetFpbComparisonResult {
  budgetQty: Decimal;
  qtyFpbAktif: Decimal;
  qtyFpbDisetujui: Decimal;
  qtyFpbMenunggu: Decimal;
  sisaQty: Decimal;
  overQty: Decimal;
  /** Persen serap terhadap budget qty (0-100+). */
  serapPct: Decimal;
  status: FpbCompareStatus;
  nilaiBudget: Decimal;
  nilaiFpbAktif: Decimal;
}

function nonNegative(value: NumericInput): Decimal {
  const d = toDecimal(value);
  return d.isNegative() ? new Decimal(0) : d;
}

export function compareBudgetFpbQty(input: BudgetFpbComparisonInput): BudgetFpbComparisonResult {
  const budgetQty = nonNegative(input.budgetQty);
  const qtyFpbAktif = nonNegative(input.qtyFpbAktif);
  const qtyFpbDisetujui = nonNegative(input.qtyFpbDisetujui);
  const qtyFpbMenunggu = nonNegative(input.qtyFpbMenunggu);
  const sisaQty = budgetQty.minus(qtyFpbAktif);
  const overQty = sisaQty.isNegative() ? sisaQty.abs() : new Decimal(0);
  const serapPct = percentOf(qtyFpbAktif, budgetQty);

  let status: FpbCompareStatus = 'AMAN';
  if (overQty.gt(0)) status = 'OVER';
  else if (serapPct.gte(90) && budgetQty.gt(0)) status = 'MENDEKATI';

  const harga = nonNegative(input.hargaSatuan);
  return {
    budgetQty,
    qtyFpbAktif,
    qtyFpbDisetujui,
    qtyFpbMenunggu,
    sisaQty,
    overQty,
    serapPct,
    status,
    nilaiBudget: roundMoney(budgetQty.mul(harga)),
    nilaiFpbAktif: roundMoney(qtyFpbAktif.mul(harga)),
  };
}
