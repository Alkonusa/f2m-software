import Decimal from 'decimal.js';

import { ZERO } from './decimal';
import { comparePeriod, isValidPeriod, type Period } from './period';

/**
 * Perbandingan progres kumulatif Rencana vs Realisasi per periode.
 *
 * - `rencanaProgress`   : persentase kumulatif dari Rencana Progres Kumulatif.
 * - `realisasiProgress`: persentase kumulatif dari Realisasi Progres Kumulatif.
 * - `deviasi`          : `realisasi − rencana` (positif = realisasi lebih maju).
 *
 * Modul ini murni: tanpa React/Next/Prisma/I/O.
 */

export interface ProgressComparisonInput extends Period {
  rencanaProgress?: string | number | null;
  realisasiProgress?: string | number | null;
}

export interface ProgressComparisonRow extends Period {
  /** Persentase kumulatif rencana ("20.00") atau null bila belum diisi. */
  rencana: string | null;
  /** Persentase kumulatif realisasi ("15.00") atau null bila belum diisi. */
  realisasi: string | null;
  /** `realisasi − rencana` dengan tanda +/- ("+5.00", "-5.00") atau null. */
  deviasi: string | null;
}

function safePercent(value: string | number | null | undefined): Decimal | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  try {
    const parsed = new Decimal(value);
    return parsed.isFinite() ? parsed : null;
  } catch {
    return null;
  }
}

function formatDeviation(value: Decimal): string {
  const fixed = value.toFixed(2);
  return value.gt(0) ? `+${fixed}` : fixed;
}

/**
 * Gabungkan entri rencana dan realisasi (boleh terpisah per periode) menjadi
 * baris tabel `Periode | Rencana (%) | Realisasi (%) | Deviasi (+/- %)`.
 * Entri dengan periode tidak valid diabaikan; nilai kosong dianggap belum ada.
 */
export function buildProgressComparisonRows(
  entries: readonly ProgressComparisonInput[],
): ProgressComparisonRow[] {
  const map = new Map<
    string,
    { period: Period; rencana: Decimal | null; realisasi: Decimal | null }
  >();

  for (const entry of entries) {
    if (!isValidPeriod(entry)) {
      continue;
    }

    const key = `${entry.periodYear}-${String(entry.periodMonth).padStart(2, '0')}`;
    const existing = map.get(key) ?? {
      period: { periodYear: entry.periodYear, periodMonth: entry.periodMonth },
      rencana: null,
      realisasi: null,
    };
    const rencana = safePercent(entry.rencanaProgress);
    const realisasi = safePercent(entry.realisasiProgress);

    if (rencana !== null) {
      existing.rencana = rencana;
    }

    if (realisasi !== null) {
      existing.realisasi = realisasi;
    }

    map.set(key, existing);
  }

  return [...map.values()]
    .sort((left, right) => comparePeriod(left.period, right.period))
    .map((row) => {
      const deviasi =
        row.rencana === null && row.realisasi === null
          ? null
          : (row.realisasi ?? ZERO).minus(row.rencana ?? ZERO);

      return {
        periodYear: row.period.periodYear,
        periodMonth: row.period.periodMonth,
        rencana: row.rencana === null ? null : row.rencana.toFixed(2),
        realisasi: row.realisasi === null ? null : row.realisasi.toFixed(2),
        deviasi: deviasi === null ? null : formatDeviation(deviasi),
      };
    });
}
