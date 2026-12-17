import Decimal from 'decimal.js';

import { percentOf, roundMoney, toDecimal, ZERO, type NumericInput } from './decimal';
import { periodFromDate, type Period } from './period';
import { parseCalendarDate, type DateInput } from './scheduler';

/**
 * Termin pembayaran PO yang fleksibel (1..n baris per PO).
 *
 * Aturan akurasi Cash Flow berdasarkan tanggal efektif kas keluar:
 * - BELUM_BAYAR  → bulan `plannedDate` (fallback jadwal MOS bila kosong).
 * - LUNAS (TRANSFER/CASH) → bulan `paidDate`.
 * - GIRO_BEREDAR → bulan `giroDueDate` (bukan bulan penyerahan giro).
 * - LUNAS (GIRO) → bulan `paidDate`, atau `giroDueDate` bila kosong.
 *
 * Modul ini murni: tanpa React/Next/Prisma/I/O.
 */

export const PO_PAYMENT_METHODS = ['TRANSFER', 'GIRO', 'CASH'] as const;
export type PoPaymentMethod = (typeof PO_PAYMENT_METHODS)[number];

export const PO_PAYMENT_TERM_STATUSES = ['BELUM_BAYAR', 'GIRO_BEREDAR', 'LUNAS'] as const;
export type PoPaymentTermStatus = (typeof PO_PAYMENT_TERM_STATUSES)[number];

export type LegacyPaymentType = 'DP' | 'PELUNASAN';

export interface PaymentTermCalcInput {
  id?: string | null;
  label: string;
  /** Persentase opsional dari nilai PO (0–100). */
  percentage?: NumericInput | null;
  /** Nominal eksplisit; bila null/undefined diturunkan dari `percentage`. */
  amount?: NumericInput | null;
  plannedDate?: DateInput | null;
  paymentMethod?: PoPaymentMethod | null;
  status?: PoPaymentTermStatus | null;
  giroNumber?: string | null;
  giroDueDate?: DateInput | null;
  paidDate?: DateInput | null;
  notes?: string | null;
  sortOrder?: number | null;
}

export interface ResolvedPaymentTerm {
  id: string | null;
  label: string;
  percentage: Decimal | null;
  amount: Decimal;
  plannedDate: Date | null;
  paymentMethod: PoPaymentMethod;
  status: PoPaymentTermStatus;
  giroNumber: string | null;
  giroDueDate: Date | null;
  paidDate: Date | null;
  notes: string | null;
  sortOrder: number;
}

function optionalDate(value: DateInput | null | undefined, field: string): Date | null {
  return value === null || value === undefined ? null : parseCalendarDate(value, field);
}

function optionalDecimal(value: NumericInput | null | undefined): Decimal | null {
  return value === null || value === undefined ? null : toDecimal(value);
}

/**
 * Resolusi nominal tiap termin: `amount` dipakai bila dikirim, selain itu
 * diturunkan dari `percentage × poValue`. Belum menyerap selisih pembulatan.
 */
export function resolvePaymentTerms(
  poValue: NumericInput,
  terms: readonly PaymentTermCalcInput[],
): ResolvedPaymentTerm[] {
  const base = toDecimal(poValue, 'poValue');

  return terms
    .map((term, index) => {
      const percentage = optionalDecimal(term.percentage);
      const explicitAmount = optionalDecimal(term.amount);
      const amount =
        explicitAmount !== null
          ? roundMoney(explicitAmount, 'amount')
          : percentage !== null
            ? percentOf(base, percentage, 'amount')
            : ZERO;

      return {
        id: term.id ?? null,
        label: term.label,
        percentage,
        amount,
        plannedDate: optionalDate(term.plannedDate, 'plannedDate'),
        paymentMethod: term.paymentMethod ?? 'TRANSFER',
        status: term.status ?? 'BELUM_BAYAR',
        giroNumber: term.giroNumber ?? null,
        giroDueDate: optionalDate(term.giroDueDate, 'giroDueDate'),
        paidDate: optionalDate(term.paidDate, 'paidDate'),
        notes: term.notes ?? null,
        sortOrder: term.sortOrder ?? index,
      };
    })
    .sort((left, right) => left.sortOrder - right.sortOrder);
}

