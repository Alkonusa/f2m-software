import { getMonth, getYear } from 'date-fns';

import { db, type DbClient } from '../db';

/**
 * Pesan baku penguncian periode tertutup. Dipakai di seluruh service agar
 * konsisten (HTTP 409 Conflict) saat menyentuh transaksi pada bulan snapshot.
 */
export const LOCKED_PERIOD_MESSAGE =
  'Periode bulan ini sudah ditutup (Snapshot). Status lunas dan nominal transaksi terkunci.';

/**
 * Pesan baku penguncian progres kumulatif. Bulan yang sudah di-approve
 * Keuangan bersifat immutable (HTTP 409) — tidak dapat diubah/dihapus.
 */
export const APPROVED_PROGRESS_MESSAGE =
  'Progres bulan ini sudah di-approve Keuangan dan terkunci permanen.';

/** Progres pada bulan yang periodenya ditutup (Snapshot) juga terkunci. */
export const CLOSED_PROGRESS_MESSAGE =
  'Progres bulan ini berada pada periode yang sudah ditutup (Snapshot) dan terkunci permanen.';

export function periodLockKey(periodYear: number, periodMonth: number): string {
  return `${periodYear}-${String(periodMonth).padStart(2, '0')}`;
}

export interface PeriodStamp {
  periodYear: number;
  periodMonth: number;
  at: Date;
}

/**
 * Menentukan periode yang berstatus tertutup dari riwayat snapshot & re-open.
 * Periode dianggap tertutup bila snapshot terakhirnya lebih baru daripada
 * catatan buka-kembali terakhir (atau belum pernah dibuka kembali).
 */
export function computeClosedPeriodKeys(
  snapshots: readonly PeriodStamp[],
  reopens: readonly PeriodStamp[],
): Set<string> {
  const latestSnapshot = new Map<string, number>();

  for (const snapshot of snapshots) {
    const key = periodLockKey(snapshot.periodYear, snapshot.periodMonth);
    const timestamp = snapshot.at.getTime();

    if (timestamp > (latestSnapshot.get(key) ?? Number.NEGATIVE_INFINITY)) {
      latestSnapshot.set(key, timestamp);
    }
  }

  const latestReopen = new Map<string, number>();

  for (const reopen of reopens) {
    const key = periodLockKey(reopen.periodYear, reopen.periodMonth);
    const timestamp = reopen.at.getTime();

    if (timestamp > (latestReopen.get(key) ?? Number.NEGATIVE_INFINITY)) {
      latestReopen.set(key, timestamp);
    }
  }

  const closed = new Set<string>();

  for (const [key, snapshotAt] of latestSnapshot) {
    const reopenAt = latestReopen.get(key);

    if (reopenAt === undefined || snapshotAt > reopenAt) {
      closed.add(key);
    }
  }

  return closed;
}

/** Mengambil seluruh periode tertutup milik proyek (Snapshot & re-open). */
export async function getClosedPeriodKeys(
  projectId: string,
  client: DbClient = db,
): Promise<Set<string>> {
  const [snapshots, reopens] = await Promise.all([
    client.periodSnapshot.findMany({
      where: { projectId },
      select: { periodYear: true, periodMonth: true, createdAt: true },
    }),
    client.periodReopen.findMany({
      where: { projectId },
      select: { periodYear: true, periodMonth: true, reopenedAt: true },
    }),
  ]);

  return computeClosedPeriodKeys(
    snapshots.map((snapshot) => ({
      periodYear: snapshot.periodYear,
      periodMonth: snapshot.periodMonth,
      at: snapshot.createdAt,
    })),
    reopens.map((reopen) => ({
      periodYear: reopen.periodYear,
      periodMonth: reopen.periodMonth,
      at: reopen.reopenedAt,
    })),
  );
}

export function isPeriodClosed(
  periodYear: number,
  periodMonth: number,
  closedPeriodKeys: ReadonlySet<string>,
): boolean {
  return closedPeriodKeys.has(periodLockKey(periodYear, periodMonth));
}

export function isDateInClosedPeriod(
  date: Date,
  closedPeriodKeys: ReadonlySet<string>,
): boolean {
  return closedPeriodKeys.has(periodLockKey(getYear(date), getMonth(date) + 1));
}

export interface LockableSchedule {
  isPaid: boolean;
  periodYear: number;
  periodMonth: number;
  paidAt?: Date | null;
}

/**
 * Termin terkunci bila sudah lunas (`isPaid = true`) dan periode jadwalnya
 * atau bulan tanggal bayarnya sudah ditutup (Snapshot).
 */
export function isScheduleLocked(
  schedule: LockableSchedule,
  closedPeriodKeys: ReadonlySet<string>,
): boolean {
  if (!schedule.isPaid) {
    return false;
  }

  if (isPeriodClosed(schedule.periodYear, schedule.periodMonth, closedPeriodKeys)) {
    return true;
  }

  return schedule.paidAt !== null && schedule.paidAt !== undefined
    ? isDateInClosedPeriod(schedule.paidAt, closedPeriodKeys)
    : false;
}
