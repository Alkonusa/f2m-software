import { addDays } from 'date-fns';
import type Decimal from 'decimal.js';

import { roundMoney, toDecimal, ZERO, type NumericInput } from './decimal';
import {
  enumeratePeriods,
  comparePeriod,
  periodFromDate,
  type Period,
} from './period';
import { splitPurchaseOrder, type PoSplitResult } from './poSplitter';
import {
  calculateMilestones,
  parseCalendarDate,
  type DateInput,
  type LeadTimeSettings,
  type MilestoneResult,
} from './scheduler';

export type CashOutPaymentType = 'DP' | 'PELUNASAN';

export const CASH_OUT_PAYMENT_TYPE: Readonly<Record<'DP' | 'PELUNASAN', CashOutPaymentType>> = Object.freeze({
  DP: 'DP',
  PELUNASAN: 'PELUNASAN',
});

/** Satu baris jadwal cash out yang siap dipetakan ke tabel `CashOutSchedule`. */
export interface CashOutScheduleRow {
  purchaseOrderItemId: string | null;
  paymentType: CashOutPaymentType;
  dueDate: Date | null;
  periodYear: number | null;
  periodMonth: number | null;
  amount: Decimal;
}

export interface CashOutDistributionInput {
  purchaseOrderItemId?: string | null;
  poValue: NumericInput;
  /** Persentase DP vendor (0–100). */
  dpPercentage: NumericInput;
  dpDueDate?: DateInput | null;
  settlementDueDate?: DateInput | null;
  giroDate?: DateInput | null;
  mosTargetDate?: DateInput | null;
  productionLeadDays?: number | null;
  settlementTermDays?: number | null;
  leadTimes?: Partial<LeadTimeSettings> | null;
}

export interface CashOutDistributionResult {
  purchaseOrderItemId: string | null;
  split: PoSplitResult;
  milestones: MilestoneResult;
  rows: CashOutScheduleRow[];
  totalScheduledAmount: Decimal;
}

function optionalDate(value: DateInput | null | undefined, field: string): Date | null {
  return value === null || value === undefined ? null : parseCalendarDate(value, field);
}

/**
 * Distribusi jadwal pembayaran satu PO ke matriks `(periodYear, periodMonth)`.
 * DP mengikuti `dpDueDate`; Pelunasan mengikuti `settlementDueDate`.
 * Bila tanggal jatuh tempo tidak diberikan, tanggal diturunkan dari MOS + lead-time.
 * Baris ber-nominal 0 tidak dibuat.
 */
export function distributeCashOut(input: CashOutDistributionInput): CashOutDistributionResult {
  const split = splitPurchaseOrder({ poValue: input.poValue, dpPercentage: input.dpPercentage });
  const purchaseOrderItemId = input.purchaseOrderItemId ?? null;

  const hasMos = input.mosTargetDate !== null && input.mosTargetDate !== undefined;
  const milestones = hasMos
    ? calculateMilestones({
        mosTargetDate: input.mosTargetDate,
        productionLeadDays: input.productionLeadDays,
        settlementTermDays: input.settlementTermDays,
        leadTimes: input.leadTimes,
      })
    : {
        mosTargetDate: null,
        productionStartDate: null,
        maxApprovalDate: null,
        maxPoDate: null,
        dpDueDate: null,
        giroDate: null,
        settlementDueDate: null,
      };

  const dpDueDate = optionalDate(input.dpDueDate, 'dpDueDate') ?? milestones.dpDueDate;
  const explicitGiro = optionalDate(input.giroDate, 'giroDate');
  const giroDate = explicitGiro ?? milestones.giroDate;

  let settlementDueDate = optionalDate(input.settlementDueDate, 'settlementDueDate') ?? milestones.settlementDueDate;

  if (settlementDueDate === null && giroDate !== null) {
    const term = input.settlementTermDays;
    if (term !== null && term !== undefined) {
      if (!Number.isInteger(term) || term < 0) {
        throw new RangeError('settlementTermDays harus berupa bilangan bulat >= 0.');
      }
      settlementDueDate = addDays(giroDate, term);
    }
  }

  const rows: CashOutScheduleRow[] = [];

  if (split.dpAmount.gt(0)) {
    rows.push(createScheduleRow(purchaseOrderItemId, 'DP', dpDueDate, split.dpAmount));
  }

  if (split.settlementAmount.gt(0)) {
    rows.push(createScheduleRow(purchaseOrderItemId, 'PELUNASAN', settlementDueDate, split.settlementAmount));
  }

  return {
    purchaseOrderItemId,
    split,
    milestones,
    rows,
    totalScheduledAmount: roundMoney(
      rows.reduce((total, row) => total.plus(row.amount), ZERO),
    ),
  };
}

