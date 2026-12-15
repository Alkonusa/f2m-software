import { describe, expect, it } from 'vitest';

import {
  computeClosedPeriodKeys,
  isDateInClosedPeriod,
  isPeriodClosed,
  isScheduleLocked,
} from '../services/periodLock';

describe('periodLock — penguncian periode Snapshot', () => {
  const snapshotDec = { periodYear: 2026, periodMonth: 12, at: new Date(2026, 11, 31) };

  it('menandai periode yang memiliki snapshot sebagai tertutup', () => {
    const closed = computeClosedPeriodKeys([snapshotDec], []);

    expect(isPeriodClosed(2026, 12, closed)).toBe(true);
    expect(isPeriodClosed(2026, 11, closed)).toBe(false);
  });

  it('buka kembali setelah snapshot membuka periode tanpa menghapus snapshot', () => {
    const reopen = {
      periodYear: 2026,
      periodMonth: 12,
      at: new Date(2027, 0, 2),
    };
    const closed = computeClosedPeriodKeys([snapshotDec], [reopen]);

    expect(isPeriodClosed(2026, 12, closed)).toBe(false);
  });

  it('snapshot baru setelah buka kembali mengunci periode lagi', () => {
    const reopen = {
      periodYear: 2026,
      periodMonth: 12,
      at: new Date(2027, 0, 2),
    };
    const newSnapshot = {
      periodYear: 2026,
      periodMonth: 12,
      at: new Date(2027, 0, 5),
    };
    const closed = computeClosedPeriodKeys([snapshotDec, newSnapshot], [reopen]);

    expect(isPeriodClosed(2026, 12, closed)).toBe(true);
  });

  it('termin lunas di periode tertutup atau paidAt bulan tertutup terkunci', () => {
    const closed = new Set(['2026-12']);

    expect(
      isScheduleLocked(
        {
          isPaid: true,
          periodYear: 2026,
          periodMonth: 12,
          paidAt: new Date(2026, 11, 20),
        },
        closed,
      ),
    ).toBe(true);

    expect(
      isScheduleLocked(
        {
          isPaid: true,
          periodYear: 2027,
          periodMonth: 1,
          paidAt: new Date(2026, 11, 20),
        },
        closed,
      ),
    ).toBe(true);

    expect(
      isScheduleLocked(
        {
          isPaid: false,
          periodYear: 2026,
          periodMonth: 12,
          paidAt: null,
        },
        closed,
      ),
    ).toBe(false);

    expect(
      isScheduleLocked(
        {
          isPaid: true,
          periodYear: 2027,
          periodMonth: 1,
          paidAt: new Date(2027, 0, 3),
        },
        closed,
      ),
    ).toBe(false);
  });

  it('mendeteksi tanggal yang jatuh pada bulan tertutup', () => {
    const closed = new Set(['2026-12']);

    expect(isDateInClosedPeriod(new Date(2026, 11, 1), closed)).toBe(true);
    expect(isDateInClosedPeriod(new Date(2026, 10, 30), closed)).toBe(false);
  });
});
