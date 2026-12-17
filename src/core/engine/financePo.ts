import Decimal from 'decimal.js';
import { differenceInCalendarDays, parseISO } from 'date-fns';

/**
 * Kalkulasi murni ringkasan PO lintas proyek (Finance → Semua PO).
 *
 * Folder `src/core/engine` tidak boleh mengimpor Prisma/React/Next. Semua
 * nominal memakai `decimal.js` dan tanggal memakai `date-fns`.
 */

export const FINANCE_PO_STATUSES = [
  'FORECAST',
  'LUNAS',
  'OVERDUE',
  'JATUH_TEMPO',
  'SEBAGIAN',
  'BELUM_DIBAYAR',
] as const;

export type FinancePoStatus = (typeof FINANCE_PO_STATUSES)[number];

/** Ambang "jatuh tempo dekat": tagihan dengan sisa hari ≤ 14 ditandai. */
export const FINANCE_PO_DUE_SOON_DAYS = 14;

export type FinancePoPaymentType = 'DP' | 'PELUNASAN';
export type FinancePoPaymentMethod = 'TRANSFER' | 'GIRO' | 'CASH';
export type FinancePoTermStatus = 'BELUM_BAYAR' | 'GIRO_BEREDAR' | 'LUNAS';

export interface FinancePoScheduleInput {
  paymentType: FinancePoPaymentType;
  amount: Decimal.Value;
  isPaid: boolean;
  /** Tanggal efektif/jatuh tempo `YYYY-MM-DD` atau `null`. */
  dueDate: string | null;
  /** Label termin (mis. "DP", "Pelunasan Produksi") bila sumbernya `PoPaymentTerm`. */
  label?: string | null;
  paymentMethod?: FinancePoPaymentMethod | null;
  termStatus?: FinancePoTermStatus | null;
}

export interface FinancePoSummaryInput {
  poValue: Decimal.Value;
  isForecast: boolean;
  schedules: FinancePoScheduleInput[];
}

export interface FinancePoSummary {
  poValue: string;
  paidAmount: string;
  remainingAmount: string;
  nextDueDate: string | null;
  nextDuePaymentType: FinancePoPaymentType | null;
  nextDueLabel: string | null;
  daysUntilDue: number | null;
  dueSoonOrOverdueAmount: string;
  giroOutstandingAmount: string;
  status: FinancePoStatus;
}

/** Selisih hari kalender antara dua tanggal `YYYY-MM-DD` (tanpa pergeseran zona). */
export function daysBetweenDateOnly(from: string, to: string): number {
  return differenceInCalendarDays(parseISO(to), parseISO(from));
}

function toMoney(value: Decimal): string {
  return value.toFixed(2);
}

/**
 * Menghitung status, nilai dibayar/sisa, termin berikutnya, dan nominal yang
 * jatuh tempo dekat/overdue untuk satu item PO.
 */
