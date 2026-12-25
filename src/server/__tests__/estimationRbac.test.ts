import { describe, expect, it } from 'vitest';

import { canPerformAction, canWriteField } from '../rbac';

describe('RBAC Estimator & QS', () => {
  it('ESTIMATOR boleh mengisi Estimasi Budget', () => {
    expect(canPerformAction('ESTIMATOR', 'EstimationBudgetHeader', 'CREATE')).toBe(true);
    expect(canPerformAction('ESTIMATOR', 'EstimationBudgetHeader', 'DELETE')).toBe(true);
    expect(canPerformAction('ESTIMATOR', 'EstimationBudgetItem', 'CREATE')).toBe(true);
    expect(canPerformAction('ESTIMATOR', 'EstimationBudgetItem', 'UPDATE')).toBe(true);
    expect(canPerformAction('ESTIMATOR', 'EstimationBudgetItem', 'DELETE')).toBe(true);
    expect(canWriteField('ESTIMATOR', 'EstimationBudgetItem', 'qty')).toBe(true);
    expect(canWriteField('ESTIMATOR', 'EstimationBudgetItem', 'hargaSatuan')).toBe(true);
    expect(canWriteField('ESTIMATOR', 'EstimationBudgetHeader', 'namaPekerjaan')).toBe(true);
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
