import { describe, expect, it } from 'vitest';

import {
  calculateContractCashIn,
  calculateContractCashInRealization,
  calculatePortfolioCashIn,
  calculateProgressDeltas,
  toCashInPeriodAmounts,
} from '../cashInCalculator';
import { calculateLiquidityMatrix } from '../liquidityEngine';
import { expectMoney, expectPercent } from './testUtils';

const MAIN_CONTRACT = {
  contractId: 'kontrak-utama',
  contractName: 'Kontrak Utama',
  contractValue: '68376899600',
  dpPaymentPeriod: { periodYear: 2026, periodMonth: 3 },
  progressPlans: [
    { periodYear: 2026, periodMonth: 3, cumulativeProgress: 20 },
    { periodYear: 2026, periodMonth: 4, cumulativeProgress: 50 },
    { periodYear: 2026, periodMonth: 5, cumulativeProgress: 100 },
  ],
} as const;

describe('cashInCalculator.calculateProgressDeltas', () => {
  it('menghitung delta dari progres kumulatif dan mengurutkan periode', () => {
    const deltas = calculateProgressDeltas([
      { periodYear: 2026, periodMonth: 2, cumulativeProgress: 40 },
      { periodYear: 2026, periodMonth: 1, cumulativeProgress: 10 },
      { periodYear: 2026, periodMonth: 3, cumulativeProgress: 100 },
    ]);

    expect(deltas).toHaveLength(3);
    expect(deltas[0].periodMonth).toBe(1);
    expectPercent(deltas[0].deltaProgress, '10.0000');
    expectPercent(deltas[1].deltaProgress, '30.0000');
    expectPercent(deltas[2].deltaProgress, '60.0000');
  });

  it('menolak periode duplikat, progres menurun, dan progres di luar 0–100', () => {
    expect(() =>
      calculateProgressDeltas([
        { periodYear: 2026, periodMonth: 1, cumulativeProgress: 10 },
        { periodYear: 2026, periodMonth: 1, cumulativeProgress: 20 },
      ]),
    ).toThrow(RangeError);

    expect(() =>
      calculateProgressDeltas([
        { periodYear: 2026, periodMonth: 1, cumulativeProgress: 50 },
        { periodYear: 2026, periodMonth: 2, cumulativeProgress: 40 },
      ]),
    ).toThrow(RangeError);

    expect(() =>
      calculateProgressDeltas([{ periodYear: 2026, periodMonth: 1, cumulativeProgress: 100.0001 }]),
    ).toThrow(RangeError);
  });
});

