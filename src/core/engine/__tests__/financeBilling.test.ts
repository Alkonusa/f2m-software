import { describe, expect, it } from 'vitest';

import {
  billingDisplayStatus,
  compareFinanceBillingRows,
  daysUntilDue,
  summarizeFinanceBilling,
  summarizeFinanceBillingByProject,
  type FinanceBillingCalcRow,
} from '../financeBilling';
import { expectMoney } from './testUtils';

const TODAY = '2026-06-15';

function row(overrides: Partial<FinanceBillingCalcRow> = {}): FinanceBillingCalcRow {
  return {
    id: 'billing-1',
    projectId: 'project-1',
    projectCode: 'F2M-001',
    projectName: 'Proyek Gedung X',
    status: 'DIAJUKAN',
    dueDate: '2026-06-20',
    paidDate: null,
    amountNetto: '1000.00',
    ...overrides,
  };
}

const ROWS: FinanceBillingCalcRow[] = [
  row({ id: 'b1', dueDate: '2026-06-10', amountNetto: '1000.00' }),
  row({
    id: 'b2',
    dueDate: '2026-06-01',
    paidDate: '2026-06-05',
    status: 'LUNAS',
    amountNetto: '2000.00',
  }),
  row({ id: 'b3', dueDate: '2026-06-20', amountNetto: '3000.00' }),
  row({
    id: 'b4',
    projectId: 'project-2',
    projectCode: 'F2M-002',
    projectName: 'Proyek Gedung Y',
    status: 'DRAFT',
    dueDate: null,
    amountNetto: '500.00',
  }),
];

describe('daysUntilDue', () => {
  it('menghitung selisih hari kalender dan null bila tanggal kosong', () => {
    expect(daysUntilDue('2026-06-10', TODAY)).toBe(-5);
    expect(daysUntilDue('2026-06-20', TODAY)).toBe(5);
    expect(daysUntilDue(null, TODAY)).toBeNull();
  });
});

describe('billingDisplayStatus', () => {
  it('menurunkan OVERDUE hanya untuk tagihan belum dibayar yang lewat tempo', () => {
    expect(billingDisplayStatus(row({ dueDate: '2026-06-10' }), TODAY)).toBe('OVERDUE');
    expect(billingDisplayStatus(row({ dueDate: '2026-06-20' }), TODAY)).toBe('DIAJUKAN');
    expect(billingDisplayStatus(row({ status: 'DRAFT', dueDate: null }), TODAY)).toBe('DRAFT');
    expect(
      billingDisplayStatus(row({ status: 'LUNAS', dueDate: '2026-06-10' }), TODAY),
    ).toBe('LUNAS');
    expect(
      billingDisplayStatus(
        row({ status: 'DIAJUKAN', paidDate: '2026-06-12', dueDate: '2026-06-10' }),
        TODAY,
      ),
    ).toBe('LUNAS');
  });
});

describe('summarizeFinanceBilling', () => {
  it('memisahkan total, dibayar, outstanding, dan overdue', () => {
    const summary = summarizeFinanceBilling(ROWS, TODAY);

    expect(summary.count).toBe(4);
    expect(summary.paidCount).toBe(1);
    expect(summary.notPaidCount).toBe(3);
    expect(summary.overdueCount).toBe(1);
    expectMoney(summary.totalAmount, '6500.00');
    expectMoney(summary.paidAmount, '2000.00');
    expectMoney(summary.outstandingAmount, '4500.00');
    expectMoney(summary.overdueAmount, '1000.00');
  });

  it('ringkasan kosong untuk daftar kosong', () => {
    const summary = summarizeFinanceBilling([], TODAY);

    expect(summary.count).toBe(0);
    expectMoney(summary.totalAmount, '0.00');
  });
});

describe('summarizeFinanceBillingByProject', () => {
  it('mengelompokkan per proyek dan mengurutkan berdasarkan kode', () => {
    const summaries = summarizeFinanceBillingByProject(ROWS, TODAY);

    expect(summaries.map((entry) => entry.projectCode)).toEqual(['F2M-001', 'F2M-002']);
    expect(summaries[0].count).toBe(3);
    expectMoney(summaries[0].totalAmount, '6000.00');
    expect(summaries[1].count).toBe(1);
    expectMoney(summaries[1].totalAmount, '500.00');
  });
});

describe('compareFinanceBillingRows', () => {
  it('menempatkan tagihan belum lunas lebih dulu, jatuh tempo terdekat, lalu tanggal kosong', () => {
    const sorted = [...ROWS].sort(compareFinanceBillingRows);

    expect(sorted.map((entry) => entry.id)).toEqual(['b1', 'b3', 'b4', 'b2']);
  });
});
