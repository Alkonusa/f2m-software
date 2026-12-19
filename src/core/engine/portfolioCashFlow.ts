import Decimal from 'decimal.js';

import { roundMoney, ZERO, type NumericInput } from './decimal';
import { comparePeriod, periodIndex, periodKey, type Period } from './period';

/**
 * Matriks arus kas portofolio gabungan multi-proyek:
 *
 * - Cash In Rencana    : Σ `totalCashIn` kontrak (neto progres + DP awal terjadwal).
 * - Cash In Realisasi  : Σ `realizedCashIn` kontrak (neto progres realisasi).
 * - Cash Out Rencana   : Σ termin/jadwal yang belum dibayar.
 * - Cash Out Realisasi : Σ termin/jadwal yang sudah dibayar (LUNAS).
 * - Nett Proyeksi      : Cash In Rencana − (Cash Out Rencana + Cash Out Realisasi).
 * - Nett Realisasi     : Cash In Realisasi − Cash Out Realisasi.
 * - Saldo Proyeksi/Realisasi = akumulasi nett mulai saldo awal 0.
 *
 * Modul ini murni: tanpa React/Next/Prisma/I/O, seluruh nominal memakai
 * `decimal.js`. Bulan kosong di antara periode pertama dan terakhir diisi 0
 * agar kurva utuh.
 */

export interface PortfolioCashFlowMonthInput extends Period {
  cashInPlanned?: NumericInput | null;
  cashInRealized?: NumericInput | null;
  cashOutPlanned?: NumericInput | null;
  cashOutRealized?: NumericInput | null;
}

export interface PortfolioCashFlowMonthRow extends Period {
  cashInPlanned: Decimal;
  cashInRealized: Decimal;
  cashOutPlanned: Decimal;
  cashOutRealized: Decimal;
  cashOutTotal: Decimal;
  nettProjected: Decimal;
  nettRealized: Decimal;
  cumulativeBalanceProjected: Decimal;
  cumulativeBalanceRealized: Decimal;
  hasNegativeNett: boolean;
  isCumulativeDeficit: boolean;
  isRealizedDeficit: boolean;
}

export interface PortfolioCashFlowTotals {
  cashInPlanned: Decimal;
  cashInRealized: Decimal;
  cashOutPlanned: Decimal;
  cashOutRealized: Decimal;
  cashOutTotal: Decimal;
  nettProjected: Decimal;
  nettRealized: Decimal;
  closingBalanceProjected: Decimal;
  closingBalanceRealized: Decimal;
}

export interface PortfolioCashFlowResult {
  months: PortfolioCashFlowMonthRow[];
  totals: PortfolioCashFlowTotals;
  /** Ada bulan dengan saldo proyeksi negatif. */
  hasDeficitAlert: boolean;
  /** Ada bulan dengan saldo realisasi negatif. */
  hasRealizedDeficit: boolean;
  firstDeficitPeriod: Period | null;
  firstRealizedDeficitPeriod: Period | null;
}

interface AggregatedPeriod {
  period: Period;
  cashInPlanned: Decimal;
  cashInRealized: Decimal;
  cashOutPlanned: Decimal;
  cashOutRealized: Decimal;
}

function amountOrZero(value: NumericInput | null | undefined, field: string): Decimal {
  if (value === null || value === undefined) {
    return ZERO;
  }

  return roundMoney(value, field);
}

function emptyPeriod(period: Period): AggregatedPeriod {
  return {
    period: { periodYear: period.periodYear, periodMonth: period.periodMonth },
    cashInPlanned: ZERO,
    cashInRealized: ZERO,
    cashOutPlanned: ZERO,
    cashOutRealized: ZERO,
  };
}

/**
 * Gabungkan baris per periode (mendukung banyak proyek pada periode yang sama)
 * lalu hitung saldo kumulatif proyeksi dan realisasi.
 */
