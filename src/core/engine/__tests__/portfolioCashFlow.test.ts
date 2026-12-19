import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';

import { buildPortfolioCashFlowMatrix } from '../portfolioCashFlow';

function money(value: Decimal): string {
  return value.toFixed(2);
}

describe('portfolioCashFlow.buildPortfolioCashFlowMatrix', () => {
  it('mengembalikan matriks kosong untuk input kosong', () => {
    const result = buildPortfolioCashFlowMatrix([]);

    expect(result.months).toEqual([]);
    expect(money(result.totals.cashInPlanned)).toBe('0.00');
    expect(money(result.totals.cashOutTotal)).toBe('0.00');
    expect(money(result.totals.closingBalanceProjected)).toBe('0.00');
    expect(money(result.totals.closingBalanceRealized)).toBe('0.00');
    expect(result.hasDeficitAlert).toBe(false);
    expect(result.firstDeficitPeriod).toBeNull();
  });

  it('menggabungkan banyak proyek per periode dan mengisi bulan kosong dengan 0', () => {
    const result = buildPortfolioCashFlowMatrix([
      {
        periodYear: 2026,
        periodMonth: 1,
        cashInPlanned: '1000.00',
        cashOutPlanned: '300.00',
        cashOutRealized: '100.00',
      },
      {
        periodYear: 2026,
        periodMonth: 1,
        cashInPlanned: '500.00',
        cashInRealized: '200.00',
        cashOutRealized: '50.00',
      },
      {
        periodYear: 2026,
        periodMonth: 3,
        cashInPlanned: '250.00',
        cashInRealized: '100.00',
      },
    ]);

    expect(result.months).toHaveLength(3);
    expect(result.months.map((month) => month.periodMonth)).toEqual([1, 2, 3]);

    const [january, february, march] = result.months;

    expect(money(january.cashInPlanned)).toBe('1500.00');
    expect(money(january.cashInRealized)).toBe('200.00');
    expect(money(january.cashOutPlanned)).toBe('300.00');
    expect(money(january.cashOutRealized)).toBe('150.00');
    expect(money(january.cashOutTotal)).toBe('450.00');
    expect(money(january.nettProjected)).toBe('1050.00');
    expect(money(january.nettRealized)).toBe('50.00');
    expect(money(january.cumulativeBalanceProjected)).toBe('1050.00');
    expect(money(january.cumulativeBalanceRealized)).toBe('50.00');

    expect(money(february.nettProjected)).toBe('0.00');
    expect(money(february.cumulativeBalanceProjected)).toBe('1050.00');
    expect(money(february.cumulativeBalanceRealized)).toBe('50.00');

    expect(money(march.cumulativeBalanceProjected)).toBe('1300.00');
    expect(money(march.cumulativeBalanceRealized)).toBe('150.00');

    expect(money(result.totals.cashInPlanned)).toBe('1750.00');
    expect(money(result.totals.cashInRealized)).toBe('300.00');
    expect(money(result.totals.cashOutPlanned)).toBe('300.00');
    expect(money(result.totals.cashOutRealized)).toBe('150.00');
    expect(money(result.totals.cashOutTotal)).toBe('450.00');
    expect(money(result.totals.nettProjected)).toBe('1300.00');
    expect(money(result.totals.nettRealized)).toBe('150.00');
    expect(money(result.totals.closingBalanceProjected)).toBe('1300.00');
    expect(money(result.totals.closingBalanceRealized)).toBe('150.00');
  });

  it('menjaga presisi desimal saat menjumlahkan banyak baris', () => {
    const result = buildPortfolioCashFlowMatrix([
      { periodYear: 2026, periodMonth: 1, cashInPlanned: '0.10' },
      { periodYear: 2026, periodMonth: 1, cashInPlanned: '0.20' },
      { periodYear: 2026, periodMonth: 1, cashOutRealized: '0.005' },
    ]);

    expect(money(result.totals.cashInPlanned)).toBe('0.30');
    expect(money(result.totals.cashOutRealized)).toBe('0.01');
    expect(money(result.totals.closingBalanceProjected)).toBe('0.29');
    expect(money(result.totals.closingBalanceRealized)).toBe('-0.01');
  });

  it('menandai defisit proyeksi dan realisasi secara terpisah', () => {
    const result = buildPortfolioCashFlowMatrix([
      { periodYear: 2026, periodMonth: 1, cashOutPlanned: '100.00', cashOutRealized: '20.00' },
      { periodYear: 2026, periodMonth: 2, cashInPlanned: '150.00', cashInRealized: '10.00' },
    ]);

    const [january, february] = result.months;

    expect(money(january.cumulativeBalanceProjected)).toBe('-120.00');
    expect(january.isCumulativeDeficit).toBe(true);
    expect(money(january.cumulativeBalanceRealized)).toBe('-20.00');
    expect(january.isRealizedDeficit).toBe(true);

    expect(money(february.cumulativeBalanceProjected)).toBe('30.00');
    expect(february.isCumulativeDeficit).toBe(false);
    expect(money(february.cumulativeBalanceRealized)).toBe('-10.00');
    expect(february.isRealizedDeficit).toBe(true);

    expect(result.hasDeficitAlert).toBe(true);
    expect(result.hasRealizedDeficit).toBe(true);
    expect(result.firstDeficitPeriod).toEqual({ periodYear: 2026, periodMonth: 1 });
    expect(result.firstRealizedDeficitPeriod).toEqual({ periodYear: 2026, periodMonth: 1 });
  });

  it('menolak periode tidak valid', () => {
    expect(() =>
      buildPortfolioCashFlowMatrix([{ periodYear: 2026, periodMonth: 13 }]),
    ).toThrow(RangeError);
  });
});
