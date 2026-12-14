import { getMonth, getYear } from 'date-fns';

/**
 * Periode laporan keuangan.
 * Selalu menggunakan integer `periodYear` dan `periodMonth` (1–12),
 * DILARANG memakai string nama bulan seperti "JAN"/"FEB" untuk pencocokan kolom.
 */
export interface Period {
  periodYear: number;
  periodMonth: number;
}

export function assertPeriod(period: Period, field = 'periode'): void {
  const { periodYear, periodMonth } = period;

  if (!Number.isInteger(periodYear) || periodYear < 1900 || periodYear > 9999) {
    throw new RangeError(`Tahun pada ${field} tidak valid: ${String(periodYear)}.`);
  }

  if (!Number.isInteger(periodMonth) || periodMonth < 1 || periodMonth > 12) {
    throw new RangeError(`Bulan pada ${field} harus 1–12, diterima: ${String(periodMonth)}.`);
  }
}

export function isValidPeriod(value: unknown): value is Period {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<Period>;

  return (
    Number.isInteger(candidate.periodYear) &&
    (candidate.periodYear as number) >= 1900 &&
    (candidate.periodYear as number) <= 9999 &&
    Number.isInteger(candidate.periodMonth) &&
    (candidate.periodMonth as number) >= 1 &&
    (candidate.periodMonth as number) <= 12
  );
}

/** Indeks monotonik periode (tahun * 12 + bulan) untuk pengurutan. */
export function periodIndex(period: Period): number {
  assertPeriod(period);
  return period.periodYear * 12 + period.periodMonth;
}

/** Kunci periode stabil `YYYY-MM` untuk kebutuhan indeks/map, bukan label UI. */
export function periodKey(period: Period): string {
  assertPeriod(period);
  return `${period.periodYear}-${String(period.periodMonth).padStart(2, '0')}`;
}

export function comparePeriod(a: Period, b: Period): number {
  return periodIndex(a) - periodIndex(b);
}

export function isSamePeriod(a: Period, b: Period): boolean {
  return a.periodYear === b.periodYear && a.periodMonth === b.periodMonth;
}

/** Pergeseran bulanan dengan normalisasi tahun otomatis (mis. Des + 1 = Jan tahun berikutnya). */
export function addMonthsToPeriod(period: Period, months: number): Period {
  assertPeriod(period);

  if (!Number.isInteger(months)) {
    throw new RangeError('Jumlah bulan pergeseran harus berupa integer.');
  }

  const shifted = new Date(period.periodYear, period.periodMonth - 1 + months, 1);

  return {
    periodYear: getYear(shifted),
    periodMonth: getMonth(shifted) + 1,
  };
}

/** Rentang periode inklusif; mengembalikan array kosong bila `end` mendahului `start`. */
export function enumeratePeriods(start: Period, end: Period): Period[] {
  assertPeriod(start, 'periode awal');
  assertPeriod(end, 'periode akhir');

  const periods: Period[] = [];
  const endIndex = periodIndex(end);

  for (let index = periodIndex(start); index <= endIndex; index += 1) {
    const year = Math.floor((index - 1) / 12);
    const month = ((index - 1) % 12) + 1;
    periods.push({ periodYear: year, periodMonth: month });
  }

  return periods;
}

/** Ekstraksi periode dari objek Date menggunakan komponen kalender lokal. */
export function periodFromDate(date: Date): Period {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new TypeError('Tanggal tidak valid untuk ekstraksi periode.');
  }

  return {
    periodYear: getYear(date),
    periodMonth: getMonth(date) + 1,
  };
}

/** Urutkan periode naik dan buang duplikat. */
export function uniqueSortedPeriods(periods: readonly Period[]): Period[] {
  const map = new Map<string, Period>();

  for (const period of periods) {
    assertPeriod(period);
    map.set(periodKey(period), period);
  }

  return [...map.values()].sort(comparePeriod);
}