export interface PaymentTermRebalanceResult {
  terms: ResolvedPaymentTerm[];
  differenceAbsorbed: Decimal;
  adjustedIndex: number | null;
}

/**
 * Menyerap selisih pembulatan ke termin terakhir agar
 * `SUM(terms.amount) === poValue` persis (rekonsiliasi CQ = 0).
 */
export function reconcilePaymentTerms(
  poValue: NumericInput,
  terms: readonly ResolvedPaymentTerm[],
): PaymentTermRebalanceResult {
  const target = roundMoney(poValue, 'poValue');

  if (target.isNegative()) {
    throw new RangeError('Nilai poValue tidak boleh negatif.');
  }

  if (terms.length === 0) {
    if (target.isZero()) {
      return { terms: [], differenceAbsorbed: ZERO, adjustedIndex: null };
    }

    throw new RangeError('Tidak ada termin untuk menyerap selisih rekonsiliasi.');
  }

  const total = terms.reduce((sum, term) => sum.plus(roundMoney(term.amount)), ZERO);
  const difference = roundMoney(target.minus(total));

  if (difference.isZero()) {
    return { terms: terms.map((term) => ({ ...term, amount: roundMoney(term.amount) })), differenceAbsorbed: ZERO, adjustedIndex: null };
  }

  const adjustedIndex = terms.length - 1;
  const adjustedAmount = roundMoney(terms[adjustedIndex].amount).plus(difference);

  if (adjustedAmount.isNegative()) {
    throw new RangeError(
      'Selisih rekonsiliasi termin tidak dapat diserap: nominal termin terakhir menjadi negatif.',
    );
  }

  const adjustedTerms = terms.map((term, index) => ({
    ...term,
    amount: index === adjustedIndex ? adjustedAmount : roundMoney(term.amount),
  }));

  return { terms: adjustedTerms, differenceAbsorbed: difference, adjustedIndex };
}

/** Konveniensi: resolusi + rekonsiliasi CQ = 0 dalam satu panggilan. */
export function buildReconciledPaymentTerms(
  poValue: NumericInput,
  terms: readonly PaymentTermCalcInput[],
): ResolvedPaymentTerm[] {
  return reconcilePaymentTerms(poValue, resolvePaymentTerms(poValue, terms)).terms;
}

export interface EffectiveDateCarrier {
  status: PoPaymentTermStatus;
  paymentMethod: PoPaymentMethod;
  plannedDate: Date | null;
  paidDate: Date | null;
  giroDueDate: Date | null;
}

/**
 * Tanggal efektif kas keluar sesuai metode & status termin.
 * `GIRO_BEREDAR` memakai `giroDueDate` (tanggal cair), bukan tanggal serah giro.
 */
export function effectiveCashOutDate(term: EffectiveDateCarrier): Date | null {
  if (term.status === 'LUNAS') {
    if (term.paidDate !== null) {
      return term.paidDate;
    }

    if (term.paymentMethod === 'GIRO') {
      return term.giroDueDate ?? term.plannedDate;
    }

    return null;
  }

  if (term.status === 'GIRO_BEREDAR') {
    return term.giroDueDate ?? term.plannedDate;
  }

  return term.plannedDate;
}

/** Tanggal jatuh tempo yang ditampilkan: cair giro saat beredar, else rencana/bayar. */
export function paymentTermDueDate(term: EffectiveDateCarrier): Date | null {
  if (term.status === 'LUNAS') {
    return term.paidDate ?? term.giroDueDate ?? term.plannedDate;
  }

  return effectiveCashOutDate(term);
}

export interface CashOutScheduleViewInput {
  id?: string | null;
  paymentType: LegacyPaymentType;
  dueDate?: DateInput | null;
  periodYear: number;
  periodMonth: number;
  amount: NumericInput;
  isPaid: boolean;
}

