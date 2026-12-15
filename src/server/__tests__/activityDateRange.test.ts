import { describe, expect, it } from 'vitest';

import { buildActivityDateRange } from '../services/activityDateRange';

describe('buildActivityDateRange — filter tanggal WIB', () => {
  it('mengembalikan null bila kedua tanggal kosong', () => {
    expect(buildActivityDateRange()).toBeNull();
    expect(buildActivityDateRange('', '')).toBeNull();
  });

  it('hanya dateFrom berarti satu tanggal spesifik WIB', () => {
    const range = buildActivityDateRange('2026-12-15');

    expect(range?.gte?.toISOString()).toBe('2026-12-14T17:00:00.000Z');
    expect(range?.lte?.toISOString()).toBe('2026-12-15T16:59:59.999Z');
  });

  it('dateFrom + dateTo menjadi rentang inklusif WIB', () => {
    const range = buildActivityDateRange('2026-12-01', '2026-12-03');

    expect(range?.gte?.toISOString()).toBe('2026-11-30T17:00:00.000Z');
    expect(range?.lte?.toISOString()).toBe('2026-12-03T16:59:59.999Z');
  });

  it('hanya dateTo membatasi hingga akhir hari tersebut WIB', () => {
    const range = buildActivityDateRange(undefined, '2026-12-15');

    expect(range?.gte).toBeUndefined();
    expect(range?.lte?.toISOString()).toBe('2026-12-15T16:59:59.999Z');
  });
});
