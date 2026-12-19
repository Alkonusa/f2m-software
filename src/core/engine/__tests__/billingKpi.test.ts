import { describe, expect, it } from 'vitest';

import {
  buildBillingKpi,
  resolveBillingPeriodContext,
  resolveRealizationDeltaForPeriod,
} from '../billingKpi';

describe('billingKpi.buildBillingKpi', () => {
  it('menghitung 4 KPI, overdue, ringkasan kontrak, dan matriks 6 baris', () => {
    const result = buildBillingKpi({
      months: [
        { periodYear: 2026, periodMonth: 1 },
        { periodYear: 2026, periodMonth: 2 },
        { periodYear: 2026, periodMonth: 3 },
      ],
      contracts: [
        {
          contractId: 'c1',
          months: [
            {
              periodYear: 2026,
              periodMonth: 1,
              totalCashIn: '1000000.00',
              realizedCashIn: '400000.00',
            },
            {
              periodYear: 2026,
              periodMonth: 2,
              totalCashIn: '500000.00',
              realizedCashIn: '300000.00',
            },
            {
              periodYear: 2026,
              periodMonth: 3,
              totalCashIn: '250000.00',
              realizedCashIn: '100000.00',
            },
          ],
        },
      ],
      billings: [
        {
          id: 'b1',
          contractId: 'c1',
          status: 'DIAJUKAN',
          submittedDate: '2026-01-15',
          dueDate: '2026-02-14',
          amountNetto: '300000.00',
        },
        {
          id: 'b2',
          contractId: 'c1',
          status: 'LUNAS',
          submittedDate: '2026-01-10',
          dueDate: '2026-02-09',
          paidDate: '2026-02-09',
          amountNetto: '100000.00',
        },
        {
          id: 'b3',
          contractId: 'c1',
          status: 'DRAFT',
          submittedDate: '2026-02-01',
          amountNetto: '50000.00',
        },
        {
          id: 'b4',
          contractId: 'c1',
          status: 'DIAJUKAN',
          submittedDate: '2026-02-10',
          dueDate: '2026-03-12',
          amountNetto: '200000.00',
        },
      ],
      today: '2026-03-01',
    });

    expect(result.totalRealizedCashIn.toFixed(2)).toBe('800000.00');
    expect(result.totalSubmitted.toFixed(2)).toBe('600000.00');
    expect(result.totalPaid.toFixed(2)).toBe('100000.00');
    expect(result.unbilledAmount.toFixed(2)).toBe('200000.00');
    expect(result.billingRate.toFixed(4)).toBe('0.7500');
    expect(result.collectionRate.toFixed(4)).toBe('0.1667');
    expect(result.avgDsoDays).toBe(30);
    expect(result.overdueCount).toBe(1);
    expect(result.overdueAmount.toFixed(2)).toBe('300000.00');

    expect(result.contracts).toHaveLength(1);
    expect(result.contracts[0].contractId).toBe('c1');
    expect(result.contracts[0].realizedCashIn.toFixed(2)).toBe('800000.00');
    expect(result.contracts[0].submitted.toFixed(2)).toBe('600000.00');
    expect(result.contracts[0].paid.toFixed(2)).toBe('100000.00');
    expect(result.contracts[0].unbilled.toFixed(2)).toBe('200000.00');

    expect(result.matrix).toEqual([
      {
        periodYear: 2026,
        periodMonth: 1,
        rencanaTagihan: 1_000_000,
        siapTagih: 400_000,
        diajukan: 400_000,
        cair: 0,
        unbilledWork: 0,
        outstandingTagihan: 400_000,
      },
      {
        periodYear: 2026,
        periodMonth: 2,
        rencanaTagihan: 500_000,
        siapTagih: 300_000,
        diajukan: 200_000,
        cair: 100_000,
        unbilledWork: 100_000,
        outstandingTagihan: 500_000,
      },
      {
        periodYear: 2026,
        periodMonth: 3,
        rencanaTagihan: 250_000,
        siapTagih: 100_000,
        diajukan: 0,
        cair: 0,
        unbilledWork: 200_000,
        outstandingTagihan: 500_000,
      },
    ]);
  });

  it('mengembalikan rate 0 saat pembagi 0', () => {
    const result = buildBillingKpi({
      months: [{ periodYear: 2026, periodMonth: 1 }],
      contracts: [],
      billings: [],
    });

    expect(result.billingRate.toFixed(2)).toBe('0.00');
    expect(result.collectionRate.toFixed(2)).toBe('0.00');
    expect(result.avgDsoDays).toBe(0);
    expect(result.unbilledAmount.toFixed(2)).toBe('0.00');
    expect(result.overdueCount).toBe(0);
  });

  it('tidak melempar error untuk nominal/tanggal tidak valid', () => {
    const result = buildBillingKpi({
      months: [{ periodYear: 2026, periodMonth: 1 }],
      contracts: [
        {
          contractId: 'c1',
          months: [
            {
              periodYear: 2026,
              periodMonth: 1,
              totalCashIn: 'x',
              realizedCashIn: 'Infinity',
            },
          ],
        },
      ],
      billings: [
        {
          contractId: 'c1',
          status: 'LUNAS',
          submittedDate: 'bukan-tanggal',
          dueDate: null,
          paidDate: 'bukan-tanggal',
          amountNetto: 'NaN',
        },
      ],
    });

    expect(result.totalRealizedCashIn.toFixed(2)).toBe('0.00');
    expect(result.totalSubmitted.toFixed(2)).toBe('0.00');
    expect(result.totalPaid.toFixed(2)).toBe('0.00');
    expect(Number.isFinite(result.billingRate.toNumber())).toBe(true);
    expect(result.matrix).toHaveLength(1);
  });

  it('menghitung konteks periode tagihan: realisasi, sudah ditagih, sisa %, dan netto', () => {
    const context = resolveBillingPeriodContext({
      contractValue: '1000000000',
      dpPercentage: 20,
      retentionPercentage: 5,
      realizationProgress: '30',
      billedProgress: '10',
    });

    expect(context.realizationProgress.toFixed(2)).toBe('30.00');
    expect(context.billedProgress.toFixed(2)).toBe('10.00');
    expect(context.remainingProgress.toFixed(2)).toBe('20.00');
    expect(context.remainingNetto.toFixed(2)).toBe('150000000.00');
  });

  it('membatasi sisa siap tagih minimal 0 dan menangani realisasi kosong', () => {
    const overBilled = resolveBillingPeriodContext({
      contractValue: '1000000000',
      realizationProgress: '10',
      billedProgress: '25',
    });

    expect(overBilled.remainingProgress.toFixed(2)).toBe('0.00');
    expect(overBilled.remainingNetto.toFixed(2)).toBe('0.00');

    const empty = resolveBillingPeriodContext({ contractValue: '1000000000' });

    expect(empty.realizationProgress.toFixed(2)).toBe('0.00');
    expect(empty.remainingProgress.toFixed(2)).toBe('0.00');
  });
});

