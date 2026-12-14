import { describe, expect, it } from 'vitest';

import {
  calculateLiquidityMatrix,
  reconcileCashOut,
  reconcileCashOutBatch,
} from '../liquidityEngine';
import { expectMoney } from './testUtils';

describe('liquidityEngine.calculateLiquidityMatrix', () => {
  it('menghitung Nett Cash Flow dan saldo kumulatif berjalan', () => {
    const result = calculateLiquidityMatrix({
      openingBalance: '50000000',
      cashIn: [
        { periodYear: 2026, periodMonth: 1, amount: '100000000' },
        { periodYear: 2026, periodMonth: 2, amount: '200000000' },
      ],
      cashOut: [
        { periodYear: 2026, periodMonth: 1, amount: '150000000' },
        { periodYear: 2026, periodMonth: 2, amount: '50000000' },
      ],
    });

    expect(result.months).toHaveLength(2);

    const [january, february] = result.months;
    expectMoney(january.openingBalance, '50000000.00');
    expectMoney(january.nettCashFlow, '-50000000.00');
    expectMoney(january.cumulativeCashBalance, '0.00');
    expect(january.hasNegativeNett).toBe(true);
    expect(january.isCumulativeDeficit).toBe(false);

    expectMoney(february.openingBalance, '0.00');
    expectMoney(february.nettCashFlow, '150000000.00');
    expectMoney(february.cumulativeCashBalance, '150000000.00');

    expectMoney(result.totalCashIn, '300000000.00');
    expectMoney(result.totalCashOut, '200000000.00');
    expectMoney(result.totalNettCashFlow, '100000000.00');
    expectMoney(result.closingCashBalance, '150000000.00');
    expect(result.hasDeficitAlert).toBe(false);
    expect(result.hasNegativeNettMonth).toBe(true);
    expect(result.firstDeficitPeriod).toBeNull();
  });

  it('mengaktifkan hasDeficitAlert saat saldo kumulatif negatif', () => {
    const result = calculateLiquidityMatrix({
      cashIn: [{ periodYear: 2026, periodMonth: 2, amount: '50000000' }],
      cashOut: [{ periodYear: 2026, periodMonth: 1, amount: '100000000' }],
    });

    expect(result.hasDeficitAlert).toBe(true);
    expect(result.firstDeficitPeriod).toEqual({ periodYear: 2026, periodMonth: 1 });
    expect(result.deficitPeriods).toEqual([
      { periodYear: 2026, periodMonth: 1 },
      { periodYear: 2026, periodMonth: 2 },
    ]);
    expectMoney(result.months[0].cumulativeCashBalance, '-100000000.00');
    expectMoney(result.months[1].cumulativeCashBalance, '-50000000.00');
    expectMoney(result.closingCashBalance, '-50000000.00');
  });

  it('mengisi bulan kosong di antara transaksi dengan nilai nol', () => {
    const result = calculateLiquidityMatrix({
      cashIn: [{ periodYear: 2026, periodMonth: 1, amount: '100000000' }],
      cashOut: [{ periodYear: 2026, periodMonth: 3, amount: '100000000' }],
    });

    expect(result.months.map((month) => `${month.periodYear}-${month.periodMonth}`)).toEqual([
      '2026-1',
      '2026-2',
      '2026-3',
    ]);
    expectMoney(result.months[1].totalCashIn, '0.00');
    expectMoney(result.months[1].totalCashOut, '0.00');
    expectMoney(result.months[2].nettCashFlow, '-100000000.00');
    expectMoney(result.months[2].cumulativeCashBalance, '0.00');
    expect(result.hasDeficitAlert).toBe(false);
    expect(result.hasNegativeNettMonth).toBe(true);
  });

  it('menggabungkan transaksi duplikat dan mengurutkan lintas tahun', () => {
    const result = calculateLiquidityMatrix({
      openingBalance: '10000000',
      cashIn: [
        { periodYear: 2026, periodMonth: 12, amount: '100000000' },
        { periodYear: 2026, periodMonth: 12, amount: '50000000' },
      ],
      cashOut: [{ periodYear: 2026, periodMonth: 11, amount: '20000000' }],
    });

    expect(result.months.map((month) => month.periodMonth)).toEqual([11, 12]);
    expectMoney(result.months[0].totalCashOut, '20000000.00');
    expectMoney(result.months[0].cumulativeCashBalance, '-10000000.00');
    expectMoney(result.months[1].totalCashIn, '150000000.00');
    expectMoney(result.months[1].cumulativeCashBalance, '140000000.00');
    expectMoney(result.totalCashIn, '150000000.00');
    expectMoney(result.totalCashOut, '20000000.00');
  });

  it('mempertahankan presisi sen pada nilai miliaran Rupiah', () => {
    const result = calculateLiquidityMatrix({
      cashIn: [{ periodYear: 2026, periodMonth: 1, amount: '68376899600.01' }],
      cashOut: [{ periodYear: 2026, periodMonth: 1, amount: '13675379920.33' }],
    });

    expectMoney(result.months[0].nettCashFlow, '54701519679.68');
    expectMoney(result.months[0].cumulativeCashBalance, '54701519679.68');
    expectMoney(result.totalNettCashFlow, '54701519679.68');
  });

  it('menangani input kosong dan saldo awal negatif', () => {
    const empty = calculateLiquidityMatrix({ cashIn: [], cashOut: [] });

    expect(empty.months).toEqual([]);
    expectMoney(empty.closingCashBalance, '0.00');
    expect(empty.hasDeficitAlert).toBe(false);
    expect(empty.firstDeficitPeriod).toBeNull();

    const negativeOpening = calculateLiquidityMatrix({
      cashIn: [],
      cashOut: [],
      openingBalance: '-5000000',
    });

    expect(negativeOpening.hasDeficitAlert).toBe(true);
    expectMoney(negativeOpening.closingCashBalance, '-5000000.00');
  });
});

