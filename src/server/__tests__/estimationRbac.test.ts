import { describe, expect, it } from 'vitest';

import { canPerformAction, canWriteField } from '../rbac';

describe('RBAC Estimator & QS', () => {
  it('ESTIMATOR tidak boleh mengisi Estimasi Budget (hanya ADMIN)', () => {
    expect(canPerformAction('ESTIMATOR', 'EstimationBudgetHeader', 'CREATE')).toBe(false);
    expect(canPerformAction('ESTIMATOR', 'EstimationBudgetHeader', 'DELETE')).toBe(false);
    expect(canPerformAction('ESTIMATOR', 'EstimationBudgetItem', 'UPDATE')).toBe(false);
    expect(canWriteField('ESTIMATOR', 'EstimationBudgetItem', 'qty')).toBe(false);
    expect(canWriteField('ESTIMATOR', 'EstimationBudgetItem', 'hargaSatuan')).toBe(false);
    expect(canPerformAction('ADMIN', 'EstimationBudgetHeader', 'CREATE')).toBe(true);
    expect(canPerformAction('DIREKSI', 'EstimationBudgetApproval', 'UPDATE')).toBe(true);
  });

  it('QS hanya membaca Estimasi Budget', () => {
    expect(canPerformAction('QS', 'EstimationBudgetHeader', 'CREATE')).toBe(false);
    expect(canPerformAction('QS', 'EstimationBudgetItem', 'UPDATE')).toBe(false);
    expect(canWriteField('QS', 'EstimationBudgetItem', 'qty')).toBe(false);
  });

  it('QS tetap memegang tahap approval FPB Addendum', () => {
    expect(canPerformAction('QS', 'BudgetFpbApproval', 'UPDATE')).toBe(true);
    expect(canPerformAction('ESTIMATOR', 'BudgetFpbApproval', 'UPDATE')).toBe(false);
  });
});
