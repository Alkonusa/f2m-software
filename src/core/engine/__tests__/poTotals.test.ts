import { describe, expect, it } from 'vitest';

import { calculatePoLine, calculatePoSummary, type PoLineInput } from '../poTotals';

function line(overrides: Partial<PoLineInput> = {}): PoLineInput {
  return {
    qty: '1',
    price: '100000',
    discType: 'PERCENTAGE',
    discValue: '0',
    budgetPrice: '100000',
    ...overrides,
  };
}

describe('calculatePoLine', () => {
  it('menghitung diskon persentase per unit dan netto total', () => {
    const totals = calculatePoLine(line({ qty: '10', price: '100000', discValue: '5', budgetPrice: '120000' }));

    expect(totals.gross.toFixed(2)).toBe('1000000.00');
    expect(totals.discPerUnit.toFixed(2)).toBe('5000.00');
    expect(totals.discAmount.toFixed(2)).toBe('50000.00');
    expect(totals.netUnit.toFixed(2)).toBe('95000.00');
    expect(totals.netTotal.toFixed(2)).toBe('950000.00');
    expect(totals.budgetMaxTotal.toFixed(2)).toBe('1200000.00');
    expect(totals.variance.toFixed(2)).toBe('250000.00');
    expect(totals.isOverBudget).toBe(false);
    expect(totals.issues).toEqual([]);
  });

  it('menghitung diskon nominal dan menandai baris over budget', () => {
    const totals = calculatePoLine(
      line({ qty: '3', price: '60000', discType: 'AMOUNT', discValue: '10000', budgetPrice: '40000' }),
    );

    expect(totals.discAmount.toFixed(2)).toBe('30000.00');
    expect(totals.netUnit.toFixed(2)).toBe('50000.00');
    expect(totals.netTotal.toFixed(2)).toBe('150000.00');
    expect(totals.budgetMaxTotal.toFixed(2)).toBe('120000.00');
    expect(totals.variance.toFixed(2)).toBe('-30000.00');
    expect(totals.isOverBudget).toBe(true);
    expect(totals.issues).toContain('OVER_BUDGET');
  });

  it('menandai anomali qty, harga, dan diskon tidak valid', () => {
    const totals = calculatePoLine(
      line({ qty: '0', price: '0', discType: 'PERCENTAGE', discValue: '120' }),
    );

    expect(totals.issues).toEqual(
      expect.arrayContaining(['ZERO_QTY', 'ZERO_PRICE', 'INVALID_DISCOUNT']),
    );
  });

  it('membulatkan nominal ke 2 desimal (ROUND_HALF_UP)', () => {
    const totals = calculatePoLine(line({ qty: '1', price: '99999', discValue: '12.5' }));

    expect(totals.discPerUnit.toFixed(2)).toBe('12499.88');
    expect(totals.netUnit.toFixed(2)).toBe('87499.12');
    expect(totals.netTotal.toFixed(2)).toBe('87499.12');
  });
});

describe('calculatePoSummary', () => {
  const lines: PoLineInput[] = [
    line({ qty: '2', price: '1000', budgetPrice: '1000' }),
    line({ qty: '1', price: '500', budgetPrice: '600' }),
  ];

  it('menerapkan diskon header berurutan, pajak, dan saldo budget kumulatif', () => {
    const summary = calculatePoSummary({
      lines,
      headerDiscounts: [
        { type: 'PERCENTAGE', value: '10' },
        { type: 'AMOUNT', value: '250' },
        { type: 'PERCENTAGE', value: '0' },
      ],
      taxMode: 'TAXABLE',
      taxPercent: '11',
      budgetPool: '3000',
    });

    expect(summary.purchaseAmount.toFixed(2)).toBe('2500.00');
    expect(summary.headerDiscountAmount.toFixed(2)).toBe('500.00');
    expect(summary.netBeforeTax.toFixed(2)).toBe('2000.00');
    expect(summary.taxAmount.toFixed(2)).toBe('220.00');
    expect(summary.purchaseAmountNet.toFixed(2)).toBe('2220.00');
    expect(summary.totalBudgetMax.toFixed(2)).toBe('2600.00');
    expect(summary.totalVariance.toFixed(2)).toBe('100.00');
    expect(summary.budgetRemaining.toFixed(2)).toBe('500.00');
    expect(summary.lines[0].sikaBefore.toFixed(2)).toBe('3000.00');
    expect(summary.lines[0].sikaAfter.toFixed(2)).toBe('1000.00');
    expect(summary.lines[1].sikaBefore.toFixed(2)).toBe('1000.00');
    expect(summary.lines[1].sikaAfter.toFixed(2)).toBe('500.00');
    expect(summary.lines[1].isPoolOverspend).toBe(false);
  });

  it('mengekstrak pajak pada mode INCLUDE_TAX tanpa menambah nilai akhir', () => {
    const summary = calculatePoSummary({
      lines: [line({ qty: '1', price: '1110' })],
      headerDiscounts: [],
      taxMode: 'INCLUDE_TAX',
      taxPercent: '11',
      budgetPool: '0',
    });

    expect(summary.taxAmount.toFixed(2)).toBe('110.00');
    expect(summary.purchaseAmountNet.toFixed(2)).toBe('1110.00');
  });

  it('tidak menambah pajak pada mode NON_TAX', () => {
    const summary = calculatePoSummary({
      lines,
      headerDiscounts: [],
      taxMode: 'NON_TAX',
      taxPercent: '11',
      budgetPool: '0',
    });

    expect(summary.taxAmount.toFixed(2)).toBe('0.00');
    expect(summary.purchaseAmountNet.toFixed(2)).toBe('2500.00');
  });

  it('menandai baris ketika saldo budget pool menjadi minus', () => {
    const summary = calculatePoSummary({
      lines: [
        line({ qty: '1', price: '400', budgetPrice: '500' }),
        line({ qty: '1', price: '900', budgetPrice: '800' }),
      ],
      headerDiscounts: [],
      taxMode: 'NON_TAX',
      taxPercent: '0',
      budgetPool: '1000',
    });

    expect(summary.lines[0].isPoolOverspend).toBe(false);
    expect(summary.lines[1].isPoolOverspend).toBe(true);
    expect(summary.lines[1].sikaAfter.toFixed(2)).toBe('-300.00');
    expect(summary.budgetRemaining.toFixed(2)).toBe('-300.00');
    expect(summary.overBudgetLineCount).toBe(1);
  });

  it('membatasi diskon header agar nilai PO tidak negatif', () => {
    const summary = calculatePoSummary({
      lines,
      headerDiscounts: [{ type: 'AMOUNT', value: '999999' }],
      taxMode: 'NON_TAX',
      taxPercent: '0',
      budgetPool: '0',
    });

    expect(summary.headerDiscountAmount.toFixed(2)).toBe('2500.00');
    expect(summary.netBeforeTax.toFixed(2)).toBe('0.00');
  });
});
