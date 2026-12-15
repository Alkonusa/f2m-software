import { parseISO } from 'date-fns';

const WIB_OFFSET = '+07:00';

export interface ActivityDateRange {
  gte?: Date;
  lte?: Date;
}

/**
 * Mengubah filter tanggal `YYYY-MM-DD` (kalender WIB / Asia/Jakarta) menjadi
 * batas waktu absolut untuk kolom `createdAt`.
 *
 * - Hanya `dateFrom`: pencarian satu tanggal spesifik (00:00–23:59:59.999 WIB).
 * - `dateFrom` + `dateTo`: rentang inklusif awal `dateFrom` hingga akhir `dateTo`.
 * - Hanya `dateTo`: seluruh waktu sampai akhir hari `dateTo` WIB.
 */
export function buildActivityDateRange(
  dateFrom?: string | null,
  dateTo?: string | null,
): ActivityDateRange | null {
  const from = dateFrom?.trim() ? dateFrom.trim() : null;
  const to = dateTo?.trim() ? dateTo.trim() : null;

  if (!from && !to) {
    return null;
  }

  const effectiveFrom = from ?? null;
  const effectiveTo = to ?? from;

  return {
    ...(effectiveFrom
      ? { gte: parseISO(`${effectiveFrom}T00:00:00.000${WIB_OFFSET}`) }
      : {}),
    ...(effectiveTo
      ? { lte: parseISO(`${effectiveTo}T23:59:59.999${WIB_OFFSET}`) }
      : {}),
  };
}