export interface PoCashOutViewInput {
  poValue: NumericInput;
  paymentTerms?: readonly PaymentTermCalcInput[] | null;
  cashOutSchedules?: readonly CashOutScheduleViewInput[] | null;
  dpDueDate?: DateInput | null;
  settlementDueDate?: DateInput | null;
  /** Fallback terakhir bila termin belum punya tanggal efektif (mis. tanggal MOS). */
  fallbackDate?: DateInput | null;
}

export interface PoCashOutRowView {
  source: 'TERM' | 'SCHEDULE';
  termId: string | null;
  scheduleId: string | null;
  label: string;
  paymentType: LegacyPaymentType | null;
  amount: Decimal;
  paymentMethod: PoPaymentMethod | null;
  status: PoPaymentTermStatus;
  isPaid: boolean;
  plannedDate: Date | null;
  paidDate: Date | null;
  giroNumber: string | null;
  giroDueDate: Date | null;
  /** Tanggal efektif kas keluar yang dipakai untuk penempatan periode. */
  effectiveDate: Date | null;
  periodYear: number | null;
  periodMonth: number | null;
  notes: string | null;
}

function periodOfDate(date: Date | null): Period | null {
  return date === null ? null : periodFromDate(date);
}

function scheduleRows(input: PoCashOutViewInput): PoCashOutRowView[] {
  const fallback = optionalDate(input.fallbackDate, 'fallbackDate');
  const dpDueDate = optionalDate(input.dpDueDate, 'dpDueDate');
  const settlementDueDate = optionalDate(input.settlementDueDate, 'settlementDueDate');

  const schedules = [...(input.cashOutSchedules ?? [])].sort((left, right) =>
    left.paymentType === right.paymentType ? 0 : left.paymentType === 'DP' ? -1 : 1,
  );

  return schedules.map((schedule) => {
    const label = schedule.paymentType === 'DP' ? 'DP' : 'Pelunasan';
    const dueDate =
      optionalDate(schedule.dueDate, 'dueDate') ??
      (schedule.paymentType === 'DP' ? dpDueDate : settlementDueDate) ??
      fallback;

    return {
      source: 'SCHEDULE',
      termId: null,
      scheduleId: schedule.id ?? null,
      label,
      paymentType: schedule.paymentType,
      amount: roundMoney(schedule.amount, 'amount'),
      paymentMethod: null,
      status: schedule.isPaid ? 'LUNAS' : 'BELUM_BAYAR',
      isPaid: schedule.isPaid,
      plannedDate: dueDate,
      paidDate: null,
      giroNumber: null,
      giroDueDate: null,
      effectiveDate: dueDate,
      // Periode legacy dipertahankan apa adanya agar laporan lama tidak bergeser.
      periodYear: schedule.periodYear,
      periodMonth: schedule.periodMonth,
      notes: null,
    };
  });
}

function termRows(input: PoCashOutViewInput): PoCashOutRowView[] {
  const fallback = optionalDate(input.fallbackDate, 'fallbackDate');
  const legacy = scheduleRows(input);
  const terms = resolvePaymentTerms(input.poValue, input.paymentTerms ?? []);

  return terms.map((term, index) => {
    const effectiveDate =
      effectiveCashOutDate(term) ?? legacy[index]?.effectiveDate ?? fallback;
    const period = periodOfDate(effectiveDate);

    return {
      source: 'TERM',
      termId: term.id,
      scheduleId: null,
      label: term.label,
      paymentType: null,
      amount: roundMoney(term.amount, 'amount'),
      paymentMethod: term.paymentMethod,
      status: term.status,
      isPaid: term.status === 'LUNAS',
      plannedDate: term.plannedDate,
      paidDate: term.paidDate,
      giroNumber: term.giroNumber,
      giroDueDate: term.giroDueDate,
      effectiveDate,
      periodYear: period?.periodYear ?? null,
      periodMonth: period?.periodMonth ?? null,
      notes: term.notes,
    };
  });
}

export interface PoCashOutView {
  source: 'TERM' | 'SCHEDULE';
  rows: PoCashOutRowView[];
}

