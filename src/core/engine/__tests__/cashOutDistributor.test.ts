import { describe, expect, it } from 'vitest';

import {
  aggregateCashOutByPeriod,
  buildCashOutMatrix,
  distributeCashOut,
  rebalanceCashOutRows,
  sumCashOutRows,
} from '../cashOutDistributor';
import { formatIsoDate } from '../scheduler';
import { expectMoney } from './testUtils';

const baseInput = {
  purchaseOrderItemId: 'po-1',
  poValue: '1000000000',
  dpPercentage: 20,
  dpDueDate: '2026-04-25',
  settlementDueDate: '2026-06-17',
} as const;

describe('cashOutDistributor.distributeCashOut', () => {
  it('mendistribusikan DP dan Pelunasan ke periode integer yang tepat', () => {
    const result = distributeCashOut(baseInput);

    expect(result.rows).toHaveLength(2);

    const [dp, settlement] = result.rows;
    expect(dp.paymentType).toBe('DP');
    expect(dp.periodYear).toBe(2026);
    expect(dp.periodMonth).toBe(4);
    expect(formatIsoDate(dp.dueDate)).toBe('2026-04-25');
    expectMoney(dp.amount, '200000000.00');

    expect(settlement.paymentType).toBe('PELUNASAN');
    expect(settlement.periodYear).toBe(2026);
    expect(settlement.periodMonth).toBe(6);
    expect(formatIsoDate(settlement.dueDate)).toBe('2026-06-17');
    expectMoney(settlement.amount, '800000000.00');

    expectMoney(result.totalScheduledAmount, '1000000000.00');
    expectMoney(result.split.dpAmount.plus(result.split.settlementAmount), '1000000000.00');
  });

  it('menurunkan tanggal jatuh tempo dari MOS + lead-time bila tidak diberikan', () => {
    const result = distributeCashOut({
      poValue: '1000000000',
      dpPercentage: 20,
      mosTargetDate: '2026-05-20',
      productionLeadDays: 10,
      settlementTermDays: 30,
    });

    expect(formatIsoDate(result.rows[0].dueDate)).toBe('2026-04-25');
    expect(result.rows[0].periodYear).toBe(2026);
    expect(result.rows[0].periodMonth).toBe(4);

    expect(formatIsoDate(result.rows[1].dueDate)).toBe('2026-06-17');
    expect(result.rows[1].periodYear).toBe(2026);
    expect(result.rows[1].periodMonth).toBe(6);

    expect(formatIsoDate(result.milestones.giroDate)).toBe('2026-05-18');
  });

  it('menurunkan pelunasan dari giro + tempo tanpa MOS', () => {
    const result = distributeCashOut({
      poValue: '500000000',
      dpPercentage: 20,
      giroDate: '2026-07-01',
      settlementTermDays: 45,
    });

    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].dueDate).toBeNull();
    expect(result.rows[0].periodYear).toBeNull();
    expect(formatIsoDate(result.rows[1].dueDate)).toBe('2026-08-15');
    expect(result.rows[1].periodYear).toBe(2026);
    expect(result.rows[1].periodMonth).toBe(8);
  });

  it('tidak membuat baris DP saat DP 0% dan tidak membuat pelunasan saat DP 100%', () => {
    const noDp = distributeCashOut({ ...baseInput, dpPercentage: 0 });
    expect(noDp.rows).toHaveLength(1);
    expect(noDp.rows[0].paymentType).toBe('PELUNASAN');
    expectMoney(noDp.rows[0].amount, '1000000000.00');

    const fullDp = distributeCashOut({ ...baseInput, dpPercentage: 100 });
    expect(fullDp.rows).toHaveLength(1);
    expect(fullDp.rows[0].paymentType).toBe('DP');
    expectMoney(fullDp.rows[0].amount, '1000000000.00');
  });

  it('mengembalikan baris tanpa periode bila tanggal belum tersedia', () => {
    const result = distributeCashOut({ poValue: '1000000000', dpPercentage: 20 });

    expect(result.rows).toHaveLength(2);
    for (const row of result.rows) {
      expect(row.dueDate).toBeNull();
      expect(row.periodYear).toBeNull();
      expect(row.periodMonth).toBeNull();
    }

    const aggregation = aggregateCashOutByPeriod(result.rows);
    expect(aggregation.periods).toEqual([]);
    expectMoney(aggregation.unassignedAmount, '1000000000.00');
    expect(aggregation.unassignedCount).toBe(2);
  });

  it('mempertahankan presisi miliaran Rupiah dan rekonsiliasi terhadap poValue', () => {
    const result = distributeCashOut({
      ...baseInput,
      poValue: '68376899600',
      dpPercentage: 20,
    });

    expectMoney(sumCashOutRows(result.rows), '68376899600.00');
    expectMoney(result.rows[0].amount, '13675379920.00');
    expectMoney(result.rows[1].amount, '54701519680.00');
  });
});