export function buildPortfolioCashFlowMatrix(
  rows: readonly PortfolioCashFlowMonthInput[],
): PortfolioCashFlowResult {
  const byPeriod = new Map<string, AggregatedPeriod>();

  for (const row of rows) {
    const key = periodKey(row);
    const aggregate = byPeriod.get(key) ?? emptyPeriod(row);

    aggregate.cashInPlanned = aggregate.cashInPlanned.plus(
      amountOrZero(row.cashInPlanned, `cashInPlanned ${key}`),
    );
    aggregate.cashInRealized = aggregate.cashInRealized.plus(
      amountOrZero(row.cashInRealized, `cashInRealized ${key}`),
    );
    aggregate.cashOutPlanned = aggregate.cashOutPlanned.plus(
      amountOrZero(row.cashOutPlanned, `cashOutPlanned ${key}`),
    );
    aggregate.cashOutRealized = aggregate.cashOutRealized.plus(
      amountOrZero(row.cashOutRealized, `cashOutRealized ${key}`),
    );

    byPeriod.set(key, aggregate);
  }

  const sorted = [...byPeriod.values()].sort((left, right) =>
    comparePeriod(left.period, right.period),
  );

  const periods: Period[] = [];

  if (sorted.length > 0) {
    const start = periodIndex(sorted[0].period);
    const end = periodIndex(sorted[sorted.length - 1].period);

    for (let index = start; index <= end; index += 1) {
      periods.push({
        periodYear: Math.floor((index - 1) / 12),
        periodMonth: ((index - 1) % 12) + 1,
      });
    }
  }

  let runningProjected = ZERO;
  let runningRealized = ZERO;

  let totalCashInPlanned = ZERO;
  let totalCashInRealized = ZERO;
  let totalCashOutPlanned = ZERO;
  let totalCashOutRealized = ZERO;
  let totalNettProjected = ZERO;
  let totalNettRealized = ZERO;

  const deficitPeriods: Period[] = [];
  const realizedDeficitPeriods: Period[] = [];

  const months: PortfolioCashFlowMonthRow[] = periods.map((period) => {
    const key = periodKey(period);
    const aggregate = byPeriod.get(key);

    const cashInPlanned = roundMoney(aggregate?.cashInPlanned ?? ZERO);
    const cashInRealized = roundMoney(aggregate?.cashInRealized ?? ZERO);
    const cashOutPlanned = roundMoney(aggregate?.cashOutPlanned ?? ZERO);
    const cashOutRealized = roundMoney(aggregate?.cashOutRealized ?? ZERO);
    const cashOutTotal = roundMoney(cashOutPlanned.plus(cashOutRealized));

    const nettProjected = roundMoney(cashInPlanned.minus(cashOutTotal));
    const nettRealized = roundMoney(cashInRealized.minus(cashOutRealized));

    runningProjected = roundMoney(runningProjected.plus(nettProjected));
    runningRealized = roundMoney(runningRealized.plus(nettRealized));

    totalCashInPlanned = totalCashInPlanned.plus(cashInPlanned);
    totalCashInRealized = totalCashInRealized.plus(cashInRealized);
    totalCashOutPlanned = totalCashOutPlanned.plus(cashOutPlanned);
    totalCashOutRealized = totalCashOutRealized.plus(cashOutRealized);
    totalNettProjected = totalNettProjected.plus(nettProjected);
    totalNettRealized = totalNettRealized.plus(nettRealized);

    const row: PortfolioCashFlowMonthRow = {
      periodYear: period.periodYear,
      periodMonth: period.periodMonth,
      cashInPlanned,
      cashInRealized,
      cashOutPlanned,
      cashOutRealized,
      cashOutTotal,
      nettProjected,
      nettRealized,
      cumulativeBalanceProjected: runningProjected,
      cumulativeBalanceRealized: runningRealized,
      hasNegativeNett: nettProjected.isNegative(),
      isCumulativeDeficit: runningProjected.isNegative(),
      isRealizedDeficit: runningRealized.isNegative(),
    };

    if (row.isCumulativeDeficit) {
      deficitPeriods.push({ periodYear: period.periodYear, periodMonth: period.periodMonth });
    }

    if (row.isRealizedDeficit) {
      realizedDeficitPeriods.push({
        periodYear: period.periodYear,
        periodMonth: period.periodMonth,
      });
    }

    return row;
  });

  return {
    months,
    totals: {
      cashInPlanned: roundMoney(totalCashInPlanned),
      cashInRealized: roundMoney(totalCashInRealized),
      cashOutPlanned: roundMoney(totalCashOutPlanned),
      cashOutRealized: roundMoney(totalCashOutRealized),
      cashOutTotal: roundMoney(totalCashOutPlanned.plus(totalCashOutRealized)),
      nettProjected: roundMoney(totalNettProjected),
      nettRealized: roundMoney(totalNettRealized),
      closingBalanceProjected: roundMoney(runningProjected),
      closingBalanceRealized: roundMoney(runningRealized),
    },
    hasDeficitAlert: deficitPeriods.length > 0,
    hasRealizedDeficit: realizedDeficitPeriods.length > 0,
    firstDeficitPeriod: deficitPeriods[0] ?? null,
    firstRealizedDeficitPeriod: realizedDeficitPeriods[0] ?? null,
  };
}
