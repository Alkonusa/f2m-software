import { describe, expect, it } from 'vitest';

import { demoLoginAction } from '@/app/login/actions';
import {
  DEMO_ACCOUNTS,
  findDemoAccountByRole,
  resolveDemoPassword,
} from '@/lib/demo-accounts';
import { resolveLandingPath, resolveSafeNextPath } from '@/lib/navigation';
import { loginSchema } from '@/server/validation';

describe('Keamanan redirect setelah login', () => {
  it('menerima path internal yang valid', () => {
    expect(resolveSafeNextPath('/')).toBe('/');
    expect(resolveSafeNextPath('/projects/abc?tab=cashflow')).toBe(
      '/projects/abc?tab=cashflow',
    );
    expect(resolveSafeNextPath(' /login?next=%2Fprojects ')).toBe(
      '/login?next=%2Fprojects',
    );
  });

  it('menolak URL eksternal, protocol-relative, dan skema berbahaya', () => {
    for (const value of [
      'https://evil.example',
      'http://evil.example/login',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'login',
    ]) {
      expect(resolveSafeNextPath(value)).toBe('/');
    }
  });

  it('menolak nilai non-string, kosong, dan karakter kontrol', () => {
    expect(resolveSafeNextPath(undefined)).toBe('/');
    expect(resolveSafeNextPath(null)).toBe('/');
    expect(resolveSafeNextPath(42)).toBe('/');
    expect(resolveSafeNextPath('')).toBe('/');
    expect(resolveSafeNextPath('/projects\u0000/../evil')).toBe('/');
  });

  it('memakai fallback kustom bila disediakan', () => {
    expect(resolveSafeNextPath('//evil.example', '/dashboard')).toBe('/dashboard');
  });

  it('mengarahkan Estimator ke Budget Proyek hanya bila next kosong', () => {
    expect(resolveLandingPath('ESTIMATOR')).toBe('/estimasi/budget');
    expect(resolveLandingPath('ESTIMATOR', '/')).toBe('/estimasi/budget');
    expect(resolveLandingPath('ESTIMATOR', '/master')).toBe('/master');
    expect(resolveLandingPath('ADMIN')).toBe('/');
  });
});

describe('Validasi login', () => {
  it('menormalkan username menjadi huruf kecil tanpa spasi tepi', () => {
    const parsed = loginSchema.parse({ username: '  Admin ', password: 'rahasia123' });

    expect(parsed.username).toBe('admin');
  });

  it('menolak username terlalu panjang dan password kosong', () => {
    expect(() =>
      loginSchema.parse({ username: 'a'.repeat(33), password: 'rahasia123' }),
    ).toThrow();
    expect(() => loginSchema.parse({ username: 'admin', password: '' })).toThrow();
  });
});

describe('Akun demo quick login', () => {
  it('tidak memuat kredensial apa pun di data yang dikirim ke client', () => {
    const serialized = JSON.stringify(DEMO_ACCOUNTS);

    expect(serialized).not.toContain('password');
    expect(serialized).not.toContain('f2m12345');
  });

  it('menemukan akun berdasarkan role dan menolak role tak dikenal', () => {
    expect(findDemoAccountByRole('ADMIN')?.username).toBe('admin');
    expect(findDemoAccountByRole('ESTIMATOR')?.username).toBe('estimator');
    expect(findDemoAccountByRole('QS')?.username).toBe('qs');
    expect(findDemoAccountByRole('SUPERUSER')).toBeUndefined();
  });

  it('menyediakan password demo hanya di luar produksi', () => {
    expect(typeof resolveDemoPassword()).toBe('string');
  });

  it('menolak role demo tak dikenal tanpa menyentuh database', async () => {
    const form = new FormData();
    form.set('role', 'SUPERUSER');
    form.set('next', '/');

    const result = await demoLoginAction({ error: null }, form);

    expect(result.error).toContain('tidak dikenal');
  });
});
