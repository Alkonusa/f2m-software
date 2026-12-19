import { describe, expect, it } from 'vitest';

import {
  contractBillingActionSchema,
  createContractBillingSchema,
  markContractBillingPaidSchema,
} from '../validation/billing';

const VALID_CREATE = {
  contractId: 'contract-1',
  periodYear: 2026,
  periodMonth: 1,
  invoiceNumber: 'INV/001/2026',
  submittedDate: '2026-01-15',
  dueDate: '2026-02-14',
  amountNetto: '300000000.00',
  billedProgressPct: '20.00',
  notes: 'Termin 1',
};

describe('billing validation', () => {
  it('menerima payload create yang valid', () => {
    expect(createContractBillingSchema.parse(VALID_CREATE)).toMatchObject(VALID_CREATE);
  });

  it('menolak nominal 0/negatif, periode tidak valid, dan tanggal tidak valid', () => {
    expect(() =>
      createContractBillingSchema.parse({ ...VALID_CREATE, amountNetto: '0.00' }),
    ).toThrow();

    expect(() =>
      createContractBillingSchema.parse({ ...VALID_CREATE, periodMonth: 13 }),
    ).toThrow();

    expect(() =>
      createContractBillingSchema.parse({ ...VALID_CREATE, submittedDate: '2026-02-30' }),
    ).toThrow();

    expect(() => createContractBillingSchema.parse({ ...VALID_CREATE, contractId: '' })).toThrow();
  });

  it('memvalidasi persentase yang ditagih 0–100', () => {
    expect(
      createContractBillingSchema.parse({ ...VALID_CREATE, billedProgressPct: null })
        .billedProgressPct,
    ).toBeNull();

    expect(() =>
      createContractBillingSchema.parse({ ...VALID_CREATE, billedProgressPct: '100.0001' }),
    ).toThrow();
  });

  it('menerima dueDate kosong (akan dihitung dari TOP di service)', () => {
    const parsed = createContractBillingSchema.parse({ ...VALID_CREATE, dueDate: null });

    expect(parsed.dueDate).toBeNull();
  });

  it('menolak tahun tanggal ajuan yang lebih dari 1 tahun dari periode', () => {
    expect(() =>
      createContractBillingSchema.parse({ ...VALID_CREATE, submittedDate: '2024-12-31' }),
    ).toThrow();

    expect(
      createContractBillingSchema.parse({ ...VALID_CREATE, submittedDate: '2025-12-31' })
        .submittedDate,
    ).toBe('2025-12-31');
    expect(
      createContractBillingSchema.parse({ ...VALID_CREATE, submittedDate: '2027-01-01' })
        .submittedDate,
    ).toBe('2027-01-01');
  });

  it('membedakan action billing', () => {
    const create = contractBillingActionSchema.parse({
      action: 'create-billing',
      payload: VALID_CREATE,
    });
    const paid = contractBillingActionSchema.parse({
      action: 'mark-billing-paid',
      payload: { billingId: 'billing-1', paidDate: '2026-02-09' },
    });
    const removed = contractBillingActionSchema.parse({
      action: 'delete-billing',
      payload: { billingId: 'billing-1' },
    });

    expect(create.action).toBe('create-billing');
    expect(paid.action).toBe('mark-billing-paid');
    expect(removed.action).toBe('delete-billing');
    expect(
      markContractBillingPaidSchema.parse({ billingId: 'billing-1' }).paidDate,
    ).toBeUndefined();
  });
});
