import { describe, expect, it } from 'vitest';

import { generateTemporaryPassword, TEMPORARY_PASSWORD_LENGTH } from '../auth/password';

describe('Password sementara Admin', () => {
  it('membuat password dengan panjang baku 12 karakter', () => {
    expect(TEMPORARY_PASSWORD_LENGTH).toBe(12);
    expect(generateTemporaryPassword()).toHaveLength(12);
  });

  it('selalu memuat huruf besar, huruf kecil, dan angka', () => {
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const password = generateTemporaryPassword();

      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/[0-9]/);
    }
  });

  it('hanya memakai karakter aman tanpa huruf/angka ambigu', () => {
    for (let attempt = 0; attempt < 25; attempt += 1) {
      expect(generateTemporaryPassword()).not.toMatch(/[O0Il1]/);
    }
  });

  it('menghasilkan password yang berbeda pada setiap pemanggilan', () => {
    const samples = new Set(Array.from({ length: 50 }, () => generateTemporaryPassword()));

    expect(samples.size).toBe(50);
  });

  it('tetap menghormati panjang minimal 8 karakter', () => {
    expect(generateTemporaryPassword(4)).toHaveLength(8);
  });
});
