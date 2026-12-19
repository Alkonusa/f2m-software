import { describe, expect, it } from 'vitest';

import {
  aggregateBudgetVsPo,
  aggregateSplitPoGroups,
  splitPurchaseOrder,
} from '../poSplitter';
import { expectMoney, expectPercent } from './testUtils';

describe('poSplitter.splitPurchaseOrder', () => {
  it('memecah PO 1 miliar dengan DP 20%', () => {
    const result = splitPurchaseOrder({ poValue: '1000000000', dpPercentage: 20 });

    expectMoney(result.dpAmount, '200000000.00');
    expectMoney(result.settlementAmount, '800000000.00');
    expectMoney(result.dpAmount.plus(result.settlementAmount), '1000000000.00');
  });

  it('menyerap selisih pembulatan ke pelunasan (bukan ke DP)', () => {
    const result = splitPurchaseOrder({ poValue: '1000000.01', dpPercentage: '33.33' });

    expectMoney(result.dpAmount, '333300.00');
    expectMoney(result.settlementAmount, '666700.01');
    expect(result.dpAmount.plus(result.settlementAmount).equals(result.poValue)).toBe(true);
  });

  it('menangani pembulatan HALF_UP pada sen', () => {
    const result = splitPurchaseOrder({ poValue: '0.01', dpPercentage: 50 });

    expectMoney(result.dpAmount, '0.01');
    expectMoney(result.settlementAmount, '0.00');
    expectMoney(result.dpAmount.plus(result.settlementAmount), '0.01');
  });

  it('mendukung DP 0% (seluruhnya pelunasan)', () => {
    const result = splitPurchaseOrder({ poValue: '123456789.87', dpPercentage: 0 });

    expectMoney(result.dpAmount, '0.00');
    expectMoney(result.settlementAmount, '123456789.87');
  });

  it('mendukung DP 100% (tanpa pelunasan)', () => {
    const result = splitPurchaseOrder({ poValue: '123456789.87', dpPercentage: 100 });

    expectMoney(result.dpAmount, '123456789.87');
    expectMoney(result.settlementAmount, '0.00');
  });

  it('presisi miliaran Rupiah tanpa kehilangan sen', () => {
    const result = splitPurchaseOrder({ poValue: '68376899600', dpPercentage: 20 });

    expectMoney(result.dpAmount, '13675379920.00');
    expectMoney(result.settlementAmount, '54701519680.00');
    expectMoney(result.dpAmount.plus(result.settlementAmount), '68376899600.00');
  });

  it('menolak PO negatif dan DP di luar 0–100%', () => {
    expect(() => splitPurchaseOrder({ poValue: '-1', dpPercentage: 20 })).toThrow(RangeError);
    expect(() => splitPurchaseOrder({ poValue: '100', dpPercentage: -1 })).toThrow(RangeError);
    expect(() => splitPurchaseOrder({ poValue: '100', dpPercentage: 100.01 })).toThrow(RangeError);
  });
});

describe('poSplitter.aggregateBudgetVsPo (Multi-PO / Split PO)', () => {
  it('membandingkan SUM(poValue) terhadap PB yang dihitung satu kali', () => {
    const result = aggregateBudgetVsPo({
      pbBudgetValue: '5000000000',
      purchaseOrders: [
        { poValue: '1500000000', isForecast: true },
        { poValue: '2000000000', isForecast: false },
        { poValue: '500000000', isForecast: true },
      ],
    });

    expectMoney(result.pbBudgetValue, '5000000000.00');
    expectMoney(result.totalPoValue, '4000000000.00');
    expectMoney(result.forecastPoValue, '2000000000.00');
    expectMoney(result.actualPoValue, '2000000000.00');
    expectMoney(result.variance, '1000000000.00');
    expectPercent(result.variancePercentage, '20.0000');
    expect(result.isOverBudget).toBe(false);
    expect(result.isFullyAllocated).toBe(false);
    expect(result.poCount).toBe(3);
    expect(result.actualPoCount).toBe(1);
    expect(result.forecastPoCount).toBe(2);
  });

  it('mendeteksi alokasi penuh (variance = 0) dan over budget', () => {
    const full = aggregateBudgetVsPo({
      pbBudgetValue: '3000000000',
      purchaseOrders: [
        { poValue: '1000000000' },
        { poValue: '1000000000' },
        { poValue: '1000000000' },
      ],
    });

    expectMoney(full.variance, '0.00');
    expect(full.isFullyAllocated).toBe(true);
    expect(full.isOverBudget).toBe(false);

    const over = aggregateBudgetVsPo({
      pbBudgetValue: '2000000000',
      purchaseOrders: [{ poValue: '2500000000' }],
    });

    expectMoney(over.variance, '-500000000.00');
    expectPercent(over.variancePercentage, '-25.0000');
    expect(over.isOverBudget).toBe(true);
  });

  it('menjumlahkan DP dan pelunasan seluruh PO secara konsisten', () => {
    const result = aggregateBudgetVsPo({
      pbBudgetValue: '1000000000',
      purchaseOrders: [
        { poValue: '600000000', dpPercentage: 30 },
        { poValue: '400000000', dpPercentage: 30 },
      ],
    });

    expectMoney(result.totalDpAmount, '300000000.00');
    expectMoney(result.totalSettlementAmount, '700000000.00');
    expectMoney(result.totalDpAmount.plus(result.totalSettlementAmount), result.totalPoValue.toFixed(2));
  });

  it('mengembalikan variancePercentage null saat PB nol', () => {
    const result = aggregateBudgetVsPo({
      pbBudgetValue: 0,
      purchaseOrders: [{ poValue: '100000' }],
    });

    expect(result.variancePercentage).toBeNull();
    expect(result.isOverBudget).toBe(true);
  });
});

