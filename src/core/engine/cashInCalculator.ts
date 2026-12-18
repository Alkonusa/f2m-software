import type Decimal from 'decimal.js';

import {
  assertPercentageRange,
  HUNDRED,
  roundMoney,
  roundPercent,
  toDecimal,
  ZERO,
  type NumericInput,
} from './decimal';
import {
  assertPeriod,
  comparePeriod,
  periodKey,
  type Period,
} from './period';

export const DEFAULT_CONTRACT_DP_PERCENTAGE = '20';
export const DEFAULT_CONTRACT_RETENTION_PERCENTAGE = '5';

export interface ProgressPlanInput extends Period {
  /** Progres kumulatif rencana (0–100). */
  cumulativeProgress: NumericInput;
}

export interface ProgressDeltaRow extends Period {
  cumulativeProgress: Decimal;
  deltaProgress: Decimal;
}

export interface ContractCashInConfig {
  contractId: string;
  contractName?: string;
  contractValue: NumericInput;
  dpPercentage?: NumericInput | null;
  retentionPercentage?: NumericInput | null;
  /** Bulan penerimaan DP awal kontrak/addendum. */
  dpPaymentPeriod?: Period | null;
  progressPlans: readonly ProgressPlanInput[];
}

export interface ContractCashInMonth extends Period {
  cumulativeProgress: Decimal | null;
  deltaProgress: Decimal;
  grossProgressAmount: Decimal;
  dpRecoveryAmount: Decimal;
  retentionAmount: Decimal;
  netProgressAmount: Decimal;
  dpInitialAmount: Decimal;
  totalCashIn: Decimal;
}

export interface ContractCashInResult {
  contractId: string;
  contractName: string | null;
  contractValue: Decimal;
  dpPercentage: Decimal;
  retentionPercentage: Decimal;
  dpInitialTotal: Decimal;
  pendingDpInitial: Decimal;
  months: ContractCashInMonth[];
  totalGrossProgress: Decimal;
  totalDpRecovery: Decimal;
  totalRetention: Decimal;
  totalNetProgress: Decimal;
  totalDpInitialScheduled: Decimal;
  totalCashIn: Decimal;
}

export interface ContractCashInRealizationMonth extends Period {
  cumulativeProgress: Decimal;
  deltaProgress: Decimal;
  grossProgressAmount: Decimal;
  dpRecoveryAmount: Decimal;
  retentionAmount: Decimal;
  /** Cash In realisasi = neto progres (tanpa DP awal). */
  netProgressAmount: Decimal;
}

export interface ContractCashInRealizationResult {
  contractId: string;
  contractName: string | null;
  contractValue: Decimal;
  dpPercentage: Decimal;
  retentionPercentage: Decimal;
  months: ContractCashInRealizationMonth[];
  totalGrossProgress: Decimal;
  totalDpRecovery: Decimal;
  totalRetention: Decimal;
  totalNetProgress: Decimal;
}

function resolvePercentage(
  value: NumericInput | null | undefined,
  fallback: string,
  field: string,
): Decimal {
  return roundPercent(assertPercentageRange(value ?? fallback, field));
}

/**
 * Hitung delta progres kumulatif per bulan:
 * `deltaProgress = currentCumulative − prevCumulative` (bulan pertama: prev = 0).
 * Progres wajib monoton naik dan berada pada rentang 0–100.
 */