export function summarizeFinancePo(
  input: FinancePoSummaryInput,
  today: string,
): FinancePoSummary {
  const poValue = new Decimal(input.poValue);

  const schedules = input.schedules.map((schedule) => ({
    ...schedule,
    amount: new Decimal(schedule.amount),
    daysUntilDue:
      schedule.dueDate === null ? null : daysBetweenDateOnly(today, schedule.dueDate),
  }));

  const paidAmount = schedules
    .filter((schedule) => schedule.isPaid)
    .reduce((total, schedule) => total.plus(schedule.amount), new Decimal(0));

  const remainingAmount = Decimal.max(poValue.minus(paidAmount), new Decimal(0));

  const unpaid = schedules
    .filter((schedule) => !schedule.isPaid)
    .sort((left, right) => {
      if (left.dueDate === null && right.dueDate === null) return 0;
      if (left.dueDate === null) return 1;
      if (right.dueDate === null) return -1;
      return left.dueDate.localeCompare(right.dueDate);
    });

  const next = unpaid[0] ?? null;
  const daysUntilDue = next?.daysUntilDue ?? null;

  const dueSoonOrOverdueAmount = unpaid
    .filter(
      (schedule) =>
        schedule.daysUntilDue !== null &&
        schedule.daysUntilDue <= FINANCE_PO_DUE_SOON_DAYS,
    )
    .reduce((total, schedule) => total.plus(schedule.amount), new Decimal(0));

  const giroOutstandingAmount = schedules
    .filter((schedule) => schedule.termStatus === 'GIRO_BEREDAR' || (schedule.paymentMethod === 'GIRO' && !schedule.isPaid && schedule.termStatus !== 'BELUM_BAYAR'))
    .reduce((total, schedule) => total.plus(schedule.amount), new Decimal(0));

  let status: FinancePoStatus;

  if (input.isForecast) {
    status = 'FORECAST';
  } else if (remainingAmount.lte(0)) {
    status = 'LUNAS';
  } else if (daysUntilDue !== null && daysUntilDue < 0) {
    status = 'OVERDUE';
  } else if (daysUntilDue !== null && daysUntilDue <= FINANCE_PO_DUE_SOON_DAYS) {
    status = 'JATUH_TEMPO';
  } else if (paidAmount.gt(0)) {
    status = 'SEBAGIAN';
  } else {
    status = 'BELUM_DIBAYAR';
  }

  return {
    poValue: toMoney(poValue),
    paidAmount: toMoney(paidAmount),
    remainingAmount: toMoney(remainingAmount),
    nextDueDate: next?.dueDate ?? null,
    nextDuePaymentType: next?.paymentType ?? null,
    nextDueLabel:
      next === null
        ? null
        : (next.label ?? (next.paymentType === 'DP' ? 'DP' : 'Pelunasan')),
    daysUntilDue,
    dueSoonOrOverdueAmount: toMoney(dueSoonOrOverdueAmount),
    giroOutstandingAmount: toMoney(giroOutstandingAmount),
    status,
  };
}

export interface FinancePoKpiInput {
  isForecast: boolean;
  status: FinancePoStatus;
  poValue: Decimal.Value;
  paidAmount: Decimal.Value;
  remainingAmount: Decimal.Value;
  dueSoonOrOverdueAmount: Decimal.Value;
  giroOutstandingAmount?: Decimal.Value;
}

export interface FinancePoKpiSummary {
  totalActivePoValue: string;
  totalPaid: string;
  totalGiroOutstanding: string;
  giroOutstandingCount: number;
  remainingDebt: string;
  dueOrOverdueAmount: string;
  activePoCount: number;
  overduePoCount: number;
  dueSoonPoCount: number;
}

/**
 * Agregasi 4 KPI halaman Semua PO. PO forecast tidak dihitung sebagai PO
 * aktif (tetap tampil di tabel) agar tidak terjadi pencampuran rencana vs
 * komitmen resmi.
 */
export function summarizeFinancePoKpis(rows: FinancePoKpiInput[]): FinancePoKpiSummary {
  const active = rows.filter((row) => !row.isForecast);

  const totals = active.reduce(
    (accumulator, row) => ({
      poValue: accumulator.poValue.plus(row.poValue),
      paid: accumulator.paid.plus(row.paidAmount),
      giro: accumulator.giro.plus(row.giroOutstandingAmount ?? 0),
      remaining: accumulator.remaining.plus(row.remainingAmount),
      due: accumulator.due.plus(row.dueSoonOrOverdueAmount),
    }),
    {
      poValue: new Decimal(0),
      paid: new Decimal(0),
      giro: new Decimal(0),
      remaining: new Decimal(0),
      due: new Decimal(0),
    },
  );

  return {
    totalActivePoValue: toMoney(totals.poValue),
    totalPaid: toMoney(totals.paid),
    totalGiroOutstanding: toMoney(totals.giro),
    giroOutstandingCount: active.filter(
      (row) => new Decimal(row.giroOutstandingAmount ?? 0).gt(0),
    ).length,
    remainingDebt: toMoney(totals.remaining),
    dueOrOverdueAmount: toMoney(totals.due),
    activePoCount: active.length,
    overduePoCount: active.filter((row) => row.status === 'OVERDUE').length,
    dueSoonPoCount: active.filter((row) => row.status === 'JATUH_TEMPO').length,
  };
}

export const FINANCE_PO_STATUS_PRIORITY: Record<FinancePoStatus, number> = {
  OVERDUE: 0,
  JATUH_TEMPO: 1,
  SEBAGIAN: 2,
  BELUM_DIBAYAR: 3,
  LUNAS: 4,
  FORECAST: 5,
};

