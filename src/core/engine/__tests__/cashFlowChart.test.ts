import { describe, expect, it } from 'vitest';

import { buildCashFlowChartSeries, buildCashFlowSeriesAmounts } from '../cashFlowChart';

describe('cashFlowChart.buildCashFlowChartSeries', () => {
  it('memetakan 4 seri per periode dari kontrak, termin, dan flag defisit', () => {
    const points = buildCashFlowChartSeries({
      months: [
        { periodYear: 2026, periodMonth: 1, isCumulativeDeficit: false },
        { periodYear: 2026, periodMonth: 2, isCumulativeDeficit: true },
        { periodYear: 2026, periodMonth: 3 },
      ],
      contracts: [
        {
          months: [
            {
              periodYear: 2026,
              periodMonth: 1,
              totalCashIn: '1000000.00',
              realizedCashIn: '250000.00',
            },
            { periodYear: 2026, periodMonth: 2, totalCashIn: '500000.00' },
          ],
        },
        {
          months: [
            {
              periodYear: 2026,
              periodMonth: 1,
              totalCashIn: '200000.00',
              realizedCashIn: '50000.00',
            },
          ],
        },
      ],
      items: [
        {
          periods: [
            {
              periodYear: 2026,
              periodMonth: 1,
              amount: '300000.00',
              termId: 'term-1',
              termStatus: 'LUNAS',
              isPaid: true,
            },
            {
              periodYear: 2026,
              periodMonth: 2,
              amount: '700000.00',
              termId: 'term-2',
              termStatus: 'BELUM_BAYAR',
              isPaid: false,
            },
          ],
        },
      ],
    });

    expect(points).toEqual([
      {
        periodYear: 2026,
        periodMonth: 1,
        cashInRencana: 1_200_000,
        cashInRealisasi: 300_000,
        cashOutRencana: 0,
        cashOutRealisasi: 300_000,
        isDeficit: false,
      },
      {
        periodYear: 2026,
        periodMonth: 2,
        cashInRencana: 500_000,
        cashInRealisasi: 0,
        cashOutRencana: 700_000,
        cashOutRealisasi: 0,
        isDeficit: true,
      },
      {
        periodYear: 2026,
        periodMonth: 3,
        cashInRencana: 0,
        cashInRealisasi: 0,
        cashOutRencana: 0,
        cashOutRealisasi: 0,
        isDeficit: false,
      },
    ]);
  });

  it('menghitung Cash Out per baris termin: DP LUNAS dan sisa pelunasan BELUM_BAYAR', () => {
    const points = buildCashFlowChartSeries({
      months: [
        { periodYear: 2026, periodMonth: 1 },
        { periodYear: 2026, periodMonth: 3 },
      ],
      items: [
        {
          periods: [
            {
              periodYear: 2026,
              periodMonth: 1,
              amount: '2000000.00',
              termId: 'term-dp',
              termStatus: 'LUNAS',
              isPaid: true,
            },
            {
              periodYear: 2026,
              periodMonth: 3,
              amount: '8000000.00',
              termId: 'term-pelunasan',
              termStatus: 'BELUM_BAYAR',
              isPaid: false,
            },
          ],
        },
      ],
    });

    expect(points[0]).toMatchObject({
      cashOutRencana: 0,
      cashOutRealisasi: 2_000_000,
    });
    expect(points[1]).toMatchObject({
      cashOutRencana: 8_000_000,
      cashOutRealisasi: 0,
    });
  });

  it('status termin selain LUNAS tetap masuk rencana walau isPaid menyesatkan', () => {
    const [point] = buildCashFlowChartSeries({
      months: [{ periodYear: 2026, periodMonth: 2 }],
      items: [
        {
          periods: [
            {
              periodYear: 2026,
              periodMonth: 2,
              amount: '1500000.00',
              termId: 'term-1',
              termStatus: 'BELUM_BAYAR',
              isPaid: true,
            },
          ],
        },
      ],
    });

    expect(point).toMatchObject({ cashOutRencana: 1_500_000, cashOutRealisasi: 0 });
  });

  it('fallback PO lama tanpa termin memakai isPaid jadwal MOS', () => {
    const points = buildCashFlowChartSeries({
      months: [
        { periodYear: 2026, periodMonth: 1 },
        { periodYear: 2026, periodMonth: 2 },
      ],
      items: [
        {
          periods: [
            { periodYear: 2026, periodMonth: 1, amount: '100000.00', isPaid: false },
            { periodYear: 2026, periodMonth: 2, amount: '200000.00', isPaid: true },
          ],
        },
      ],
    });

    expect(points[0]).toMatchObject({ cashOutRencana: 100_000, cashOutRealisasi: 0 });
    expect(points[1]).toMatchObject({ cashOutRencana: 0, cashOutRealisasi: 200_000 });
  });

  it('snapshot lama tanpa kontrak/item memakai total bulanan dan realisasi 0', () => {
    const [point] = buildCashFlowChartSeries({
      months: [
        {
          periodYear: 2026,
          periodMonth: 1,
          totalCashIn: '300000.00',
          totalCashOut: '100000.00',
          isCumulativeDeficit: true,
        },
      ],
      contracts: undefined,
      items: undefined,
    });

    expect(point).toEqual({
      periodYear: 2026,
      periodMonth: 1,
      cashInRencana: 300_000,
      cashInRealisasi: 0,
      cashOutRencana: 100_000,
      cashOutRealisasi: 0,
      isDeficit: true,
    });
  });

  it('nominal tidak valid menjadi 0 dan seluruh seri selalu number finite', () => {
    const points = buildCashFlowChartSeries({
      months: [{ periodYear: 2026, periodMonth: 1 }],
      contracts: [
        {
          months: [
            {
              periodYear: 2026,
              periodMonth: 1,
              totalCashIn: 'bukan-angka',
              realizedCashIn: 'Infinity',
            },
          ],
        },
      ],
      items: [
        {
          periods: [
            {
              periodYear: 2026,
              periodMonth: 1,
              amount: 'NaN',
              termId: 'term-1',
              termStatus: 'LUNAS',
            },
          ],
        },
      ],
    });

    expect(points[0]).toMatchObject({
      cashInRencana: 0,
      cashInRealisasi: 0,
      cashOutRencana: 0,
      cashOutRealisasi: 0,
    });

    for (const value of Object.values(points[0])) {
      if (typeof value === 'number') {
        expect(Number.isFinite(value)).toBe(true);
      }
    }
  });

  it('tidak menghasilkan field saldo kas akhir pada output agregasi', () => {
    const [point] = buildCashFlowChartSeries({
      months: [{ periodYear: 2026, periodMonth: 1 }],
    });

    expect(point).not.toHaveProperty('cumulativeBalance');
    expect(point).not.toHaveProperty('closingCashBalance');
    expect(point).not.toHaveProperty('saldoKasAkhir');
  });

  it('mengabaikan periode tidak valid tanpa melempar error', () => {
    const points = buildCashFlowChartSeries({
      months: [
        { periodYear: 2026, periodMonth: 1 },
        { periodYear: Number.NaN, periodMonth: 2 },
        { periodYear: 2026, periodMonth: 13 },
      ],
      items: [
        {
          periods: [
            { periodYear: 2026, periodMonth: 1, amount: '50000.00', isPaid: false },
            { periodYear: undefined, periodMonth: 1, amount: '999999.00', isPaid: false },
          ],
        },
      ],
    });

    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({ cashOutRencana: 50_000 });
  });
});

