import { describe, expect, it } from 'vitest';

import { evaluateAdminTransition } from '../services/userRules';

describe('Guard ADMIN terakhir', () => {
  it('mengizinkan perubahan yang tetap mempertahankan role ADMIN aktif', () => {
    const decision = evaluateAdminTransition({
      isSelf: false,
      activeAdminCount: 1,
      nextRole: 'ADMIN',
      nextActive: true,
    });

    expect(decision.allowed).toBe(true);
  });

  it('menolak ADMIN terakhir menurunkan role dirinya sendiri', () => {
    const decision = evaluateAdminTransition({
      isSelf: true,
      activeAdminCount: 1,
      nextRole: 'DIREKSI',
      nextActive: true,
    });

    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('LAST_ACTIVE_ADMIN');
    expect(decision.message).toContain('satu-satunya ADMIN aktif');
  });

  it('menolak ADMIN terakhir menonaktifkan dirinya sendiri', () => {
    const decision = evaluateAdminTransition({
      isSelf: true,
      activeAdminCount: 1,
      nextRole: 'ADMIN',
      nextActive: false,
    });

    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('LAST_ACTIVE_ADMIN');
  });

  it('menolak ADMIN terakhir lain dinonaktifkan oleh aktor', () => {
    const decision = evaluateAdminTransition({
      isSelf: false,
      activeAdminCount: 1,
      nextRole: 'ADMIN',
      nextActive: false,
    });

    expect(decision.allowed).toBe(false);
    expect(decision.message).toContain('minimal satu ADMIN aktif');
  });

  it('mengizinkan penurunan role bila masih ada ADMIN aktif lain', () => {
    const decision = evaluateAdminTransition({
      isSelf: true,
      activeAdminCount: 2,
      nextRole: 'KEUANGAN',
      nextActive: true,
    });

    expect(decision.allowed).toBe(true);
  });

  it('mengizinkan penonaktifan bila masih ada ADMIN aktif lain', () => {
    const decision = evaluateAdminTransition({
      isSelf: false,
      activeAdminCount: 3,
      nextRole: 'ADMIN',
      nextActive: false,
    });

    expect(decision.allowed).toBe(true);
  });
});
