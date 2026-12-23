/**
 * Kalkulasi murni untuk workspace Purchase Order (prototipe UI).
 *
 * Semua nominal memakai `decimal.js`; tidak ada aritmetika uang dengan tipe
 * `number`. Modul ini tidak mengimpor React/Next/Prisma sehingga dapat diuji
 * terpisah dari tampilan.
 */
import Decimal from 'decimal.js';

import { roundMoney, type NumericInput } from './decimal';

export type PoDiscountType = 'PERCENTAGE' | 'AMOUNT';
export type PoTaxMode = 'NON_TAX' | 'TAXABLE' | 'INCLUDE_TAX';
export type PoLineIssue = 'OVER_BUDGET' | 'ZERO_QTY' | 'ZERO_PRICE' | 'INVALID_DISCOUNT';

export interface PoLineInput {
  qty: NumericInput | '';
  price: NumericInput | '';
  discType: PoDiscountType;
  discValue: NumericInput | '';
  budgetPrice: NumericInput | '';
}

export interface PoLineTotals {
  gross: Decimal;
  discPerUnit: Decimal;
  discAmount: Decimal;
  netUnit: Decimal;
  netTotal: Decimal;
  budgetMaxTotal: Decimal;
  /** Harga budget maksimum dikurangi netto PO. Negatif berarti over budget. */
  variance: Decimal;
  isOverBudget: boolean;
  issues: PoLineIssue[];
}

export interface PoHeaderDiscount {
  type: PoDiscountType;
  value: NumericInput | '';
}

export interface PoSummaryInput {
  lines: readonly PoLineInput[];
  headerDiscounts: readonly PoHeaderDiscount[];
  taxMode: PoTaxMode;
  taxPercent: NumericInput | '';
  /** Plafon budget berjalan proyek yang dipakai untuk kolom Sika Budget. */
  budgetPool: NumericInput | '';
}

export interface PoSummaryLine extends PoLineTotals {
  /** Sisa budget sebelum baris ini dibebani PO. */
  sikaBefore: Decimal;
  /** Sisa budget setelah baris ini dibebani PO (boleh negatif). */
  sikaAfter: Decimal;
  /** True bila saldo budget setelah baris ini minus. */
  isPoolOverspend: boolean;
}

export interface PoSummary {
  lines: PoSummaryLine[];
  /** Jumlah netto baris setelah diskon baris (dasar diskon header). */
  purchaseAmount: Decimal;
  /** Total diskon per baris (kolom Disc Detail Amount). */
  lineDiscountTotal: Decimal;
  /** Total diskon header 1–3 (kolom Disc Amount). */
  headerDiscountAmount: Decimal;
  netBeforeTax: Decimal;
  taxAmount: Decimal;
  /** Purchase Amount Net: nilai akhir PO setelah diskon dan pajak. */
  purchaseAmountNet: Decimal;
  totalBudgetMax: Decimal;
  totalVariance: Decimal;
  budgetPool: Decimal;
  /** Saldo budget setelah seluruh baris PO: `budgetPool - purchaseAmount`. */
  budgetRemaining: Decimal;
  overBudgetLineCount: number;
  issueLineCount: number;
}

function safeDecimal(value: NumericInput | '' | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }

  const parsed = new Decimal(value);

  return parsed.isFinite() ? parsed : new Decimal(0);
}