describe('cashFlowChart.buildCashFlowSeriesAmounts', () => {
  it('mengembalikan nominal Decimal per seri tanpa konversi ke number', () => {
    const amounts = buildCashFlowSeriesAmounts({
      months: [{ periodYear: 2026, periodMonth: 1 }],
      contracts: [
        {
          months: [
            {
              periodYear: 2026,
              periodMonth: 1,
              totalCashIn: '100.10',
              realizedCashIn: '50.05',
            },
          ],
        },
      ],
      items: [
        {
          periods: [
            {
              periodYear: 2026,
              periodMonth: 1,
              amount: '10.20',
              termId: 'term-1',
              termStatus: 'BELUM_BAYAR',
            },
            {
              periodYear: 2026,
              periodMonth: 1,
              amount: '5.05',
              termId: 'term-2',
              termStatus: 'LUNAS',
            },
          ],
        },
      ],
    });

    const serialize = (rows: typeof amounts.cashInRencana) =>
      rows.map((row) => [row.periodYear, row.periodMonth, row.amount.toFixed(2)]);

    expect(serialize(amounts.cashInRencana)).toEqual([[2026, 1, '100.10']]);
    expect(serialize(amounts.cashInRealisasi)).toEqual([[2026, 1, '50.05']]);
    expect(serialize(amounts.cashOutRencana)).toEqual([[2026, 1, '10.20']]);
    expect(serialize(amounts.cashOutRealisasi)).toEqual([[2026, 1, '5.05']]);
  });
});
