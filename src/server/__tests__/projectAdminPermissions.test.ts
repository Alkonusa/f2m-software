import { SystemRole } from '@prisma/client';
import { describe, expect, it } from 'vitest';

import { ForbiddenError } from '../errors';
import { assertFieldPermissions } from '../rbac/permissions';

describe('RBAC modul Admin Proyek', () => {
  it('ADMIN_PROYEK boleh membuat realisasi kas dan item realisasi', () => {
    expect(() =>
      assertFieldPermissions(
        SystemRole.ADMIN_PROYEK,
        'ProjectCashRealization',
        { periodStart: '2026-01-01', periodEnd: '2026-01-31' },
        'CREATE',
      ),
    ).not.toThrow();

    expect(() =>
      assertFieldPermissions(
        SystemRole.ADMIN_PROYEK,
        'ProjectCashRealizationItem',
        {
          date: '2026-01-05',
          accountCode: '5.1.01',
          description: 'Pembelian material',
          submittedAmount: '1000000.00',
        },
        'CREATE',
      ),
    ).not.toThrow();
  });

  it('ADMIN_PROYEK tidak boleh mengoreksi nominal disetujui/status atau menyentuh modul lain', () => {
    expect(() =>
      assertFieldPermissions(
        SystemRole.ADMIN_PROYEK,
        'ProjectCashRealizationItem',
        { approvedAmount: '900000.00', status: 'DISETUJUI' },
        'UPDATE',
      ),
    ).toThrow(ForbiddenError);

    expect(() =>
      assertFieldPermissions(
        SystemRole.ADMIN_PROYEK,
        'MonthlyProgressRealization',
        { periodYear: 2026, periodMonth: 1, cumulativeProgress: '10.0000' },
        'UPDATE',
      ),
    ).toThrow(ForbiddenError);

    expect(() =>
      assertFieldPermissions(SystemRole.ADMIN_PROYEK, 'ProjectCashTransfer', { netAmount: '1.00' }, 'CREATE'),
    ).toThrow(ForbiddenError);
  });

  it('KEUANGAN mengoreksi realisasi, mengisi saldo awal, dan menandai transfer', () => {
    expect(() =>
      assertFieldPermissions(
        SystemRole.KEUANGAN,
        'ProjectCashRealizationItem',
        { approvedAmount: '900000.00', notes: 'Koreksi', status: 'DISETUJUI' },
        'UPDATE',
      ),
    ).not.toThrow();

    expect(() =>
      assertFieldPermissions(SystemRole.KEUANGAN, 'ProjectOpeningBalance', { amount: '5000000.00' }, 'UPDATE'),
    ).not.toThrow();

    expect(() =>
      assertFieldPermissions(
        SystemRole.KEUANGAN,
        'ProjectCashTransfer',
        { senderId: 's1', transferDate: '2026-01-03', netAmount: '4500000.00', status: 'DITRANSFER' },
        'CREATE',
      ),
    ).not.toThrow();
  });

  it('role lain ditolak pada entitas modul Admin Proyek', () => {
    for (const role of [SystemRole.PIC_PROYEK, SystemRole.PM_PROYEK, SystemRole.QS, SystemRole.DIREKSI]) {
      expect(() =>
        assertFieldPermissions(role, 'ProjectCashRealization', { periodStart: '2026-01-01' }, 'CREATE'),
      ).toThrow(ForbiddenError);
    }
  });
});