export function calculateProgressDeltas(plans: readonly ProgressPlanInput[]): ProgressDeltaRow[] {
  const seen = new Set<string>();

  const normalized = plans.map((plan) => {
    assertPeriod(plan, 'periode progres');
    const key = periodKey(plan);

    if (seen.has(key)) {
      throw new RangeError(`Periode progres ${key} duplikat untuk kontrak yang sama.`);
    }
    seen.add(key);

    return {
      periodYear: plan.periodYear,
      periodMonth: plan.periodMonth,
      cumulativeProgress: roundPercent(
        assertPercentageRange(plan.cumulativeProgress, `cumulativeProgress ${key}`),
      ),
    };
  });

  normalized.sort(comparePeriod);

  let previous = ZERO;
  const rows: ProgressDeltaRow[] = [];

  for (const plan of normalized) {
    if (plan.cumulativeProgress.lt(previous)) {
      throw new RangeError(
        `Progres kumulatif menurun pada ${periodKey(plan)}: ${plan.cumulativeProgress.toFixed(4)} < ${previous.toFixed(4)}.`,
      );
    }

    rows.push({
      periodYear: plan.periodYear,
      periodMonth: plan.periodMonth,
      cumulativeProgress: plan.cumulativeProgress,
      deltaProgress: plan.cumulativeProgress.minus(previous),
    });

    previous = plan.cumulativeProgress;
  }

  return rows;
}

export interface ProgressCashInAmount {
  grossProgressAmount: Decimal;
  dpRecoveryAmount: Decimal;
  retentionAmount: Decimal;
  netProgressAmount: Decimal;
}

/**
 * Hitung komponen Cash In untuk satu delta progres (%).
 * Rumus yang sama dipakai Rencana, Realisasi, dan form tagihan.
 */
export function calculateProgressCashInAmount(
  contractValue: NumericInput,
  dpPercentage: NumericInput | null | undefined,
  retentionPercentage: NumericInput | null | undefined,
  deltaProgress: NumericInput,
): ProgressCashInAmount {
  const value = roundMoney(contractValue, 'contractValue');

  if (value.isNegative()) {
    throw new RangeError('Nilai contractValue tidak boleh negatif.');
  }

  const dp = resolvePercentage(dpPercentage, DEFAULT_CONTRACT_DP_PERCENTAGE, 'dpPercentage');
  const retention = resolvePercentage(
    retentionPercentage,
    DEFAULT_CONTRACT_RETENTION_PERCENTAGE,
    'retentionPercentage',
  );

  if (dp.plus(retention).gt(HUNDRED)) {
    throw new RangeError('Total persentase DP dan Retensi tidak boleh melebihi 100%.');
  }

  const delta = roundPercent(assertPercentageRange(deltaProgress, 'deltaProgress'));
  const ratio = delta.div(HUNDRED);
  const contractValueWithDp = value.mul(dp).div(HUNDRED);
  const netProgressRatio = HUNDRED.minus(dp).minus(retention).div(HUNDRED);

  const grossProgressAmount = roundMoney(value.mul(ratio), 'grossProgressAmount');
  const dpRecoveryAmount = roundMoney(contractValueWithDp.mul(ratio), 'dpRecoveryAmount');
  const netProgressAmount = roundMoney(
    value.mul(ratio).mul(netProgressRatio),
    'netProgressAmount',
  );
  // Retensi menyerap sisa pembulatan agar gross = DP recovery + retensi + netto.
  const retentionAmount = grossProgressAmount.minus(dpRecoveryAmount).minus(netProgressAmount);

  return { grossProgressAmount, dpRecoveryAmount, retentionAmount, netProgressAmount };
}

interface ProgressAmountMonth extends Period, ProgressCashInAmount {
  cumulativeProgress: Decimal;
  deltaProgress: Decimal;
}

/**
 * Hitung nominal Cash In per bulan dari delta progres kumulatif.
 * Dipakai bersama oleh Rencana dan Realisasi agar rumus bruto, potongan DP,
 * retensi, dan neto selalu identik.
 */
function calculateProgressAmountMonths(
  contractValue: Decimal,
  dpPercentage: Decimal,
  retentionPercentage: Decimal,
  deltas: readonly ProgressDeltaRow[],
): ProgressAmountMonth[] {
  return deltas.map((delta) => ({
    periodYear: delta.periodYear,
    periodMonth: delta.periodMonth,
    cumulativeProgress: delta.cumulativeProgress,
    deltaProgress: delta.deltaProgress,
    ...calculateProgressCashInAmount(
      contractValue,
      dpPercentage,
      retentionPercentage,
      delta.deltaProgress,
    ),
  }));
}