/** Menghitung satu baris detail PO: bruto, diskon, netto unit, dan netto total. */
export function calculatePoLine(line: PoLineInput): PoLineTotals {
  const qty = safeDecimal(line.qty);
  const price = safeDecimal(line.price);
  const discValue = safeDecimal(line.discValue);
  const budgetPrice = safeDecimal(line.budgetPrice);

  const gross = roundMoney(qty.mul(price));
  const discPerUnit =
    line.discType === 'PERCENTAGE' ? roundMoney(price.mul(discValue).div(100)) : roundMoney(discValue);
  const discAmount = roundMoney(discPerUnit.mul(qty));
  const netUnit = roundMoney(price.minus(discPerUnit));
  const netTotal = roundMoney(netUnit.mul(qty));
  const budgetMaxTotal = roundMoney(budgetPrice.mul(qty));
  const variance = roundMoney(budgetMaxTotal.minus(netTotal));

  const issues: PoLineIssue[] = [];

  if (qty.lte(0)) issues.push('ZERO_QTY');
  if (price.lte(0)) issues.push('ZERO_PRICE');
  if (
    discValue.lt(0) ||
    (line.discType === 'PERCENTAGE' && discValue.gt(100)) ||
    discPerUnit.gt(price)
  ) {
    issues.push('INVALID_DISCOUNT');
  }
  if (variance.lt(0)) issues.push('OVER_BUDGET');

  return {
    gross,
    discPerUnit,
    discAmount,
    netUnit,
    netTotal,
    budgetMaxTotal,
    variance,
    isOverBudget: variance.lt(0),
    issues,
  };
}

/**
 * Menghitung ringkasan header PO: diskon header berurutan, pajak, total budget,
 * dan saldo budget kumulatif per baris.
 */
export function calculatePoSummary(input: PoSummaryInput): PoSummary {
  const lines: PoSummaryLine[] = [];
  const budgetPool = safeDecimal(input.budgetPool);
  let runningBudget = budgetPool;

  for (const line of input.lines) {
    const totals = calculatePoLine(line);
    const sikaBefore = roundMoney(runningBudget);
    const sikaAfter = roundMoney(sikaBefore.minus(totals.netTotal));
    runningBudget = sikaAfter;

    lines.push({
      ...totals,
      sikaBefore,
      sikaAfter,
      isPoolOverspend: sikaAfter.lt(0),
    });
  }

  const purchaseAmount = roundMoney(
    lines.reduce((total, line) => total.plus(line.netTotal), new Decimal(0)),
  );
  const lineDiscountTotal = roundMoney(
    lines.reduce((total, line) => total.plus(line.discAmount), new Decimal(0)),
  );

  let discountBase = purchaseAmount;
  let headerDiscountAmount = new Decimal(0);

  for (const discount of input.headerDiscounts) {
    const value = safeDecimal(discount.value);
    const raw =
      discount.type === 'PERCENTAGE'
        ? roundMoney(discountBase.mul(value).div(100))
        : roundMoney(value);
    // Diskon tidak boleh melebihi dasar yang tersisa agar nilai PO tidak negatif.
    const applied = Decimal.min(raw, discountBase);
    headerDiscountAmount = roundMoney(headerDiscountAmount.plus(applied));
    discountBase = roundMoney(discountBase.minus(applied));
  }

  const netBeforeTax = roundMoney(purchaseAmount.minus(headerDiscountAmount));
  const taxPercent = safeDecimal(input.taxPercent);

  let taxAmount = new Decimal(0);
  let purchaseAmountNet = netBeforeTax;

  if (input.taxMode === 'TAXABLE') {
    taxAmount = roundMoney(netBeforeTax.mul(taxPercent).div(100));
    purchaseAmountNet = roundMoney(netBeforeTax.plus(taxAmount));
  } else if (input.taxMode === 'INCLUDE_TAX') {
    taxAmount = roundMoney(netBeforeTax.mul(taxPercent).div(new Decimal(100).plus(taxPercent)));
    purchaseAmountNet = netBeforeTax;
  }

  const totalBudgetMax = roundMoney(
    lines.reduce((total, line) => total.plus(line.budgetMaxTotal), new Decimal(0)),
  );
  const totalVariance = roundMoney(totalBudgetMax.minus(purchaseAmount));
  const budgetRemaining = roundMoney(budgetPool.minus(purchaseAmount));

  return {
    lines,
    purchaseAmount,
    lineDiscountTotal,
    headerDiscountAmount,
    netBeforeTax,
    taxAmount,
    purchaseAmountNet,
    totalBudgetMax,
    totalVariance,
    budgetPool,
    budgetRemaining,
    overBudgetLineCount: lines.filter((line) => line.isOverBudget).length,
    issueLineCount: lines.filter((line) => line.issues.length > 0).length,
  };
}
