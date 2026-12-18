import { describe, expect, it } from 'vitest';

import { buildProgressComparisonRows } from '../progressComparison';

describe('progressComparison.buildProgressComparisonRows', () => {
  it('menggabungkan rencana dan realisasi per periode dengan deviasi bertanda', () => {
    const rows = buildProgressComparisonRows([
      { periodYear: 2026, periodMonth: 2, rencanaProgress: '40.00', realisasiProgress: '35.50' },
      { periodYear: 2026, periodMonth: 1, rencanaProgress: '20.00' },
      { periodYear: 2026, periodMonth: 3, realisasiProgress: '60.00' },
    ]);

    expect(rows).toEqual([
      { periodYear: 2026, periodMonth: 1, rencana: '20.00', realisasi: null, deviasi: '-20.00' },
      { periodYear: 2026, periodMonth: 2, rencana: '40.00', realisasi: '35.50', deviasi: '-4.50' },
      { periodYear: 2026, periodMonth: 3, rencana: null, realisasi: '60.00', deviasi: '+60.00' },
    ]);
  });

  it('memberi tanda plus saat realisasi lebih maju dari rencana', () => {
    const [row] = buildProgressComparisonRows([
      { periodYear: 2026, periodMonth: 1, rencanaProgress: '10', realisasiProgress: '12.5' },
    ]);

    expect(row).toMatchObject({ rencana: '10.00', realisasi: '12.50', deviasi: '+2.50' });
  });

  it('mengabaikan periode tidak valid dan nilai bukan angka', () => {
    const rows = buildProgressComparisonRows([
      { periodYear: 2026, periodMonth: 1, rencanaProgress: 'bukan-angka' },
      { periodYear: Number.NaN, periodMonth: 2, rencanaProgress: '10' },
      { periodYear: 2026, periodMonth: 13, realisasiProgress: '10' },
      { periodYear: 2026, periodMonth: 3, realisasiProgress: '25' },
    ]);

    expect(rows).toEqual([
      { periodYear: 2026, periodMonth: 1, rencana: null, realisasi: null, deviasi: null },
      { periodYear: 2026, periodMonth: 3, rencana: null, realisasi: '25.00', deviasi: '+25.00' },
    ]);
  });

  it('mengembalikan array kosong untuk input kosong', () => {
    expect(buildProgressComparisonRows([])).toEqual([]);
  });
});