/**
 * Kalkulasi Cash In satu kontrak (utama atau addendum).
 *
 * Untuk setiap bulan:
 * - grossProgressAmount = K × ΔP
 * - dpRecoveryAmount    = K × dp% × ΔP   (pengembalian DP proporsional)
 * - retentionAmount     = K × ret% × ΔP  (retensi proporsional)
 * - netProgressAmount   = gross − dpRecovery − retention
 * - totalCashIn         = netProgressAmount + dpInitialAmount
 *
 * DP awal sebesar K × dp% diterima pada `dpPaymentPeriod` (bila diisi).
 */
export function calculateContractCashIn(config: ContractCashInConfig): ContractCashInResult {
  if (!config.contractId) {
    throw new TypeError('contractId wajib diisi.');
  }

  const contractValue = roundMoney(config.contractValue, 'contractValue');
  if (contractValue.isNegative()) {
    throw new RangeError('Nilai contractValue tidak boleh negatif.');
  }

  const dpPercentage = resolvePercentage(config.dpPercentage, DEFAULT_CONTRACT_DP_PERCENTAGE, 'dpPercentage');
  const retentionPercentage = resolvePercentage(
    config.retentionPercentage,
    DEFAULT_CONTRACT_RETENTION_PERCENTAGE,
    'retentionPercentage',
  );

  if (dpPercentage.plus(retentionPercentage).gt(HUNDRED)) {
    throw new RangeError('Total persentase DP dan Retensi tidak boleh melebihi 100%.');
  }

  if (config.dpPaymentPeriod) {
    assertPeriod(config.dpPaymentPeriod, 'dpPaymentPeriod');
  }

  const deltas = calculateProgressDeltas(config.progressPlans);
  const progressMonths = calculateProgressAmountMonths(
    contractValue,
    dpPercentage,
    retentionPercentage,
    deltas,
  );
  const dpInitialTotal = roundMoney(
    contractValue.mul(dpPercentage).div(HUNDRED),
    'dpInitialTotal',
  );

  const monthMap = new Map<string, ContractCashInMonth>();

  const ensureMonth = (period: Period): ContractCashInMonth => {
    const key = periodKey(period);
    const existing = monthMap.get(key);

    if (existing) {
      return existing;
    }

    const created: ContractCashInMonth = {
      periodYear: period.periodYear,
      periodMonth: period.periodMonth,
      cumulativeProgress: null,
      deltaProgress: ZERO,
      grossProgressAmount: ZERO,
      dpRecoveryAmount: ZERO,
      retentionAmount: ZERO,
      netProgressAmount: ZERO,
      dpInitialAmount: ZERO,
      totalCashIn: ZERO,
    };
    monthMap.set(key, created);

    return created;
  };

  for (const progressMonth of progressMonths) {
    const month = ensureMonth(progressMonth);

    month.cumulativeProgress = progressMonth.cumulativeProgress;
    month.deltaProgress = progressMonth.deltaProgress;
    month.grossProgressAmount = progressMonth.grossProgressAmount;
    month.dpRecoveryAmount = progressMonth.dpRecoveryAmount;
    month.retentionAmount = progressMonth.retentionAmount;
    month.netProgressAmount = progressMonth.netProgressAmount;
  }

  let pendingDpInitial = ZERO;

  if (dpInitialTotal.gt(0)) {
    if (config.dpPaymentPeriod) {
      const month = ensureMonth(config.dpPaymentPeriod);
      month.dpInitialAmount = month.dpInitialAmount.plus(dpInitialTotal);
    } else {
      pendingDpInitial = dpInitialTotal;
    }
  }

  const months = [...monthMap.values()]
    .sort(comparePeriod)
    .map((month) => ({
      ...month,
      totalCashIn: roundMoney(month.netProgressAmount.plus(month.dpInitialAmount)),
    }));

  const totals = months.reduce(
    (accumulator, month) => ({
      totalGrossProgress: accumulator.totalGrossProgress.plus(month.grossProgressAmount),
      totalDpRecovery: accumulator.totalDpRecovery.plus(month.dpRecoveryAmount),
      totalRetention: accumulator.totalRetention.plus(month.retentionAmount),
      totalNetProgress: accumulator.totalNetProgress.plus(month.netProgressAmount),
      totalDpInitialScheduled: accumulator.totalDpInitialScheduled.plus(month.dpInitialAmount),
      totalCashIn: accumulator.totalCashIn.plus(month.totalCashIn),
    }),
    {
      totalGrossProgress: ZERO,
      totalDpRecovery: ZERO,
      totalRetention: ZERO,
      totalNetProgress: ZERO,
      totalDpInitialScheduled: ZERO,
      totalCashIn: ZERO,
    },
  );

  return {
    contractId: config.contractId,
    contractName: config.contractName ?? null,
    contractValue,
    dpPercentage,
    retentionPercentage,
    dpInitialTotal,
    pendingDpInitial,
    months,
    totalGrossProgress: roundMoney(totals.totalGrossProgress),
    totalDpRecovery: roundMoney(totals.totalDpRecovery),
    totalRetention: roundMoney(totals.totalRetention),
    totalNetProgress: roundMoney(totals.totalNetProgress),
    totalDpInitialScheduled: roundMoney(totals.totalDpInitialScheduled),
    totalCashIn: roundMoney(totals.totalCashIn),
  };
}

