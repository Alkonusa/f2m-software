import { format, isValid, parseISO } from 'date-fns';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Menormalisasi input tanggal menjadi `Date` pada tengah malam UTC.
 * Kolom PostgreSQL bertipe `date` disimpan tanpa zona waktu, sehingga
 * konversi dilakukan lewat UTC agar tidak bergeser satu hari.
 */
export function toDatabaseDate(value: string | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const parsed = typeof value === 'string' ? parseISO(value) : value;

  if (!isValid(parsed)) {
    throw new RangeError('Nilai tanggal tidak valid (gunakan format YYYY-MM-DD).');
  }

  return new Date(`${format(parsed, 'yyyy-MM-dd')}T00:00:00.000Z`);
}

/** Membaca kolom `@db.Date` menjadi string `YYYY-MM-DD` tanpa pergeseran zona waktu. */
export function formatDatabaseDate(value: Date | null | undefined): string | null {
  if (!value) {
    return null;
  }

  if (Number.isNaN(value.getTime())) {
    return null;
  }

  return `${value.getUTCFullYear()}-${pad2(value.getUTCMonth() + 1)}-${pad2(value.getUTCDate())}`;
}

/** Mengubah `Date` hasil engine menjadi Date tengah malam UTC untuk disimpan. */
export function milestoneToDatabaseDate(value: Date | null): Date | null {
  if (value === null) {
    return null;
  }

  return new Date(`${format(value, 'yyyy-MM-dd')}T00:00:00.000Z`);
}

export function periodIndexFromParts(year: number, month: number): number {
  return year * 12 + month;
}