describe('cashInCalculator.calculateContractCashIn', () => {
  it('menghitung Cash In kontrak utama dengan DP 20% dan Retensi 5% default', () => {
    const result = calculateContractCashIn(MAIN_CONTRACT);

    expect(result.dpPercentage.toFixed(2)).toBe('20.00');
    expect(result.retentionPercentage.toFixed(2)).toBe('5.00');
    expect(result.months).toHaveLength(3);

    const [march, april, may] = result.months;

    expectPercent(march.deltaProgress, '20.0000');
    expectMoney(march.grossProgressAmount, '13675379920.00');
    expectMoney(march.dpRecoveryAmount, '2735075984.00');
    expectMoney(march.retentionAmount, '683768996.00');
    expectMoney(march.netProgressAmount, '10256534940.00');
    expectMoney(march.dpInitialAmount, '13675379920.00');
    expectMoney(march.totalCashIn, '23931914860.00');

    expectPercent(april.deltaProgress, '30.0000');
    expectMoney(april.grossProgressAmount, '20513069880.00');
    expectMoney(april.netProgressAmount, '15384802410.00');

    expectPercent(may.deltaProgress, '50.0000');
    expectMoney(may.grossProgressAmount, '34188449800.00');
    expectMoney(may.netProgressAmount, '25641337350.00');

    expectMoney(result.dpInitialTotal, '13675379920.00');
    expectMoney(result.totalGrossProgress, '68376899600.00');
    expectMoney(result.totalDpRecovery, '13675379920.00');
    expectMoney(result.totalRetention, '3418844980.00');
    expectMoney(result.totalNetProgress, '51282674700.00');
    expectMoney(result.totalCashIn, '64958054620.00');
  });

  it('menjaga identitas total: Cash In + Retensi = Nilai Kontrak', () => {
    const result = calculateContractCashIn(MAIN_CONTRACT);

    expectMoney(result.totalCashIn.plus(result.totalRetention), result.contractValue.toFixed(2));
    expectMoney(
      result.totalNetProgress.plus(result.totalDpRecovery).plus(result.totalRetention),
      result.totalGrossProgress.toFixed(2),
    );
  });

  it('menghitung DP awal pada bulan pembayaran DP dan menggabungkannya dengan termin progres', () => {
    const result = calculateContractCashIn({
      contractId: 'k',
      contractValue: '1000000000',
      dpPercentage: 20,
      retentionPercentage: 5,
      dpPaymentPeriod: { periodYear: 2026, periodMonth: 1 },
      progressPlans: [
        { periodYear: 2026, periodMonth: 1, cumulativeProgress: 10 },
        { periodYear: 2026, periodMonth: 2, cumulativeProgress: 100 },
      ],
    });

    const [january, february] = result.months;

    expectMoney(january.dpInitialAmount, '200000000.00');
    expectMoney(january.grossProgressAmount, '100000000.00');
    expectMoney(january.dpRecoveryAmount, '20000000.00');
    expectMoney(january.retentionAmount, '5000000.00');
    expectMoney(january.netProgressAmount, '75000000.00');
    expectMoney(january.totalCashIn, '275000000.00');

    expectMoney(february.totalCashIn, '675000000.00');
    expectMoney(result.totalCashIn, '950000000.00');
    expectMoney(result.totalRetention, '50000000.00');
  });

  it('melaporkan DP awal yang belum terjadwal bila dpPaymentPeriod kosong', () => {
    const result = calculateContractCashIn({
      ...MAIN_CONTRACT,
      dpPaymentPeriod: null,
    });

    expectMoney(result.pendingDpInitial, '13675379920.00');
    expectMoney(result.totalDpInitialScheduled, '0.00');
    expectMoney(result.totalCashIn, '51282674700.00');
    expect(result.months.every((month) => month.dpInitialAmount.isZero())).toBe(true);
  });

  it('tetap mencatat bulan DP meskipun progres bulan tersebut nol', () => {
    const result = calculateContractCashIn({
      contractId: 'k',
      contractValue: '1000000000',
      dpPaymentPeriod: { periodYear: 2026, periodMonth: 2 },
      progressPlans: [
        { periodYear: 2026, periodMonth: 1, cumulativeProgress: 0 },
        { periodYear: 2026, periodMonth: 3, cumulativeProgress: 100 },
      ],
    });

    expect(result.months.map((month) => month.periodMonth)).toEqual([1, 2, 3]);
    expectMoney(result.months[1].dpInitialAmount, '200000000.00');
    expectMoney(result.months[1].totalCashIn, '200000000.00');
    expectMoney(result.months[0].totalCashIn, '0.00');
  });

  it('mendukung persentase DP dan Retensi kustom', () => {
    const result = calculateContractCashIn({
      contractId: 'k',
      contractValue: '1000000000',
      dpPercentage: 10,
      retentionPercentage: 3,
      dpPaymentPeriod: { periodYear: 2026, periodMonth: 1 },
      progressPlans: [{ periodYear: 2026, periodMonth: 1, cumulativeProgress: 100 }],
    });

    expectMoney(result.months[0].grossProgressAmount, '1000000000.00');
    expectMoney(result.months[0].dpRecoveryAmount, '100000000.00');
    expectMoney(result.months[0].retentionAmount, '30000000.00');
    expectMoney(result.months[0].netProgressAmount, '870000000.00');
    expectMoney(result.months[0].totalCashIn, '970000000.00');
  });

  it('menjaga konsistensi pembulatan pada progres pecahan tanpa selisih sen', () => {
    const result = calculateContractCashIn({
      contractId: 'k',
      contractValue: '999999999.99',
      dpPercentage: '17.7777',
      retentionPercentage: '4.4444',
      dpPaymentPeriod: { periodYear: 2026, periodMonth: 1 },
      progressPlans: [
        { periodYear: 2026, periodMonth: 1, cumulativeProgress: '33.3333' },
        { periodYear: 2026, periodMonth: 2, cumulativeProgress: '66.6666' },
        { periodYear: 2026, periodMonth: 3, cumulativeProgress: 100 },
      ],
    });

    for (const month of result.months) {
      expectMoney(
        month.netProgressAmount.plus(month.dpRecoveryAmount).plus(month.retentionAmount),
        month.grossProgressAmount.toFixed(2),
      );
    }

    expectMoney(result.totalCashIn, result.totalNetProgress.plus(result.totalDpInitialScheduled).toFixed(2));
    expectMoney(
      result.totalNetProgress.plus(result.totalDpRecovery).plus(result.totalRetention),
      result.totalGrossProgress.toFixed(2),
    );
  });

  it('tidak menghasilkan netto negatif saat DP + Retensi mencapai 100%', () => {
    const result = calculateContractCashIn({
      contractId: 'k',
      contractValue: '1',
      dpPercentage: 50,
      retentionPercentage: 50,
      dpPaymentPeriod: { periodYear: 2026, periodMonth: 1 },
      progressPlans: [
        { periodYear: 2026, periodMonth: 1, cumulativeProgress: '33.3333' },
        { periodYear: 2026, periodMonth: 2, cumulativeProgress: '66.6667' },
        { periodYear: 2026, periodMonth: 3, cumulativeProgress: 100 },
      ],
    });

    for (const month of result.months) {
      expect(month.netProgressAmount.gte(0)).toBe(true);
      expect(month.retentionAmount.gte(0)).toBe(true);
      expectMoney(
        month.netProgressAmount.plus(month.dpRecoveryAmount).plus(month.retentionAmount),
        month.grossProgressAmount.toFixed(2),
      );
    }

    expect(result.totalNetProgress.gte(0)).toBe(true);
  });

  it('menolak input tidak valid', () => {
    expect(() =>
      calculateContractCashIn({ ...MAIN_CONTRACT, contractId: '' }),
    ).toThrow(TypeError);

    expect(() =>
      calculateContractCashIn({ ...MAIN_CONTRACT, contractValue: '-1' }),
    ).toThrow(RangeError);

    expect(() =>
      calculateContractCashIn({ ...MAIN_CONTRACT, dpPercentage: 96, retentionPercentage: 5 }),
    ).toThrow(RangeError);
  });
});

