import { describe, expect, it } from 'vitest';

import { normalizeUsername } from '../auth/authenticate';
import { changePasswordSchema, userCreateSchema, userUpdateSchema } from '../validation/user';

describe('Autentikasi username', () => {
  it('menormalisasi username menjadi huruf kecil tanpa spasi tepi', () => {
    expect(normalizeUsername('  Admin ')).toBe('admin');
    expect(normalizeUsername('Budi.Santoso')).toBe('budi.santoso');
  });
});

describe('Validasi form anggota', () => {
  it('menerima payload tambah anggota yang valid dan menormalkan username', () => {
    const parsed = userCreateSchema.parse({
      name: 'Budi Santoso',
      username: '  Budi.Santoso ',
      password: 'rahasia123',
      role: 'PURCHASING',
    });

    expect(parsed.username).toBe('budi.santoso');
    expect(parsed.role).toBe('PURCHASING');
    expect(parsed.email).toBeUndefined();
  });

  it('menolak username terlalu pendek atau memuat karakter terlarang', () => {
    expect(() =>
      userCreateSchema.parse({
        name: 'Budi Santoso',
        username: 'bu',
        password: 'rahasia123',
        role: 'PURCHASING',
      }),
    ).toThrow();

    expect(() =>
      userCreateSchema.parse({
        name: 'Budi Santoso',
        username: 'budi santoso',
        password: 'rahasia123',
        role: 'PURCHASING',
      }),
    ).toThrow();
  });

  it('menolak password kurang dari 8 karakter', () => {
    expect(() =>
      userCreateSchema.parse({
        name: 'Budi Santoso',
        username: 'budi',
        password: 'pendek',
        role: 'PIC_PROYEK',
      }),
    ).toThrow();
  });

  it('menolak payload ubah anggota yang kosong', () => {
    expect(() => userUpdateSchema.parse({})).toThrow();
  });

  it('menerima ubah anggota parsial (role, status, reset password)', () => {
    const parsed = userUpdateSchema.parse({
      role: 'KEUANGAN',
      isActive: false,
      password: 'passwordBaru123',
    });

    expect(parsed.role).toBe('KEUANGAN');
    expect(parsed.isActive).toBe(false);
    expect(parsed.password).toBe('passwordBaru123');
  });
});

describe('Validasi ganti password mandiri', () => {
  it('menerima password saat ini dan password baru yang valid', () => {
    const parsed = changePasswordSchema.parse({
      currentPassword: 'passwordLama123',
      newPassword: 'passwordBaru456',
    });

    expect(parsed.newPassword).toBe('passwordBaru456');
  });

  it('menolak password baru kurang dari 8 karakter', () => {
    expect(() =>
      changePasswordSchema.parse({
        currentPassword: 'passwordLama123',
        newPassword: 'pendek',
      }),
    ).toThrow();
  });

  it('menolak password baru yang sama dengan password saat ini', () => {
    expect(() =>
      changePasswordSchema.parse({
        currentPassword: 'passwordSama123',
        newPassword: 'passwordSama123',
      }),
    ).toThrow();
  });

  it('menolak payload tanpa password saat ini', () => {
    expect(() =>
      changePasswordSchema.parse({
        currentPassword: '',
        newPassword: 'passwordBaru456',
      }),
    ).toThrow();
  });
});