/**
 * Cash In realisasi dari Realisasi Progres Kumulatif.
 *
 * Memakai rumus yang sama dengan rencana (bruto, potongan DP proporsional,
 * retensi, neto), tetapi TANPA DP awal: DP awal sudah masuk seri rencana dan
 * belum memiliki status pembayaran tersendiri.
 */
export function calculateContractCashInRealization(
  config: ContractCashInConfig,
): ContractCashInRealizationResult {
  if (!config.contractId) {
    throw new TypeError('contractId wajib diisi.');
  }

  const contractValue = roundMoney(config.contractValue, 'contractValue');

  if (contractValue.isNegative()) {
    throw new RangeError('Nilai contractValue tidak boleh negatif.');
  }

  const dpPercentage = resolvePercentage(
    config.dpPercentage,
    DEFAULT_CONTRACT_DP_PERCENTAGE,
    'dpPercentage',
  );
  const retentionPercentage = resolvePercentage(
    config.retentionPercentage,
    DEFAULT_CONTRACT_RETENTION_PERCENTAGE,
    'retentionPercentage',
  );

  if (dpPercentage.plus(retentionPercentage).gt(HUNDRED)) {
    throw new RangeError('Total persentase DP dan Retensi tidak boleh melebihi 100%.');
  }

  const months = calculateProgressAmountMonths(
    contractValue,
    dpPercentage,
    retentionPercentage,
    calculateProgressDeltas(config.progressPlans),
  );

  const totals = months.reduce(
    (accumulator, month) => ({
      totalGrossProgress: accumulator.totalGrossProgress.plus(month.grossProgressAmount),
      totalDpRecovery: accumulator.totalDpRecovery.plus(month.dpRecoveryAmount),
      totalRetention: accumulator.totalRetention.plus(month.retentionAmount),
      totalNetProgress: accumulator.totalNetProgress.plus(month.netProgressAmount),
    }),
    {
      totalGrossProgress: ZERO,
      totalDpRecovery: ZERO,
      totalRetention: ZERO,
      totalNetProgress: ZERO,
    },
  );

  return {
    contractId: config.contractId,
    contractName: config.contractName ?? null,
    contractValue,
    dpPercentage,
    retentionPercentage,
    months,
    totalGrossProgress: roundMoney(totals.totalGrossProgress),
    totalDpRecovery: roundMoney(totals.totalDpRecovery),
    totalRetention: roundMoney(totals.totalRetention),
    totalNetProgress: roundMoney(totals.totalNetProgress),
  };
}

export interface PortfolioCashInMonth extends Period {
  totalCashIn: Decimal;
  dpInitialAmount: Decimal;
  grossProgressAmount: Decimal;
  dpRecoveryAmount: Decimal;
  retentionAmount: Decimal;
  netProgressAmount: Decimal;
  contracts: Array<{
    contractId: string;
    contractName: string | null;
    totalCashIn: Decimal;
  }>;
}