describe('cashInCalculator.calculatePortfolioCashIn', () => {
  it('menggabungkan kontrak utama dan addendum ke matriks bulanan', () => {
    const result = calculatePortfolioCashIn([
      {
        contractId: 'utama',
        contractName: 'Kontrak Utama',
        contractValue: '1000000000',
        dpPercentage: 20,
        retentionPercentage: 5,
        dpPaymentPeriod: { periodYear: 2026, periodMonth: 1 },
        progressPlans: [
          { periodYear: 2026, periodMonth: 1, cumulativeProgress: 50 },
          { periodYear: 2026, periodMonth: 2, cumulativeProgress: 100 },
        ],
      },
      {
        contractId: 'addendum-1',
        contractName: 'Addendum 1',
        contractValue: '200000000',
        dpPercentage: 10,
        retentionPercentage: 5,
        dpPaymentPeriod: { periodYear: 2026, periodMonth: 2 },
        progressPlans: [{ periodYear: 2026, periodMonth: 2, cumulativeProgress: 100 }],
      },
    ]);

    expect(result.contracts).toHaveLength(2);
    expect(result.months).toHaveLength(2);

    expectMoney(result.months[0].totalCashIn, '575000000.00');
    expectMoney(result.months[1].totalCashIn, '565000000.00');
    expectMoney(result.totalCashIn, '1140000000.00');
    expectMoney(result.totalRetention, '60000000.00');
    expectMoney(result.totalDpInitial, '220000000.00');

    expect(result.months[1].contracts).toHaveLength(2);
    expect(result.months[1].contracts.map((contract) => contract.contractId)).toEqual([
      'utama',
      'addendum-1',
    ]);
  });

  it('menghasilkan matriks kosong untuk portofolio kosong', () => {
    const result = calculatePortfolioCashIn([]);

    expect(result.contracts).toEqual([]);
    expect(result.months).toEqual([]);
    expectMoney(result.totalCashIn, '0.00');
    expectMoney(result.totalPendingDpInitial, '0.00');
  });

  it('dapat dikonsumsi langsung oleh liquidity engine', () => {
    const cashIn = calculatePortfolioCashIn([MAIN_CONTRACT]);
    const liquidity = calculateLiquidityMatrix({
      cashIn: toCashInPeriodAmounts(cashIn),
      cashOut: [
        { periodYear: 2026, periodMonth: 3, amount: '5000000000' },
        { periodYear: 2026, periodMonth: 4, amount: '10000000000' },
        { periodYear: 2026, periodMonth: 5, amount: '20000000000' },
      ],
      openingBalance: '1000000000',
    });

    expectMoney(liquidity.totalCashIn, '64958054620.00');
    expectMoney(liquidity.totalCashOut, '35000000000.00');
    expectMoney(liquidity.totalNettCashFlow, '29958054620.00');
    expectMoney(liquidity.closingCashBalance, '30958054620.00');
    expect(liquidity.hasDeficitAlert).toBe(false);
  });
});