function createScheduleRow(
  purchaseOrderItemId: string | null,
  paymentType: CashOutPaymentType,
  dueDate: Date | null,
  amount: NumericInput,
): CashOutScheduleRow {
  const period = dueDate === null ? null : periodFromDate(dueDate);

  return {
    purchaseOrderItemId,
    paymentType,
    dueDate,
    periodYear: period?.periodYear ?? null,
    periodMonth: period?.periodMonth ?? null,
    amount: roundMoney(amount, 'amount'),
  };
}

/** Distribusi banyak PO sekaligus (mis. seluruh PO dalam satu proyek). */
export function distributePurchaseOrderCashOuts(
  inputs: readonly CashOutDistributionInput[],
): CashOutDistributionResult[] {
  return inputs.map((input) => distributeCashOut(input));
}

export interface CashOutPeriodAggregate extends Period {
  totalAmount: Decimal;
  scheduleCount: number;
  schedules: CashOutScheduleRow[];
}

export interface CashOutAggregationResult {
  periods: CashOutPeriodAggregate[];
  totalAmount: Decimal;
  unassignedAmount: Decimal;
  unassignedCount: number;
}

/**
 * Agregasi baris cash out per periode integer.
 * Baris tanpa periode (mis. MOS belum diisi) dilaporkan terpisah sebagai `unassignedAmount`.
 */
export function aggregateCashOutByPeriod(rows: readonly CashOutScheduleRow[]): CashOutAggregationResult {
  const map = new Map<string, CashOutPeriodAggregate>();
  let totalAmount = ZERO;
  let unassignedAmount = ZERO;
  let unassignedCount = 0;

  for (const row of rows) {
    const amount = roundMoney(row.amount, 'amount');
    totalAmount = totalAmount.plus(amount);

    if (row.periodYear === null || row.periodMonth === null) {
      unassignedAmount = unassignedAmount.plus(amount);
      unassignedCount += 1;
      continue;
    }

    const period: Period = { periodYear: row.periodYear, periodMonth: row.periodMonth };
    const key = `${period.periodYear}-${period.periodMonth}`;
    const existing = map.get(key);

    if (existing) {
      existing.totalAmount = roundMoney(existing.totalAmount.plus(amount));
      existing.scheduleCount += 1;
      existing.schedules.push(row);
    } else {
      map.set(key, {
        ...period,
        totalAmount: amount,
        scheduleCount: 1,
        schedules: [row],
      });
    }
  }

  return {
    periods: [...map.values()].sort(comparePeriod),
    totalAmount: roundMoney(totalAmount),
    unassignedAmount: roundMoney(unassignedAmount),
    unassignedCount,
  };
}

export interface CashOutMatrixInput {
  rows: readonly CashOutScheduleRow[];
  startPeriod?: Period | null;
  endPeriod?: Period | null;
}

export interface CashOutMatrixMonth extends Period {
  totalAmount: Decimal;
  schedules: CashOutScheduleRow[];
}

export interface CashOutMatrixResult {
  months: CashOutMatrixMonth[];
  totalCashOut: Decimal;
  unassignedAmount: Decimal;
  unassignedCount: number;
  startPeriod: Period | null;
  endPeriod: Period | null;
}