/** Urutan tabel: yang paling mendesak (overdue) lebih dulu, lalu jatuh tempo terdekat. */
export function compareFinancePoRows(
  left: { status: FinancePoStatus; nextDueDate: string | null },
  right: { status: FinancePoStatus; nextDueDate: string | null },
): number {
  const byStatus =
    FINANCE_PO_STATUS_PRIORITY[left.status] - FINANCE_PO_STATUS_PRIORITY[right.status];

  if (byStatus !== 0) {
    return byStatus;
  }

  return (left.nextDueDate ?? '9999-12-31').localeCompare(right.nextDueDate ?? '9999-12-31');
}

// ---------------------------------------------------------------------------
// Tampilan Per Termin / Jadwal Bayar (lintas proyek)
// ---------------------------------------------------------------------------

export type FinancePoTermDisplayStatus =
  | 'BELUM_BAYAR'
  | 'GIRO_BEREDAR'
  | 'LUNAS'
  | 'OVERDUE';

export interface FinancePoTermKpiInput {
  poId: string;
  poNumber: string | null;
  isForecast: boolean;
  projectStatus: string;
  displayStatus: FinancePoTermDisplayStatus;
  amount: Decimal.Value;
  daysUntilDue: number | null;
}

/**
 * KPI mode Per Termin: seluruh nominal dijumlahkan dari baris termin yang
 * lolos filter. PO forecast & proyek ARSIP dikecualikan dari KPI aktif.
 */
export function summarizeFinancePoTermKpis(rows: FinancePoTermKpiInput[]): FinancePoKpiSummary {
  const active = rows.filter((row) => !row.isForecast && row.projectStatus !== 'ARSIP');

  let total = new Decimal(0);
  let paid = new Decimal(0);
  let giro = new Decimal(0);
  let due = new Decimal(0);
  const activePoIds = new Set<string>();
  const overduePoIds = new Set<string>();
  const dueSoonPoIds = new Set<string>();
  let giroCount = 0;

  for (const row of active) {
    const amount = new Decimal(row.amount);
    total = total.plus(amount);
    activePoIds.add(row.poId);

    if (row.displayStatus === 'LUNAS') {
      paid = paid.plus(amount);
      continue;
    }

    if (row.displayStatus === 'GIRO_BEREDAR') {
      giro = giro.plus(amount);
      giroCount += 1;
    }

    if (row.displayStatus === 'OVERDUE') {
      due = due.plus(amount);
      overduePoIds.add(row.poId);
    } else if (
      row.daysUntilDue !== null &&
      row.daysUntilDue >= 0 &&
      row.daysUntilDue <= FINANCE_PO_DUE_SOON_DAYS
    ) {
      due = due.plus(amount);
      dueSoonPoIds.add(row.poId);
    }
  }

  return {
    totalActivePoValue: toMoney(total),
    totalPaid: toMoney(paid),
    totalGiroOutstanding: toMoney(giro),
    giroOutstandingCount: giroCount,
    remainingDebt: toMoney(Decimal.max(total.minus(paid), new Decimal(0))),
    dueOrOverdueAmount: toMoney(due),
    activePoCount: activePoIds.size,
    overduePoCount: overduePoIds.size,
    dueSoonPoCount: dueSoonPoIds.size,
  };
}

const TERM_STATUS_PRIORITY: Record<FinancePoTermDisplayStatus, number> = {
  OVERDUE: 0,
  BELUM_BAYAR: 1,
  GIRO_BEREDAR: 2,
  LUNAS: 3,
};

/** Urutan tabel termin: overdue dulu, lalu tanggal efektif terdekat. */
export function compareFinancePoTermRows(
  left: { displayStatus: FinancePoTermDisplayStatus; effectiveDate: string | null },
  right: { displayStatus: FinancePoTermDisplayStatus; effectiveDate: string | null },
): number {
  const byStatus =
    TERM_STATUS_PRIORITY[left.displayStatus] - TERM_STATUS_PRIORITY[right.displayStatus];

  if (byStatus !== 0) {
    return byStatus;
  }

  return (left.effectiveDate ?? '9999-12-31').localeCompare(right.effectiveDate ?? '9999-12-31');
}
