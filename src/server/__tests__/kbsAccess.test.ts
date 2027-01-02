import { describe, expect, it } from 'vitest';

import { visibleNavigationFor } from '@/lib/app-navigation';
import { kbsRoleFromSystemRole } from '@/server/kbs/access';

describe('KBS access mapping', () => {
  it('maps ADMIN_PROYEK system role to KBS ADMIN_PROYEK (project-scoped)', () => {
    expect(kbsRoleFromSystemRole('ADMIN_PROYEK', null)).toBe('ADMIN_PROYEK');
  });

  it('keeps existing mappings intact', () => {
    expect(kbsRoleFromSystemRole('ADMIN', null)).toBe('SUPERADMIN');
    expect(kbsRoleFromSystemRole('DIREKSI', null)).toBe('DIREKSI');
    expect(kbsRoleFromSystemRole('KEUANGAN', null)).toBe('KEUANGAN');
    expect(kbsRoleFromSystemRole('QS', null)).toBe('QS');
    expect(kbsRoleFromSystemRole('PIC_PROYEK', null)).toBe('ADMIN_PROYEK');
    expect(kbsRoleFromSystemRole('PM_PROYEK', null)).toBe('ADMIN_PROYEK');
    expect(kbsRoleFromSystemRole('ACCOUNTING', null)).toBe('AKUNTANSI');
    expect(kbsRoleFromSystemRole('ESTIMATOR', null)).toBeNull();
    expect(kbsRoleFromSystemRole('PURCHASING', null)).toBeNull();
  });

  it('projectRole takes precedence over system role', () => {
    expect(kbsRoleFromSystemRole('ADMIN_PROYEK', 'KEUANGAN')).toBe('KEUANGAN');
    expect(kbsRoleFromSystemRole('KEUANGAN', 'ADMIN_PROYEK')).toBe('ADMIN_PROYEK');
  });
});

describe('navigation for ADMIN_PROYEK', () => {
  it('shows Kas Proyek Mingguan and Admin Proyek modules', () => {
    const groups = visibleNavigationFor('ADMIN_PROYEK');
    const hrefs = groups.flatMap((g) => g.items.map((i) => i.href));

    expect(hrefs).toContain('/finance/kbs');
    expect(hrefs).toContain('/admin-proyek');
  });

  it('does not show finance review/PO management menus', () => {
    const groups = visibleNavigationFor('ADMIN_PROYEK');
    const hrefs = groups.flatMap((g) => g.items.map((i) => i.href));

    expect(hrefs).not.toContain('/finance/po');
    expect(hrefs).not.toContain('/finance/tagihan');
    expect(hrefs).not.toContain('/master');
  });
});