/**
 * Matriks cash out bulanan lengkap (termasuk bulan tanpa transaksi = 0).
 * Rentang periode dapat diberikan eksplisit; bila tidak, diturunkan dari data.
 */
export function buildCashOutMatrix(input: CashOutMatrixInput): CashOutMatrixResult {
  const aggregation = aggregateCashOutByPeriod(input.rows);
  const assigned = aggregation.periods;

  const start = input.startPeriod ?? assigned[0] ?? null;
  const end = input.endPeriod ?? assigned[assigned.length - 1] ?? null;

  if (start === null || end === null) {
    return {
      months: [],
      totalCashOut: aggregation.totalAmount,
      unassignedAmount: aggregation.unassignedAmount,
      unassignedCount: aggregation.unassignedCount,
      startPeriod: null,
      endPeriod: null,
    };
  }

  const byKey = new Map<string, CashOutMatrixMonth>(
    assigned.map((period) => [`${period.periodYear}-${period.periodMonth}`, { ...period }]),
  );

  const months = enumeratePeriods(start, end).map<CashOutMatrixMonth>((period) => {
    const existing = byKey.get(`${period.periodYear}-${period.periodMonth}`);

    return existing ?? { ...period, totalAmount: ZERO, schedules: [] };
  });

  return {
    months,
    totalCashOut: aggregation.totalAmount,
    unassignedAmount: aggregation.unassignedAmount,
    unassignedCount: aggregation.unassignedCount,
    startPeriod: start,
    endPeriod: end,
  };
}

export interface CashOutRebalanceResult {
  rows: CashOutScheduleRow[];
  differenceAbsorbed: Decimal;
  adjustedRowIndex: number | null;
}

/**
 * Menyerap selisih pembulatan ke termin pelunasan terakhir agar
 * `SUM(rows.amount) === targetPoValue` (rekonsiliasi CQ = 0).
 * Bila tidak ada baris pelunasan, baris terakhir yang disesuaikan.
 */
export function rebalanceCashOutRows(
  rows: readonly CashOutScheduleRow[],
  targetPoValue: NumericInput,
): CashOutRebalanceResult {
  const target = roundMoney(targetPoValue, 'targetPoValue');

  if (target.isNegative()) {
    throw new RangeError('Nilai targetPoValue tidak boleh negatif.');
  }

  if (rows.length === 0) {
    if (target.isZero()) {
      return { rows: [], differenceAbsorbed: ZERO, adjustedRowIndex: null };
    }

    throw new RangeError('Tidak ada baris cash out untuk menyerap selisih rekonsiliasi.');
  }

  const total = roundMoney(rows.reduce((sum, row) => sum.plus(roundMoney(row.amount)), ZERO));
  const difference = roundMoney(target.minus(total));

  if (difference.isZero()) {
    return { rows: [...rows], differenceAbsorbed: ZERO, adjustedRowIndex: null };
  }

  let adjustedRowIndex = -1;

  for (let index = rows.length - 1; index >= 0; index -= 1) {
    if (rows[index].paymentType === 'PELUNASAN') {
      adjustedRowIndex = index;
      break;
    }
  }

  if (adjustedRowIndex === -1) {
    adjustedRowIndex = rows.length - 1;
  }

  const adjustedAmount = roundMoney(rows[adjustedRowIndex].amount).plus(difference);

  if (adjustedAmount.isNegative()) {
    throw new RangeError('Selisih rekonsiliasi tidak dapat diserap: nominal termin menjadi negatif.');
  }

  const adjustedRows = rows.map((row, index) => ({
    ...row,
    amount: index === adjustedRowIndex ? adjustedAmount : roundMoney(row.amount),
  }));

  return { rows: adjustedRows, differenceAbsorbed: difference, adjustedRowIndex };
}

/** Total nominal seluruh baris cash out (2 desimal). */
export function sumCashOutRows(rows: readonly CashOutScheduleRow[]): Decimal {
  return roundMoney(rows.reduce((sum, row) => sum.plus(toDecimal(row.amount)), ZERO));
}
