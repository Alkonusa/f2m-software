import { describe, expect, it } from 'vitest';

import {
  calculateMilestones,
  formatIsoDate,
  formatMilestones,
  parseCalendarDate,
  DEFAULT_LEAD_TIME_SETTINGS,
} from '../scheduler';

describe('scheduler.calculateMilestones', () => {
  it('menghitung 5 milestone mundur dengan lead-time default proyek', () => {
    const result = calculateMilestones({
      mosTargetDate: '2026-05-20',
      productionLeadDays: 10,
      settlementTermDays: 30,
    });

    expect(formatIsoDate(result.productionStartDate)).toBe('2026-05-10');
    expect(formatIsoDate(result.maxApprovalDate)).toBe('2026-04-20');
    expect(formatIsoDate(result.maxPoDate)).toBe('2026-04-22');
    expect(formatIsoDate(result.dpDueDate)).toBe('2026-04-25');
    expect(formatIsoDate(result.giroDate)).toBe('2026-05-18');
    expect(formatIsoDate(result.settlementDueDate)).toBe('2026-06-17');
  });

  it('menggunakan default 20/18/15/2 hari bila konfigurasi tidak diberikan', () => {
    expect(DEFAULT_LEAD_TIME_SETTINGS).toEqual({
      approvalLeadDays: 20,
      poLeadDays: 18,
      dpLeadDays: 15,
      giroLeadDays: 2,
    });

    const result = calculateMilestones({ mosTargetDate: '2026-05-20' });

    expect(formatIsoDate(result.maxApprovalDate)).toBe('2026-04-30');
    expect(formatIsoDate(result.maxPoDate)).toBe('2026-05-02');
    expect(formatIsoDate(result.dpDueDate)).toBe('2026-05-05');
    expect(formatIsoDate(result.giroDate)).toBe('2026-05-18');
    expect(formatIsoDate(result.settlementDueDate)).toBe('2026-05-18');
  });

  it('menghormati override lead-time sebagian (partial override)', () => {
    const result = calculateMilestones({
      mosTargetDate: '2026-05-20',
      productionLeadDays: 5,
      settlementTermDays: 14,
      leadTimes: { poLeadDays: 10 },
    });

    expect(formatIsoDate(result.maxApprovalDate)).toBe('2026-04-25');
    expect(formatIsoDate(result.maxPoDate)).toBe('2026-05-05');
    expect(formatIsoDate(result.dpDueDate)).toBe('2026-04-30');
    expect(formatIsoDate(result.giroDate)).toBe('2026-05-18');
    expect(formatIsoDate(result.settlementDueDate)).toBe('2026-06-01');
  });

  it('mendukung lead-time kustom lintas tahun dan tahun kabisat', () => {
    const crossYear = calculateMilestones({
      mosTargetDate: '2027-01-05',
      productionLeadDays: 10,
      settlementTermDays: 30,
    });

    expect(formatIsoDate(crossYear.maxApprovalDate)).toBe('2026-12-06');
    expect(formatIsoDate(crossYear.maxPoDate)).toBe('2026-12-08');
    expect(formatIsoDate(crossYear.dpDueDate)).toBe('2026-12-11');
    expect(formatIsoDate(crossYear.giroDate)).toBe('2027-01-03');
    expect(formatIsoDate(crossYear.settlementDueDate)).toBe('2027-02-02');

    const leapYear = calculateMilestones({ mosTargetDate: '2028-03-01' });
    expect(formatIsoDate(leapYear.giroDate)).toBe('2028-02-28');
  });

  it('mengembalikan seluruh milestone null bila mosTargetDate null/undefined', () => {
    for (const mosTargetDate of [null, undefined]) {
      const result = calculateMilestones({ mosTargetDate, productionLeadDays: 10 });

      expect(result).toEqual({
        mosTargetDate: null,
        productionStartDate: null,
        maxApprovalDate: null,
        maxPoDate: null,
        dpDueDate: null,
        giroDate: null,
        settlementDueDate: null,
      });
    }
  });

  it('tidak memutasi objek Date input', () => {
    const input = new Date(2026, 4, 20, 15, 45, 0);
    const snapshot = input.getTime();

    const result = calculateMilestones({ mosTargetDate: input });

    expect(input.getTime()).toBe(snapshot);
    expect(result.mosTargetDate).not.toBe(input);
    expect(result.mosTargetDate?.getTime()).toBe(new Date(2026, 4, 20).getTime());
  });

  it('mem-parse string ISO menjadi awal hari kalender', () => {
    const parsed = parseCalendarDate('2026-12-31T10:00:00');
    expect(parsed.getHours()).toBe(0);
    expect(parsed.getMinutes()).toBe(0);
    expect(formatIsoDate(parsed)).toBe('2026-12-31');
  });

  it('memformat hasil milestone menjadi string yyyy-MM-dd', () => {
    const formatted = formatMilestones(calculateMilestones({ mosTargetDate: '2026-05-20' }));

    expect(formatted).toEqual({
      mosTargetDate: '2026-05-20',
      productionStartDate: '2026-05-20',
      maxApprovalDate: '2026-04-30',
      maxPoDate: '2026-05-02',
      dpDueDate: '2026-05-05',
      giroDate: '2026-05-18',
      settlementDueDate: '2026-05-18',
    });
  });

  it('menolak tanggal tidak valid dan durasi negatif/pecahan', () => {
    expect(() => calculateMilestones({ mosTargetDate: 'bukan-tanggal' })).toThrow(RangeError);
    expect(() => calculateMilestones({ mosTargetDate: '2026-05-20', productionLeadDays: -1 })).toThrow(
      RangeError,
    );
    expect(() => calculateMilestones({ mosTargetDate: '2026-05-20', settlementTermDays: 2.5 })).toThrow(
      RangeError,
    );
    expect(() =>
      calculateMilestones({ mosTargetDate: '2026-05-20', leadTimes: { giroLeadDays: -2 } }),
    ).toThrow(RangeError);
  });
});
