import Decimal from 'decimal.js';
import { differenceInCalendarDays, parseISO } from 'date-fns';

import { roundMoney, toDecimal, ZERO, type NumericInput } from './decimal';

/**
 * Kalkulasi murni halaman Finance → Semua Tagihan (lintas proyek).
 * Semua nominal memakai `decimal.js`; tanggal `date-fns` sebagai kalender.
 */

export type FinanceBillingDisplayStatus = 'DRAFT' | 'DIAJUKAN' | 'OVERDUE' | 'LUNAS';

export interface FinanceBillingCalcRow {
  id: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  /** Status tersimpan: `DRAFT` / `DIAJUKAN` / `LUNAS`. */
  status: string;
  /** `YYYY-MM-DD` atau null. */
  dueDate: string | null;
  /** `YYYY-MM-DD` atau null. */
  paidDate: string | null;
  amountNetto: NumericInput;
}

export interface FinanceBillingKpiSummary {
  count: number;
  notPaidCount: number;
  paidCount: number;
  totalAmount: Decimal;
  paidAmount: Decimal;
  outstandingAmount: Decimal;
  overdueAmount: Decimal;
  overdueCount: number;
}

export interface FinanceBillingProjectSummary extends FinanceBillingKpiSummary {
  projectId: string;
  projectCode: string;
  projectName: string;
}

function parseDateOnly(value: string | null): Date | null {
  if (!value) {
    return null;
  }

  const parsed = parseISO(value.slice(0, 10));

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Selisih hari kalender `target − today`; positif berarti belum jatuh tempo. */
export function daysUntilDue(
  dueDate: string | null,
  today: string,
): number | null {
  const target = parseDateOnly(dueDate);
  const reference = parseDateOnly(today);

  if (!target || !reference) {
    return null;
  }

  return differenceInCalendarDays(target, reference);
}

/** Status tampilan: LUNAS menang, else OVERDUE bila jatuh tempo sudah lewat. */
export function billingDisplayStatus(
  row: Pick<FinanceBillingCalcRow, 'status' | 'dueDate' | 'paidDate'>,
  today: string,
): FinanceBillingDisplayStatus {
  if (row.status === 'LUNAS' || row.paidDate !== null) {
    return 'LUNAS';
  }

  const days = daysUntilDue(row.dueDate, today);

  if (days !== null && days < 0) {
    return 'OVERDUE';
  }

  return row.status === 'DRAFT' ? 'DRAFT' : 'DIAJUKAN';
}

export function isBillingOverdue(
  row: Pick<FinanceBillingCalcRow, 'status' | 'dueDate' | 'paidDate'>,
  today: string,
): boolean {
  return billingDisplayStatus(row, today) === 'OVERDUE';
}

/** KPI ringkas: total, sudah dibayar, outstanding, dan overdue. */
export function summarizeFinanceBilling(
  rows: readonly FinanceBillingCalcRow[],
  today: string,
): FinanceBillingKpiSummary {
  let totalAmount = ZERO;
  let paidAmount = ZERO;
  let outstandingAmount = ZERO;
  let overdueAmount = ZERO;
  let overdueCount = 0;
  let paidCount = 0;

  for (const row of rows) {
    const amount = roundMoney(row.amountNetto, 'amountNetto');
    totalAmount = totalAmount.plus(amount);

    if (billingDisplayStatus(row, today) === 'LUNAS') {
      paidAmount = paidAmount.plus(amount);
      paidCount += 1;
      continue;
    }

    outstandingAmount = outstandingAmount.plus(amount);

    if (isBillingOverdue(row, today)) {
      overdueAmount = overdueAmount.plus(amount);
      overdueCount += 1;
    }
  }

  return {
    count: rows.length,
    notPaidCount: rows.length - paidCount,
    paidCount,
    totalAmount: roundMoney(totalAmount),
    paidAmount: roundMoney(paidAmount),
    outstandingAmount: roundMoney(outstandingAmount),
    overdueAmount: roundMoney(overdueAmount),
    overdueCount,
  };
}

/** Ringkasan per proyek untuk sheet Excel kedua. */
export function summarizeFinanceBillingByProject(
  rows: readonly FinanceBillingCalcRow[],
  today: string,
): FinanceBillingProjectSummary[] {
  const groups = new Map<string, FinanceBillingCalcRow[]>();

  for (const row of rows) {
    const list = groups.get(row.projectId) ?? [];
    list.push(row);
    groups.set(row.projectId, list);
  }

  return [...groups.entries()]
    .map(([projectId, projectRows]) => ({
      projectId,
      projectCode: projectRows[0].projectCode,
      projectName: projectRows[0].projectName,
      ...summarizeFinanceBilling(projectRows, today),
    }))
    .sort((left, right) => left.projectCode.localeCompare(right.projectCode));
}

/**
 * Urutan default: yang belum lunas lebih dulu, lalu jatuh tempo terdekat
 * (tanggal kosong paling akhir), lalu ID agar stabil.
 */
export function compareFinanceBillingRows(
  left: FinanceBillingCalcRow,
  right: FinanceBillingCalcRow,
): number {
  const leftPaid = left.status === 'LUNAS' || left.paidDate !== null;
  const rightPaid = right.status === 'LUNAS' || right.paidDate !== null;

  if (leftPaid !== rightPaid) {
    return leftPaid ? 1 : -1;
  }

  if (left.dueDate !== right.dueDate) {
    if (left.dueDate === null) return 1;
    if (right.dueDate === null) return -1;
    return left.dueDate.localeCompare(right.dueDate);
  }

  return left.id.localeCompare(right.id);
}

/** Total nominal terformat sebagai Decimal (bantu export/test). */
export function totalBillingAmount(rows: readonly FinanceBillingCalcRow[]): Decimal {
  return roundMoney(
    rows.reduce((total, row) => total.plus(toDecimal(row.amountNetto)), new Decimal(0)),
  );
}
