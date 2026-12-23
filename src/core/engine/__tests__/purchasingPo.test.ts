import { describe, expect, it } from 'vitest';

import {
  calculatePurchasingHeaderTotals,
  calculatePurchasingLine,
  calculatePurchasingTotal,
  fpbRemainingQty,
  isQtyWithinFpb,
} from '../purchasingPo';

describe('calculatePurchasingLine', () => {
  it('menghitung total baris setelah diskon', () => {
    const totals = calculatePurchasingLine({ qty: '10', unitPrice: '185000', discountAmount: '50000' });

    expect(totals.gross.toFixed(2)).toBe('1850000.00');
    expect(totals.lineTotal.toFixed(2)).toBe('1800000.00');
  });

  it('memberi peringatan harga untuk pool kontrak yang melebihi harga budget', () => {
    const totals = calculatePurchasingLine({
      qty: '2',
      unitPrice: '120000',
      budgetUnitPrice: '100000',
      budgetKind: 'KONTRAK',
    });

    expect(totals.budgetWarning).toBe('PRICE_OVER_BUDGET');
    expect(totals.priceVariance?.toFixed(2)).toBe('-40000.00');
  });

  it('tidak memberi peringatan untuk material addendum', () => {
    const totals = calculatePurchasingLine({
      qty: '2',
      unitPrice: '120000',
      budgetUnitPrice: '100000',
      budgetKind: 'ADDENDUM',
    });

    expect(totals.budgetWarning).toBeNull();
  });

  it('memberi peringatan qty untuk pool overbudget', () => {
    const totals = calculatePurchasingLine({
      qty: '2',
      unitPrice: '120000',
      budgetUnitPrice: '100000',
      budgetKind: 'OVERBUDGET',
    });

    expect(totals.budgetWarning).toBe('QTY_OVERBUDGET');
  });

  it('membatasi diskon agar tidak melebihi bruto', () => {
    const totals = calculatePurchasingLine({ qty: '1', unitPrice: '100', discountAmount: '999' });

    expect(totals.discountAmount.toFixed(2)).toBe('100.00');
    expect(totals.lineTotal.toFixed(2)).toBe('0.00');
  });
});

describe('calculatePurchasingTotal', () => {
  it('menjumlahkan seluruh baris', () => {
    const total = calculatePurchasingTotal([
      { qty: '2', unitPrice: '1000' },
      { qty: '1', unitPrice: '500', discountAmount: '100' },
    ]);

    expect(total.toFixed(2)).toBe('2400.00');
  });
});

describe('calculatePurchasingHeaderTotals', () => {
  it('menerapkan diskon header berurutan lalu pajak TAXABLE', () => {
    const totals = calculatePurchasingHeaderTotals({
      subtotal: '1000',
      discounts: [
        { type: 'PERCENTAGE', value: '10' },
        { type: 'AMOUNT', value: '100' },
      ],
      taxMode: 'TAXABLE',
      taxPercent: '11',
    });

    expect(totals.discountAmount.toFixed(2)).toBe('200.00');
    expect(totals.taxableBase.toFixed(2)).toBe('800.00');
    expect(totals.taxAmount.toFixed(2)).toBe('88.00');
    expect(totals.totalAmount.toFixed(2)).toBe('888.00');
  });

  it('mengekstrak pajak INCLUDE_TAX tanpa mengubah grand total', () => {
    const totals = calculatePurchasingHeaderTotals({
      subtotal: '1110',
      discounts: [],
      taxMode: 'INCLUDE_TAX',
      taxPercent: '11',
    });

    expect(totals.taxAmount.toFixed(2)).toBe('110.00');
    expect(totals.totalAmount.toFixed(2)).toBe('1110.00');
  });

  it('tidak menambah pajak pada NON_TAX', () => {
    const totals = calculatePurchasingHeaderTotals({
      subtotal: '1000',
      discounts: [],
      taxMode: 'NON_TAX',
      taxPercent: '11',
    });

    expect(totals.taxAmount.toFixed(2)).toBe('0.00');
    expect(totals.totalAmount.toFixed(2)).toBe('1000.00');
  });

  it('membatasi diskon header agar dasar pajak tidak negatif', () => {
    const totals = calculatePurchasingHeaderTotals({
      subtotal: '500',
      discounts: [{ type: 'AMOUNT', value: '9999' }],
      taxMode: 'TAXABLE',
      taxPercent: '11',
    });

    expect(totals.discountAmount.toFixed(2)).toBe('500.00');
    expect(totals.taxableBase.toFixed(2)).toBe('0.00');
    expect(totals.totalAmount.toFixed(2)).toBe('0.00');
  });
});

describe('validasi qty FPB', () => {
  it('menghitung sisa qty dan menolak qty melebihi sisa', () => {
    expect(fpbRemainingQty('10', '4').toFixed(4)).toBe('6.0000');
    expect(isQtyWithinFpb('6', '10', '4')).toBe(true);
    expect(isQtyWithinFpb('7', '10', '4')).toBe(false);
  });

  it('tidak menghasilkan sisa negatif', () => {
    expect(fpbRemainingQty('5', '8').toFixed(4)).toBe('0.0000');
  });
});