describe('liquidityEngine.reconcileCashOut', () => {
  it('menyatakan seimbang bila total jadwal sama persis dengan nilai PO', () => {
    const result = reconcileCashOut({
      purchaseOrderItemId: 'po-1',
      poValue: '1000000.01',
      schedules: [{ amount: '200000.00' }, { amount: '800000.01' }],
    });

    expectMoney(result.distributedTotal, '1000000.01');
    expectMoney(result.variance, '0.00');
    expect(result.isBalanced).toBe(true);
    expect(result.scheduleCount).toBe(2);
  });

  it('mendeteksi ketidakseimbangan seperti temuan audit CQ ≠ 0', () => {
    const result = reconcileCashOut({
      purchaseOrderItemId: 'po-fire-alarm',
      poValue: '756881000',
      schedules: [{ amount: '92547' }],
    });

    expectMoney(result.variance, '-756788453.00');
    expect(result.isBalanced).toBe(false);
  });

  it('menjumlahkan seluruh jadwal secara presisi pada nilai miliaran', () => {
    const result = reconcileCashOut({
      purchaseOrderItemId: 'po-besar',
      poValue: '68376899600',
      schedules: [
        { amount: '13675379920' },
        { amount: '27350759840' },
        { amount: '27350759840' },
      ],
    });

    expectMoney(result.distributedTotal, '68376899600.00');
    expectMoney(result.variance, '0.00');
    expect(result.isBalanced).toBe(true);
  });

  it('menolak poValue negatif', () => {
    expect(() => reconcileCashOut({ poValue: '-1', schedules: [] })).toThrow(RangeError);
  });
});

describe('liquidityEngine.reconcileCashOutBatch', () => {
  it('merangkum seluruh item dan menandai item yang tidak seimbang', () => {
    const result = reconcileCashOutBatch([
      {
        purchaseOrderItemId: 'po-1',
        poValue: '1000000000',
        schedules: [{ amount: '200000000' }, { amount: '800000000' }],
      },
      {
        purchaseOrderItemId: 'po-2',
        poValue: '500000000',
        schedules: [{ amount: '100000000' }],
      },
    ]);

    expect(result.items).toHaveLength(2);
    expectMoney(result.totalPoValue, '1500000000.00');
    expectMoney(result.totalDistributed, '1100000000.00');
    expectMoney(result.totalVariance, '-400000000.00');
    expect(result.isBalanced).toBe(false);
    expect(result.unbalancedCount).toBe(1);
    expect(result.unbalancedItemIds).toEqual(['po-2']);
  });

  it('menyatakan batch seimbang bila seluruh item variance = 0', () => {
    const result = reconcileCashOutBatch([
      { purchaseOrderItemId: 'po-1', poValue: '1000', schedules: [{ amount: '1000' }] },
      { purchaseOrderItemId: 'po-2', poValue: '2000', schedules: [{ amount: '2000' }] },
    ]);

    expect(result.isBalanced).toBe(true);
    expect(result.unbalancedCount).toBe(0);
    expect(result.unbalancedItemIds).toEqual([]);
    expectMoney(result.totalVariance, '0.00');
  });
});
