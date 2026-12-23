import { describe, expect, it } from 'vitest';

import {
  FORM_NUMBER_MAX_LENGTH,
  isValidFormNumber,
  normalizeFormNumber,
  validateFormNumber,
} from '../documentNumber';

describe('normalizeFormNumber', () => {
  it('merapikan spasi dan mengubah ke huruf besar', () => {
    expect(normalizeFormNumber('  fpb/01/  ati-sby  ')).toBe('FPB/01/ ATI-SBY');
  });
});

describe('validateFormNumber', () => {
  it('menolak nomor kosong', () => {
    expect(validateFormNumber('   ')).toBe('Nomor formulir wajib diisi.');
  });

  it('menolak nomor terlalu pendek', () => {
    expect(validateFormNumber('A')).toBe('Nomor formulir minimal 3 karakter.');
  });

  it('menolak nomor terlalu panjang', () => {
    expect(validateFormNumber('A'.repeat(FORM_NUMBER_MAX_LENGTH + 1))).toBe(
      `Nomor formulir maksimal ${FORM_NUMBER_MAX_LENGTH} karakter.`,
    );
  });

  it('menolak karakter berbahaya', () => {
    expect(validateFormNumber('FPB/01/<script>')).toContain('hanya boleh berisi');
  });

  it('menerima nomor formulir kertas yang umum', () => {
    expect(validateFormNumber('001/FPB-P/ATI-SBY/12-2026')).toBeNull();
    expect(validateFormNumber('TTM-012/2026 (Gudang A)')).toBeNull();
  });
});

describe('isValidFormNumber', () => {
  it('mengikuti hasil validasi', () => {
    expect(isValidFormNumber('FPMP/007/ATI-SBY/12-26')).toBe(true);
    expect(isValidFormNumber('')).toBe(false);
  });
});