describe('billingKpi.resolveRealizationDeltaForPeriod', () => {
  it('memakai delta periode, bukan kumulatif: Mar 6% lalu Apr 10% → Apr 4%', () => {
    const months = [
      { periodYear: 2026, periodMonth: 3, cumulativeProgress: '6.00' },
      { periodYear: 2026, periodMonth: 4, cumulativeProgress: '10.00' },
    ];

    expect(
      resolveRealizationDeltaForPeriod(months, { periodYear: 2026, periodMonth: 4 }).toFixed(2),
    ).toBe('4.00');
    expect(
      resolveRealizationDeltaForPeriod(months, { periodYear: 2026, periodMonth: 3 }).toFixed(2),
    ).toBe('6.00');
  });

  it('memakai kumulatif terakhir sebelum periode meski ada bulan kosong', () => {
    const months = [
      { periodYear: 2026, periodMonth: 1, cumulativeProgress: '2.00' },
      { periodYear: 2026, periodMonth: 4, cumulativeProgress: '10.00' },
    ];

    expect(
      resolveRealizationDeltaForPeriod(months, { periodYear: 2026, periodMonth: 4 }).toFixed(2),
    ).toBe('8.00');
  });

  it('mengembalikan 0 untuk periode tanpa baris realisasi dan data menurun', () => {
    const months = [
      { periodYear: 2026, periodMonth: 3, cumulativeProgress: '6.00' },
      { periodYear: 2026, periodMonth: 4, cumulativeProgress: '10.00' },
    ];

    expect(
      resolveRealizationDeltaForPeriod(months, { periodYear: 2026, periodMonth: 5 }).toFixed(2),
    ).toBe('0.00');
    expect(
      resolveRealizationDeltaForPeriod(
        [
          { periodYear: 2026, periodMonth: 3, cumulativeProgress: '6.00' },
          { periodYear: 2026, periodMonth: 4, cumulativeProgress: '4.00' },
        ],
        { periodYear: 2026, periodMonth: 4 },
      ).toFixed(2),
    ).toBe('0.00');
    expect(resolveRealizationDeltaForPeriod(null, { periodYear: 2026, periodMonth: 4 }).toFixed(2)).toBe('0.00');
  });

  it('mendukung tagihan parsial: delta 6% ditagih 4% menyisakan 2%', () => {
    const context = resolveBillingPeriodContext({
      contractValue: '1000000000',
      dpPercentage: 20,
      retentionPercentage: 5,
      realizationProgress: '6',
      billedProgress: '4',
    });

    expect(context.remainingProgress.toFixed(2)).toBe('2.00');
    expect(context.remainingNetto.toFixed(2)).toBe('15000000.00');
  });

  it('tidak mengurangi delta Apr dengan tagihan Mar', () => {
    const months = [
      { periodYear: 2026, periodMonth: 3, cumulativeProgress: '6.00' },
      { periodYear: 2026, periodMonth: 4, cumulativeProgress: '10.00' },
    ];
    const delta = resolveRealizationDeltaForPeriod(months, {
      periodYear: 2026,
      periodMonth: 4,
    });
    const context = resolveBillingPeriodContext({
      contractValue: '1000000000',
      dpPercentage: 20,
      retentionPercentage: 5,
      realizationProgress: delta,
      billedProgress: '0',
    });

    expect(context.remainingProgress.toFixed(2)).toBe('4.00');
    expect(context.remainingNetto.toFixed(2)).toBe('30000000.00');
  });
});
