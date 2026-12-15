import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';

const currencyFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const currencyExactFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const decimalFormatter = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const percentFormatter = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Format Rupiah ringkas (tanpa sen) untuk tampilan tabel dan KPI. */
export function formatCurrency(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return currencyFormatter.format(0);
  }

  return currencyFormatter.format(Number(value));
}

/** Format Rupiah dengan dua desimal (dipakai pada rincian audit/snapshot). */
export function formatCurrencyExact(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return currencyExactFormatter.format(0);
  }

  return currencyExactFormatter.format(Number(value));
}

export function formatDecimal(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '0';
  }

  return decimalFormatter.format(Number(value));
}

export function formatPercent(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '0%';
  }

  return `${percentFormatter.format(Number(value))}%`;
}

/** Label periode dari pasangan integer — bukan dari pencocokan nama bulan. */
export function periodLabel(year: number, month: number, variant: 'short' | 'long' = 'short'): string {
  const date = new Date(year, month - 1, 1);

  return format(date, variant === 'short' ? 'MMM yy' : 'MMMM yyyy', { locale: localeId });
}

export function periodKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** Nama bulan (label tampilan) — pencocokan periode tetap memakai integer. */
export function monthName(month: number): string {
  return format(new Date(2026, month - 1, 1), 'MMMM', { locale: localeId });
}

/** Format tanggal `YYYY-MM-DD` tanpa pergeseran zona waktu. */
export function formatDate(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }

  const parts = value.slice(0, 10).split('-').map(Number);

  if (parts.length !== 3 || parts.some((part) => Number.isNaN(part))) {
    return value;
  }

  const [year, month, day] = parts;

  return format(new Date(year, month - 1, day), 'd MMM yyyy', { locale: localeId });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }

  return format(new Date(value), 'd MMM yyyy • HH:mm', { locale: localeId });
}

const WIB_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Format tanggal & jam sesuai zona waktu WIB, mis. `15 Des 2026, 14:32 WIB`. */
export function formatDateTimeWib(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  const parts = WIB_DATE_TIME_FORMATTER.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((item) => item.type === type)?.value ?? '';

  return `${part('day')} ${part('month')} ${part('year')}, ${part('hour')}:${part('minute')} WIB`;
}

/** Memangkas angka persentase agar rapi di input (mis. 12.5000 -> 12.5). */
export function trimNumericString(value: string): string {
  if (value === '') {
    return '';
  }

  return value.includes('.') ? value.replace(/0+$/u, '').replace(/\.$/u, '') : value;
}