describe('cashInCalculator.calculateContractCashInRealization', () => {
  it('memakai rumus neto progres yang sama tanpa DP awal', () => {
    const plan = calculateContractCashIn(MAIN_CONTRACT);
    const realization = calculateContractCashInRealization(MAIN_CONTRACT);

    expect(realization.months).toHaveLength(plan.months.length);
    expectMoney(realization.totalNetProgress, plan.totalNetProgress.toFixed(2));

    for (const [index, month] of realization.months.entries()) {
      expectMoney(month.netProgressAmount, plan.months[index].netProgressAmount.toFixed(2));
      expectMoney(
        month.netProgressAmount.plus(month.dpRecoveryAmount).plus(month.retentionAmount),
        month.grossProgressAmount.toFixed(2),
      );
    }
  });

  it('menghitung delta realisasi, potongan DP, retensi, dan neto', () => {
    const result = calculateContractCashInRealization({
      contractId: 'kontrak-1',
      contractValue: '1000000000',
      dpPercentage: 20,
      retentionPercentage: 5,
      dpPaymentPeriod: { periodYear: 2026, periodMonth: 1 },
      progressPlans: [
        { periodYear: 2026, periodMonth: 1, cumulativeProgress: 10 },
        { periodYear: 2026, periodMonth: 2, cumulativeProgress: 30 },
      ],
    });

    const [january, february] = result.months;

    expectPercent(january.deltaProgress, '10.0000');
    expectMoney(january.grossProgressAmount, '100000000.00');
    expectMoney(january.dpRecoveryAmount, '20000000.00');
    expectMoney(january.retentionAmount, '5000000.00');
    expectMoney(january.netProgressAmount, '75000000.00');

    expectPercent(february.deltaProgress, '20.0000');
    expectMoney(february.netProgressAmount, '150000000.00');
    expectMoney(result.totalNetProgress, '225000000.00');
  });

  it('tidak menambahkan bulan DP awal ke realisasi', () => {
    const plan = calculateContractCashIn({
      contractId: 'kontrak-1',
      contractValue: '1000000000',
      dpPaymentPeriod: { periodYear: 2026, periodMonth: 1 },
      progressPlans: [{ periodYear: 2026, periodMonth: 2, cumulativeProgress: 10 }],
    });
    const realization = calculateContractCashInRealization({
      contractId: 'kontrak-1',
      contractValue: '1000000000',
      dpPaymentPeriod: { periodYear: 2026, periodMonth: 1 },
      progressPlans: [{ periodYear: 2026, periodMonth: 2, cumulativeProgress: 10 }],
    });

    expect(plan.months.map((month) => month.periodMonth)).toEqual([1, 2]);
    expect(realization.months.map((month) => month.periodMonth)).toEqual([2]);
  });

  it('menolak progres realisasi yang menurun atau di luar 0–100', () => {
    expect(() =>
      calculateContractCashInRealization({
        contractId: 'kontrak-1',
        contractValue: '1000000000',
        progressPlans: [
          { periodYear: 2026, periodMonth: 1, cumulativeProgress: 50 },
          { periodYear: 2026, periodMonth: 2, cumulativeProgress: 40 },
        ],
      }),
    ).toThrow(RangeError);

    expect(() =>
      calculateContractCashInRealization({
        contractId: 'kontrak-1',
        contractValue: '1000000000',
        progressPlans: [{ periodYear: 2026, periodMonth: 1, cumulativeProgress: 100.0001 }],
      }),
    ).toThrow(RangeError);
  });
});