describe('poSplitter.aggregateSplitPoGroups', () => {
  it('tidak menggandakan PB saat satu PB dipecah menjadi banyak PO', () => {
    const result = aggregateSplitPoGroups([
      { budgetItemId: 'PB-001', pbBudgetValue: '2000000000', poValue: '700000000', isForecast: true },
      { budgetItemId: 'PB-001', pbBudgetValue: '2000000000', poValue: '300000000', isForecast: false },
      { budgetItemId: 'PB-002', pbBudgetValue: '500000000', poValue: '500000000', isForecast: false },
    ]);

    expect(result.groups).toHaveLength(2);

    const first = result.groups[0];
    expect(first.budgetItemId).toBe('PB-001');
    expectMoney(first.pbBudgetValue, '2000000000.00');
    expectMoney(first.totalPoValue, '1000000000.00');
    expectMoney(first.variance, '1000000000.00');
    expect(first.poCount).toBe(2);
    expect(first.actualPoCount).toBe(1);
    expect(first.forecastPoCount).toBe(1);

    expectMoney(result.totals.totalPbBudgetValue, '2500000000.00');
    expectMoney(result.totals.totalPoValue, '1500000000.00');
    expectMoney(result.totals.totalVariance, '1000000000.00');
    expect(result.totals.budgetItemCount).toBe(2);
    expect(result.totals.poCount).toBe(3);
    expect(result.totals.overBudgetItemCount).toBe(0);
    expect(result.totals.missingPbItemCount).toBe(0);
  });

  it('menghitung PB sekali meskipun nilai PB berulang pada setiap baris PO', () => {
    const rows = Array.from({ length: 5 }, (_, index) => ({
      budgetItemId: 'PB-X',
      pbBudgetValue: '1000000000',
      poValue: '200000000',
      isForecast: index < 3,
    }));

    const result = aggregateSplitPoGroups(rows);

    expectMoney(result.groups[0].pbBudgetValue, '1000000000.00');
    expectMoney(result.totals.totalPbBudgetValue, '1000000000.00');
    expectMoney(result.totals.totalPoValue, '1000000000.00');
    expect(result.groups[0].isFullyAllocated).toBe(true);
  });

  it('menolak nilai PB yang saling bertentangan dalam satu item anggaran', () => {
    expect(() =>
      aggregateSplitPoGroups([
        { budgetItemId: 'PB-001', pbBudgetValue: '1000000000', poValue: '500000000' },
        { budgetItemId: 'PB-001', pbBudgetValue: '1100000000', poValue: '500000000' },
      ]),
    ).toThrow(RangeError);
  });

  it('menandai item tanpa PB dan menghitung variance negatif', () => {
    const result = aggregateSplitPoGroups([
      { budgetItemId: 'PB-TANPA-ANGGARAN', poValue: '250000000' },
    ]);

    expect(result.groups[0].isPbMissing).toBe(true);
    expectMoney(result.groups[0].pbBudgetValue, '0.00');
    expectMoney(result.groups[0].variance, '-250000000.00');
    expect(result.totals.missingPbItemCount).toBe(1);
    expect(result.totals.overBudgetItemCount).toBe(1);
  });

  it('mengembalikan hasil kosong untuk daftar kosong', () => {
    const result = aggregateSplitPoGroups([]);

    expect(result.groups).toEqual([]);
    expectMoney(result.totals.totalPbBudgetValue, '0.00');
    expectMoney(result.totals.totalPoValue, '0.00');
    expect(result.totals.poCount).toBe(0);
  });
});