/**
 * Sumber tunggal pembacaan Cash Out satu PO:
 * - Bila PO memiliki `PoPaymentTerm` → baris termin (flexible).
 * - Selain itu → fallback `CashOutSchedule` hasil jadwal MOS (kompatibilitas penuh).
 *
 * `cashOutSchedules` milik PO bertermin tidak pernah dibaca agar tidak terjadi
 * double counting.
 */
export function resolvePoCashOutView(input: PoCashOutViewInput): PoCashOutView {
  const hasTerms = (input.paymentTerms?.length ?? 0) > 0;

  return hasTerms
    ? { source: 'TERM', rows: termRows(input) }
    : { source: 'SCHEDULE', rows: scheduleRows(input) };
}

export interface PoCashOutPeriodAmount extends Period {
  amount: Decimal;
}

export interface PoCashOutAggregate {
  periods: Array<{ period: Period; amount: Decimal }>;
  totalAmount: Decimal;
  unassignedAmount: Decimal;
  unassignedCount: number;
}

/** Agregasi baris cash out per `(periodYear, periodMonth)`; baris tanpa periode dipisah. */
export function aggregatePoCashOutRows(rows: readonly PoCashOutRowView[]): PoCashOutAggregate {
  const map = new Map<string, PoCashOutPeriodAmount>();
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

    const key = `${row.periodYear}-${row.periodMonth}`;
    const existing = map.get(key);

    if (existing) {
      existing.amount = roundMoney(existing.amount.plus(amount));
    } else {
      map.set(key, {
        periodYear: row.periodYear,
        periodMonth: row.periodMonth,
        amount,
      });
    }
  }

  const periods = [...map.values()]
    .sort(
      (left, right) =>
        left.periodYear * 12 + left.periodMonth - (right.periodYear * 12 + right.periodMonth),
    )
    .map((entry) => ({
      period: { periodYear: entry.periodYear, periodMonth: entry.periodMonth },
      amount: entry.amount,
    }));

  return {
    periods,
    totalAmount: roundMoney(totalAmount),
    unassignedAmount: roundMoney(unassignedAmount),
    unassignedCount,
  };
}

export interface PaymentTermSummary {
  totalAmount: Decimal;
  paidAmount: Decimal;
  giroOutstandingAmount: Decimal;
  giroOutstandingCount: number;
  remainingAmount: Decimal;
  overdueAmount: Decimal;
}

/**
 * Ringkasan termin untuk KPI/halaman Finance.
 * `today` berupa `YYYY-MM-DD` (WIB) agar perbandingan tanggal kalender konsisten.
 */
export function summarizePaymentTerms(
  rows: readonly PoCashOutRowView[],
  today: string,
): PaymentTermSummary {
  let totalAmount = ZERO;
  let paidAmount = ZERO;
  let giroOutstandingAmount = ZERO;
  let giroOutstandingCount = 0;
  let overdueAmount = ZERO;

  for (const row of rows) {
    const amount = roundMoney(row.amount, 'amount');
    totalAmount = totalAmount.plus(amount);

    if (row.status === 'LUNAS') {
      paidAmount = paidAmount.plus(amount);
      continue;
    }

    if (row.status === 'GIRO_BEREDAR') {
      giroOutstandingAmount = giroOutstandingAmount.plus(amount);
      giroOutstandingCount += 1;
    }

    if (row.effectiveDate !== null && formatDateOnly(row.effectiveDate) < today) {
      overdueAmount = overdueAmount.plus(amount);
    }
  }

  return {
    totalAmount: roundMoney(totalAmount),
    paidAmount: roundMoney(paidAmount),
    giroOutstandingAmount: roundMoney(giroOutstandingAmount),
    giroOutstandingCount,
    remainingAmount: roundMoney(Decimal.max(totalAmount.minus(paidAmount), ZERO)),
    overdueAmount: roundMoney(overdueAmount),
  };
}

/** Format kalender `YYYY-MM-DD` memakai komponen lokal (konsisten dengan `periodFromDate`). */
export function formatDateOnly(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}