describe('cashOutDistributor.aggregateCashOutByPeriod', () => {
  it('menggabungkan beberapa PO pada bulan yang sama', () => {
    const first = distributeCashOut({
      purchaseOrderItemId: 'po-1',
      poValue: '1000000000',
      dpPercentage: 20,
      dpDueDate: '2026-04-25',
      settlementDueDate: '2026-05-10',
    });
    const second = distributeCashOut({
      purchaseOrderItemId: 'po-2',
      poValue: '500000000',
      dpPercentage: 20,
      dpDueDate: '2026-04-15',
      settlementDueDate: '2026-05-20',
    });

    const aggregation = aggregateCashOutByPeriod([...first.rows, ...second.rows]);

    expect(aggregation.periods).toHaveLength(2);

    const april = aggregation.periods[0];
    expect(april.periodYear).toBe(2026);
    expect(april.periodMonth).toBe(4);
    expect(april.scheduleCount).toBe(2);
    expectMoney(april.totalAmount, '300000000.00');

    const may = aggregation.periods[1];
    expect(may.periodYear).toBe(2026);
    expect(may.periodMonth).toBe(5);
    expectMoney(may.totalAmount, '1200000000.00');

    expectMoney(aggregation.totalAmount, '1500000000.00');
    expectMoney(aggregation.unassignedAmount, '0.00');
  });

  it('mengurutkan periode lintas tahun', () => {
    const result = aggregateCashOutByPeriod([
      {
        purchaseOrderItemId: 'a',
        paymentType: 'DP',
        dueDate: new Date(2027, 0, 5),
        periodYear: 2027,
        periodMonth: 1,
        amount: distributeCashOut({ ...baseInput, poValue: '10', dpPercentage: 100 }).rows[0].amount,
      },
      {
        purchaseOrderItemId: 'b',
        paymentType: 'PELUNASAN',
        dueDate: new Date(2026, 11, 20),
        periodYear: 2026,
        periodMonth: 12,
        amount: distributeCashOut({ ...baseInput, poValue: '20', dpPercentage: 100 }).rows[0].amount,
      },
    ]);

    expect(result.periods.map((period) => `${period.periodYear}-${period.periodMonth}`)).toEqual([
      '2026-12',
      '2027-1',
    ]);
  });
});

describe('cashOutDistributor.buildCashOutMatrix', () => {
  it('mengisi bulan tanpa transaksi dengan nol pada rentang eksplisit', () => {
    const distribution = distributeCashOut(baseInput);

    const matrix = buildCashOutMatrix({
      rows: distribution.rows,
      startPeriod: { periodYear: 2026, periodMonth: 3 },
      endPeriod: { periodYear: 2026, periodMonth: 7 },
    });

    expect(matrix.months).toHaveLength(5);
    expect(matrix.months.map((month) => month.periodMonth)).toEqual([3, 4, 5, 6, 7]);
    expect(matrix.months.map((month) => month.totalAmount.toFixed(2))).toEqual([
      '0.00',
      '200000000.00',
      '0.00',
      '800000000.00',
      '0.00',
    ]);

    expectMoney(matrix.totalCashOut, '1000000000.00');
    expectMoney(matrix.unassignedAmount, '0.00');
  });

  it('menurunkan rentang dari data bila tidak diberikan', () => {
    const distribution = distributeCashOut(baseInput);
    const matrix = buildCashOutMatrix({ rows: distribution.rows });

    expect(matrix.months).toHaveLength(3);
    expect(matrix.months[0].periodMonth).toBe(4);
    expect(matrix.months[2].periodMonth).toBe(6);
  });

  it('mengembalikan matriks kosong tanpa data dan tanpa rentang', () => {
    const matrix = buildCashOutMatrix({ rows: [] });

    expect(matrix.months).toEqual([]);
    expectMoney(matrix.totalCashOut, '0.00');
    expect(matrix.startPeriod).toBeNull();
    expect(matrix.endPeriod).toBeNull();
  });
});

describe('cashOutDistributor.rebalanceCashOutRows', () => {
  it('menyerap selisih ke termin pelunasan terakhir', () => {
    const rows = distributeCashOut({
      poValue: '1000000.00',
      dpPercentage: '33.3333',
      dpDueDate: '2026-04-01',
      settlementDueDate: '2026-05-01',
    }).rows;

    expectMoney(rows[0].amount, '333333.00');
    expectMoney(rows[1].amount, '666667.00');

    const rebalanced = rebalanceCashOutRows(rows, '1000000.01');

    expectMoney(rebalanced.differenceAbsorbed, '0.01');
    expect(rebalanced.adjustedRowIndex).toBe(1);
    expectMoney(rebalanced.rows[0].amount, '333333.00');
    expectMoney(rebalanced.rows[1].amount, '666667.01');
    expectMoney(sumCashOutRows(rebalanced.rows), '1000000.01');
  });

  it('tidak mengubah baris bila total sudah seimbang', () => {
    const rows = distributeCashOut(baseInput).rows;
    const rebalanced = rebalanceCashOutRows(rows, '1000000000');

    expect(rebalanced.adjustedRowIndex).toBeNull();
    expectMoney(rebalanced.differenceAbsorbed, '0.00');
  });

  it('menolak rebalancing tanpa baris bila target bukan nol', () => {
    expect(() => rebalanceCashOutRows([], '1000')).toThrow(RangeError);

    const empty = rebalanceCashOutRows([], '0');
    expect(empty.rows).toEqual([]);
    expectMoney(empty.differenceAbsorbed, '0.00');
  });

  it('menolak penyerapan yang membuat nominal termin negatif', () => {
    const rows = distributeCashOut(baseInput).rows;
    expect(() => rebalanceCashOutRows(rows, '100000000')).toThrow(RangeError);
  });
});
