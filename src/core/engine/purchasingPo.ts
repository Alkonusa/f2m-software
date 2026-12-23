/**
 * Kalkulasi murni PO Purchasing (PO Master + PO Detail).
 *
 * Nominal memakai `decimal.js`; tidak ada React/Next/Prisma di folder ini.
 */
import Decimal from 'decimal.js';

import { roundMoney, type NumericInput } from './decimal';

export type PoBudgetKind = 'KONTRAK' | 'ADDENDUM' | 'OVERBUDGET';
export type PoBudgetWarning = 'PRICE_OVER_BUDGET' | 'QTY_OVERBUDGET';
export type PurchasingTaxMode = 'NON_TAX' | 'TAXABLE' | 'INCLUDE_TAX';
export type PurchasingDiscountType = 'PERCENTAGE' | 'AMOUNT';

export interface PurchasingHeaderDiscount {
  type: PurchasingDiscountType;
  value: NumericInput | '';
}

export interface PurchasingHeaderInput {
  subtotal: NumericInput | '';
  discounts: readonly PurchasingHeaderDiscount[];
  taxMode: PurchasingTaxMode;
  taxPercent: NumericInput | '';
}

export interface PurchasingHeaderTotals {
  subtotal: Decimal;
  discountAmount: Decimal;
  taxableBase: Decimal;
  taxAmount: Decimal;
  /** Grand total setelah pajak (mode INCLUDE_TAX tetap sama dengan dasar). */
  totalAmount: Decimal;
}

export interface PurchasingLineInput {
  qty: NumericInput | '';
  unitPrice: NumericInput | '';
  discountAmount?: NumericInput | '';
  budgetUnitPrice?: NumericInput | '' | null;
  budgetKind?: PoBudgetKind | null;
}

export interface PurchasingLineTotals {
  qty: Decimal;
  unitPrice: Decimal;
  discountAmount: Decimal;
  gross: Decimal;
  lineTotal: Decimal;
  budgetUnitPrice: Decimal | null;
  budgetTotal: Decimal | null;
  /** Harga budget dikurangi total baris; negatif berarti harga melebihi budget. */
  priceVariance: Decimal | null;
  budgetWarning: PoBudgetWarning | null;
}

function safeDecimal(value: NumericInput | '' | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }

  const parsed = new Decimal(value);

  return parsed.isFinite() ? parsed : new Decimal(0);
}

/**
 * Peringatan budget:
 * - ADDENDUM: tidak ada peringatan (kerja tambah).
 * - OVERBUDGET: peringatan di qty.
 * - KONTRAK: peringatan harga bila harga PO > harga budget.
 */
export function resolveBudgetWarning(
  unitPrice: Decimal,
  budgetUnitPrice: Decimal | null,
  budgetKind: PoBudgetKind | null | undefined,
): PoBudgetWarning | null {
  if (budgetKind === 'ADDENDUM') {
    return null;
  }

  if (budgetKind === 'OVERBUDGET') {
    return 'QTY_OVERBUDGET';
  }

  if (budgetUnitPrice !== null && unitPrice.gt(budgetUnitPrice)) {
    return 'PRICE_OVER_BUDGET';
  }

  return null;
}

export function calculatePurchasingLine(input: PurchasingLineInput): PurchasingLineTotals {
  const qty = safeDecimal(input.qty);
  const unitPrice = safeDecimal(input.unitPrice);
  const discountAmount = Decimal.min(safeDecimal(input.discountAmount), roundMoney(qty.mul(unitPrice)));
  const gross = roundMoney(qty.mul(unitPrice));
  const lineTotal = roundMoney(gross.minus(discountAmount));

  const hasBudget = input.budgetUnitPrice !== null && input.budgetUnitPrice !== undefined && input.budgetUnitPrice !== '';
  const budgetUnitPrice = hasBudget ? roundMoney(safeDecimal(input.budgetUnitPrice)) : null;
  const budgetTotal = budgetUnitPrice ? roundMoney(budgetUnitPrice.mul(qty)) : null;
  const priceVariance = budgetTotal ? roundMoney(budgetTotal.minus(lineTotal)) : null;

  return {
    qty,
    unitPrice,
    discountAmount: roundMoney(discountAmount),
    gross,
    lineTotal,
    budgetUnitPrice,
    budgetTotal,
    priceVariance,
    budgetWarning: resolveBudgetWarning(unitPrice, budgetUnitPrice, input.budgetKind),
  };
}

export function calculatePurchasingTotal(lines: readonly PurchasingLineInput[]): Decimal {
  return roundMoney(
    lines.reduce((total, line) => total.plus(calculatePurchasingLine(line).lineTotal), new Decimal(0)),
  );
}

/**
 * Ringkasan header PO: diskon header berurutan lalu pajak.
 * - NON_TAX: tanpa pajak.
 * - TAXABLE: pajak ditambahkan ke grand total.
 * - INCLUDE_TAX: pajak diekstrak dari nilai yang sudah termasuk pajak.
 */
export function calculatePurchasingHeaderTotals(
  input: PurchasingHeaderInput,
): PurchasingHeaderTotals {
  const subtotal = roundMoney(safeDecimal(input.subtotal));
  const taxPercent = safeDecimal(input.taxPercent);

  let base = subtotal;
  let discountAmount = new Decimal(0);

  for (const discount of input.discounts) {
    const value = safeDecimal(discount.value);
    const raw =
      discount.type === 'PERCENTAGE'
        ? roundMoney(base.mul(value).div(100))
        : roundMoney(value);
    const applied = Decimal.min(raw, base);

    discountAmount = roundMoney(discountAmount.plus(applied));
    base = roundMoney(base.minus(applied));
  }

  let taxAmount = new Decimal(0);
  let totalAmount = base;

  if (input.taxMode === 'TAXABLE') {
    taxAmount = roundMoney(base.mul(taxPercent).div(100));
    totalAmount = roundMoney(base.plus(taxAmount));
  } else if (input.taxMode === 'INCLUDE_TAX') {
    taxAmount = roundMoney(base.mul(taxPercent).div(new Decimal(100).plus(taxPercent)));
    totalAmount = base;
  }

  return {
    subtotal,
    discountAmount,
    taxableBase: base,
    taxAmount,
    totalAmount,
  };
}

/** Sisa qty FPB yang masih boleh dijadikan PO. */
export function fpbRemainingQty(approvedQty: NumericInput, usedQty: NumericInput = 0): Decimal {
  return Decimal.max(safeDecimal(approvedQty).minus(safeDecimal(usedQty)), new Decimal(0));
}

export function isQtyWithinFpb(
  requestedQty: NumericInput,
  approvedQty: NumericInput,
  usedQty: NumericInput = 0,
): boolean {
  return safeDecimal(requestedQty).lte(fpbRemainingQty(approvedQty, usedQty));
}