export interface PortfolioCashInResult {
  contracts: ContractCashInResult[];
  months: PortfolioCashInMonth[];
  totalCashIn: Decimal;
  totalDpInitial: Decimal;
  totalDpRecovery: Decimal;
  totalRetention: Decimal;
  totalNetProgress: Decimal;
  totalPendingDpInitial: Decimal;
}

/**
 * Gabungkan Cash In kontrak utama dan seluruh addendum ke satu matriks bulanan.
 */
export function calculatePortfolioCashIn(
  contracts: readonly ContractCashInConfig[],
): PortfolioCashInResult {
  const results = contracts.map((contract) => calculateContractCashIn(contract));
  const monthMap = new Map<string, PortfolioCashInMonth>();

  for (const result of results) {
    for (const month of result.months) {
      const key = periodKey(month);
      let aggregate = monthMap.get(key);

      if (!aggregate) {
        aggregate = {
          periodYear: month.periodYear,
          periodMonth: month.periodMonth,
          totalCashIn: ZERO,
          dpInitialAmount: ZERO,
          grossProgressAmount: ZERO,
          dpRecoveryAmount: ZERO,
          retentionAmount: ZERO,
          netProgressAmount: ZERO,
          contracts: [],
        };
        monthMap.set(key, aggregate);
      }

      aggregate.totalCashIn = aggregate.totalCashIn.plus(month.totalCashIn);
      aggregate.dpInitialAmount = aggregate.dpInitialAmount.plus(month.dpInitialAmount);
      aggregate.grossProgressAmount = aggregate.grossProgressAmount.plus(month.grossProgressAmount);
      aggregate.dpRecoveryAmount = aggregate.dpRecoveryAmount.plus(month.dpRecoveryAmount);
      aggregate.retentionAmount = aggregate.retentionAmount.plus(month.retentionAmount);
      aggregate.netProgressAmount = aggregate.netProgressAmount.plus(month.netProgressAmount);

      if (month.totalCashIn.gt(0)) {
        aggregate.contracts.push({
          contractId: result.contractId,
          contractName: result.contractName,
          totalCashIn: month.totalCashIn,
        });
      }
    }
  }

  const months = [...monthMap.values()]
    .sort(comparePeriod)
    .map((month) => ({
      ...month,
      totalCashIn: roundMoney(month.totalCashIn),
      dpInitialAmount: roundMoney(month.dpInitialAmount),
      grossProgressAmount: roundMoney(month.grossProgressAmount),
      dpRecoveryAmount: roundMoney(month.dpRecoveryAmount),
      retentionAmount: roundMoney(month.retentionAmount),
      netProgressAmount: roundMoney(month.netProgressAmount),
    }));

  const sum = (selector: (month: PortfolioCashInMonth) => Decimal): Decimal =>
    roundMoney(months.reduce((total, month) => total.plus(selector(month)), ZERO));

  const totalPendingDpInitial = roundMoney(
    results.reduce((total, result) => total.plus(result.pendingDpInitial), ZERO),
  );

  return {
    contracts: results,
    months,
    totalCashIn: sum((month) => month.totalCashIn),
    totalDpInitial: sum((month) => month.dpInitialAmount),
    totalDpRecovery: sum((month) => month.dpRecoveryAmount),
    totalRetention: sum((month) => month.retentionAmount),
    totalNetProgress: sum((month) => month.netProgressAmount),
    totalPendingDpInitial,
  };
}

/** Konversi hasil Cash In menjadi baris input liquidity engine. */
export function toCashInPeriodAmounts(
  result: Pick<ContractCashInResult | PortfolioCashInResult, 'months'>,
): Array<Period & { amount: Decimal }> {
  return result.months.map((month) => ({
    periodYear: month.periodYear,
    periodMonth: month.periodMonth,
    amount: toDecimal(month.totalCashIn),
  }));
}
