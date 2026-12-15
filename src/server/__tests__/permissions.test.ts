import { SystemRole } from '@prisma/client';
import { describe, expect, it } from 'vitest';

import { ForbiddenError } from '../errors';
import {
  assertActionAllowed,
  assertFieldPermissions,
  canPerformAction,
  canWriteField,
  pickAllowedFields,
} from '../rbac/permissions';

function expectForbidden(run: () => void): ForbiddenError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ForbiddenError);
    expect((error as ForbiddenError).status).toBe(403);
    return error as ForbiddenError;
  }

  throw new Error('Fungsi seharusnya melempar ForbiddenError.');
}

describe('RBAC field-level: matriks 5 role', () => {
  it('ADMIN boleh menulis seluruh field bisnis PO', () => {
    expect(() =>
      assertFieldPermissions(
        SystemRole.ADMIN,
        'PurchaseOrderItem',
        {
          poNumber: 'PO/001',
          isForecast: false,
          brand: 'Daikin',
          supplierName: 'PT Dingin Sejahtera',
          poValue: '1000000.00',
          dpPercentage: '20',
          settlementTermDays: 30,
          productionLeadDays: 14,
          mosTargetDate: '2026-07-01',
        },
        'CREATE',
      ),
    ).not.toThrow();
  });

  it('DIREKSI ditolak pada seluruh mutasi (read-only penuh)', () => {
    const error = expectForbidden(() =>
      assertFieldPermissions(SystemRole.DIREKSI, 'Project', { name: 'Proyek Baru' }, 'UPDATE'),
    );

    expect(error.message).toContain('DIREKSI');
  });

  it('DIREKSI ditolak walau payload kosong (aksi mutasi tetap dilarang)', () => {
    expect(() => assertFieldPermissions(SystemRole.DIREKSI, 'PeriodSnapshot', {}, 'CREATE')).toThrow(
      ForbiddenError,
    );
  });

  it('LAPANGAN hanya boleh mengubah mosTargetDate', () => {
    expect(() =>
      assertFieldPermissions(
        SystemRole.LAPANGAN,
        'PurchaseOrderItem',
        { mosTargetDate: '2026-08-01' },
        'UPDATE',
      ),
    ).not.toThrow();

    const error = expectForbidden(() =>
      assertFieldPermissions(
        SystemRole.LAPANGAN,
        'PurchaseOrderItem',
        { mosTargetDate: '2026-08-01', poValue: '999.00' },
        'UPDATE',
      ),
    );

    expect(error.details).toMatchObject({ fields: [{ field: 'poValue' }] });
  });

  it('LAPANGAN tidak boleh membuat/menghapus PO', () => {
    expect(() => assertActionAllowed(SystemRole.LAPANGAN, 'PurchaseOrderItem', 'CREATE')).toThrow(
      ForbiddenError,
    );
    expect(() => assertActionAllowed(SystemRole.LAPANGAN, 'PurchaseOrderItem', 'DELETE')).toThrow(
      ForbiddenError,
    );
  });

  it('PURCHASING boleh mengelola field pengadaan dan nilai PB', () => {
    expect(() =>
      assertFieldPermissions(
        SystemRole.PURCHASING,
        'PurchaseOrderItem',
        {
          brand: 'Krakatau Steel',
          supplierName: 'PT Baja Nusantara',
          poNumber: 'PO/002',
          isForecast: false,
          dpPercentage: '15',
          settlementTermDays: 45,
          productionLeadDays: 21,
          poValue: '750000000.00',
        },
        'UPDATE',
      ),
    ).not.toThrow();

    expect(() =>
      assertFieldPermissions(
        SystemRole.PURCHASING,
        'MaterialBudgetItem',
        { pbBudgetValue: '1200000000.00' },
        'UPDATE',
      ),
    ).not.toThrow();
  });

  it('PURCHASING ditolak mengubah mosTargetDate dan progres keuangan', () => {
    expect(() =>
      assertFieldPermissions(
        SystemRole.PURCHASING,
        'PurchaseOrderItem',
        { mosTargetDate: '2026-08-01' },
        'UPDATE',
      ),
    ).toThrow(ForbiddenError);

    expect(() =>
      assertFieldPermissions(
        SystemRole.PURCHASING,
        'MonthlyProgressPlan',
        { cumulativeProgress: '50.0000' },
        'UPDATE',
      ),
    ).toThrow(ForbiddenError);
  });

  it('KEUANGAN hanya boleh progres, isPaid, dan snapshot', () => {
    expect(() =>
      assertFieldPermissions(
        SystemRole.KEUANGAN,
        'MonthlyProgressPlan',
        { periodYear: 2026, periodMonth: 7, cumulativeProgress: '42.5000' },
        'UPDATE',
      ),
    ).not.toThrow();

    expect(() =>
      assertFieldPermissions(SystemRole.KEUANGAN, 'CashOutSchedule', { isPaid: true }, 'UPDATE'),
    ).not.toThrow();

    expect(() =>
      assertFieldPermissions(
        SystemRole.KEUANGAN,
        'PeriodSnapshot',
        { snapshotName: 'NOV-DES 26', periodYear: 2026, periodMonth: 12 },
        'CREATE',
      ),
    ).not.toThrow();

    expect(() =>
      assertFieldPermissions(SystemRole.KEUANGAN, 'CashOutSchedule', { amount: '1.00' }, 'UPDATE'),
    ).toThrow(ForbiddenError);
  });

  it('field sistem tetap ditolak walau role ADMIN', () => {
    const error = expectForbidden(() =>
      assertFieldPermissions(
        SystemRole.ADMIN,
        'PurchaseOrderItem',
        { maxPoDate: '2026-07-01', poValue: '100.00' },
        'UPDATE',
      ),
    );

    expect(error.details).toMatchObject({ fields: [{ field: 'maxPoDate', reason: 'FIELD_SISTEM' }] });
  });

  it('field tak dikenal ditolak', () => {
    const error = expectForbidden(() =>
      assertFieldPermissions(SystemRole.ADMIN, 'Project', { fooBar: 1 }, 'UPDATE'),
    );

    expect(error.details).toMatchObject({
      fields: [{ field: 'fooBar', reason: 'FIELD_TIDAK_DIKENAL' }],
    });
  });

  it('melaporkan seluruh field pelanggar sekaligus', () => {
    const error = expectForbidden(() =>
      assertFieldPermissions(
        SystemRole.LAPANGAN,
        'PurchaseOrderItem',
        { poValue: '1.00', brand: 'X', mosTargetDate: '2026-08-01' },
        'UPDATE',
      ),
    );

    const details = error.details as { fields: Array<{ field: string }> };
    const fields = details.fields.map((violation) => violation.field).sort();

    expect(fields).toEqual(['brand', 'poValue']);
  });

  it('helper canWriteField/pickAllowedFields konsisten dengan matriks', () => {
    expect(canWriteField(SystemRole.LAPANGAN, 'PurchaseOrderItem', 'mosTargetDate')).toBe(true);
    expect(canWriteField(SystemRole.LAPANGAN, 'PurchaseOrderItem', 'poValue')).toBe(false);
    expect(canPerformAction(SystemRole.KEUANGAN, 'PeriodSnapshot', 'CREATE')).toBe(true);
    expect(canPerformAction(SystemRole.KEUANGAN, 'PeriodSnapshot', 'DELETE')).toBe(false);
    expect(canPerformAction(SystemRole.KEUANGAN, 'PeriodSnapshot', 'UPDATE')).toBe(false);
    expect(canPerformAction(SystemRole.DIREKSI, 'Project', 'UPDATE')).toBe(false);

    expect(
      pickAllowedFields(SystemRole.LAPANGAN, 'PurchaseOrderItem', {
        mosTargetDate: '2026-08-01',
        poValue: '1.00',
      }),
    ).toEqual({ mosTargetDate: '2026-08-01' });
  });
});
