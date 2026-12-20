import { describe, expect, it } from 'vitest';

import {
  buildMaterialRequestNumber,
  formatDocumentPeriod,
  isQtyWithinRemaining,
  normalizeDocumentSegment,
  remainingBudgetQty,
  sumDecimal,
  wibPeriodParts,
} from '../operational';

describe('nomor FPB', () => {
  it('menghasilkan format yang sama dengan contoh dokumen pengguna', () => {
    expect(
      buildMaterialRequestNumber({
        sequence: 222,
        type: 'MATERIAL_UTAMA',
        subjectCode: 'RSPK',
        periodYear: 2022,
        periodMonth: 1,
      }),
    ).toBe('0222/FPB-P/RSPK/ATI-SBY/01-22');

    expect(
      buildMaterialRequestNumber({
        sequence: 163,
        type: 'MATERIAL_BANTU',
        subjectCode: 'SPF',
        periodYear: 2026,
        periodMonth: 12,
      }),
    ).toBe('0163/FPB-MB/SPF/ATI-SBY/12-26');

    expect(
      buildMaterialRequestNumber({
        sequence: 349,
        type: 'NON_PROJECT',
        subjectCode: 'RSPK',
        secondarySubjectCode: 'FARHAN',
        periodYear: 2026,
        periodMonth: 12,
      }),
    ).toBe('0349/FPB-NP/RSPK/FARHAN/ATI-SBY/12-26');
  });

  it('memberi padding 4 digit dan menolak urutan tidak valid', () => {
    const base = {
      type: 'MATERIAL_UTAMA',
      subjectCode: 'PRJ',
      periodYear: 2026,
      periodMonth: 6,
    } as const;

    expect(buildMaterialRequestNumber({ ...base, sequence: 1 })).toBe(
      '0001/FPB-P/PRJ/ATI-SBY/06-26',
    );
    expect(buildMaterialRequestNumber({ ...base, sequence: 12 })).toBe(
      '0012/FPB-P/PRJ/ATI-SBY/06-26',
    );
    expect(buildMaterialRequestNumber({ ...base, sequence: 12345 })).toBe(
      '12345/FPB-P/PRJ/ATI-SBY/06-26',
    );
    expect(() => buildMaterialRequestNumber({ ...base, sequence: 0 })).toThrow(RangeError);
    expect(() => buildMaterialRequestNumber({ ...base, sequence: -3 })).toThrow(RangeError);
  });

  it('memakai branch default ATI-SBY dan bisa diganti', () => {
    const base = {
      sequence: 7,
      type: 'NON_PROJECT',
      subjectCode: 'FARHAN',
      periodYear: 2026,
      periodMonth: 12,
    } as const;

    expect(buildMaterialRequestNumber(base)).toContain('/ATI-SBY/');

    expect(buildMaterialRequestNumber({ ...base, branch: 'ATI-JKT' })).toBe(
      '0007/FPB-NP/FARHAN/ATI-JKT/12-26',
    );
  });
});

describe('segmen dokumen', () => {
  it('menormalkan nama menjadi huruf besar tanpa spasi ganda', () => {
    expect(normalizeDocumentSegment('FARHAN')).toBe('FARHAN');
    expect(normalizeDocumentSegment('  farhan  ')).toBe('FARHAN');
    expect(normalizeDocumentSegment('PT. Maju  Jaya')).toBe('PT-MAJU-JAYA');
    expect(normalizeDocumentSegment('Café — Proyek')).toBe('CAFE-PROYEK');
    expect(normalizeDocumentSegment('---')).toBe('TANPA-KODE');
  });

  it('memformat periode bulan-tahun dua digit', () => {
    expect(formatDocumentPeriod(2022, 1)).toBe('01-22');
    expect(formatDocumentPeriod(2026, 12)).toBe('12-26');
    expect(formatDocumentPeriod(2030, 7)).toBe('07-30');
    expect(() => formatDocumentPeriod(2026, 0)).toThrow(RangeError);
    expect(() => formatDocumentPeriod(2026, 13)).toThrow(RangeError);
  });
});

describe('periode WIB', () => {
  it('memakai kalender WIB saat melewati batas tahun UTC', () => {
    // 31 Des 2026 18:00 UTC = 1 Jan 2027 01:00 WIB
    expect(wibPeriodParts(new Date('2026-12-31T18:00:00.000Z'))).toEqual({
      periodYear: 2027,
      periodMonth: 1,
    });

    // 31 Des 2026 16:59 UTC = 31 Des 2026 23:59 WIB
    expect(wibPeriodParts(new Date('2026-12-31T16:59:00.000Z'))).toEqual({
      periodYear: 2026,
      periodMonth: 12,
    });
  });
});

describe('qty budget dan penjumlahan desimal', () => {
  it('menghitung sisa budget tanpa nilai negatif', () => {
    expect(remainingBudgetQty('100', '40').toFixed(4)).toBe('60.0000');
    expect(remainingBudgetQty('100').toFixed(4)).toBe('100.0000');
    expect(remainingBudgetQty('100', '130').toFixed(4)).toBe('0.0000');
  });

  it('memvalidasi qty terhadap sisa', () => {
    expect(isQtyWithinRemaining('10', '10')).toBe(true);
    expect(isQtyWithinRemaining('10.5', '10')).toBe(false);
    expect(isQtyWithinRemaining('0', '10')).toBe(false);
    expect(isQtyWithinRemaining('-1', '10')).toBe(false);
  });

  it('menjumlahkan tanpa galat float', () => {
    expect(sumDecimal(['0.1', '0.2']).toFixed(4)).toBe('0.3000');
    expect(sumDecimal([]).toFixed(4)).toBe('0.0000');
  });
});
