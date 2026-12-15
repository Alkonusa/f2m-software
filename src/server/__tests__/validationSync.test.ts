import { describe, expect, it } from 'vitest';

import {
  contractUpsertSchema,
  leadTimeUpdateSchema,
  projectUpdateSchema,
  purchaseOrderUpsertSchema,
  splitPurchaseOrderSchema,
} from '../validation';

/**
 * Kontrak antara layer validasi (zod) dan layer service.
 * Setiap perubahan perilaku service wajib disertai penyesuaian skema di sini
 * agar payload yang diterima API benar-benar dapat dieksekusi service.
 */
describe('Sinkronisasi validation ↔ service', () => {
  it('menolak pembaruan proyek tanpa field apa pun', () => {
    expect(() => projectUpdateSchema.parse({})).toThrow();
  });

  it('menolak objek leadTimes kosong di dalam pembaruan proyek', () => {
    expect(() => projectUpdateSchema.parse({ leadTimes: {} })).toThrow();
    expect(() => leadTimeUpdateSchema.parse({})).toThrow();
  });

  it('menerima pembaruan lead-time parsial', () => {
    const parsed = projectUpdateSchema.parse({ leadTimes: { poLeadDays: 10 } });

    expect(parsed.leadTimes?.poLeadDays).toBe(10);
  });

  it('menerima kontrak tanpa DP/retensi karena service mempertahankan nilai lama', () => {
    const parsed = contractUpsertSchema.parse({
      name: 'Addendum 1',
      contractValue: '1000000.00',
    });

    expect(parsed.dpPercentage).toBeUndefined();
    expect(parsed.retentionPercentage).toBeUndefined();
  });

  it('menerima PATCH PO hanya dengan id + mosTargetDate (kasus role LAPANGAN)', () => {
    const parsed = purchaseOrderUpsertSchema.parse({
      id: 'po-1',
      mosTargetDate: '2026-03-01',
    });

    expect(parsed.id).toBe('po-1');
    expect(parsed.budgetItemId).toBeUndefined();
  });

  it('menolak PO baru tanpa item anggaran atau nilai PO', () => {
    expect(() => purchaseOrderUpsertSchema.parse({ poValue: '1000.00' })).toThrow();
    expect(() =>
      purchaseOrderUpsertSchema.parse({ budgetItemId: 'budget-1' }),
    ).toThrow();
  });

  it('menerima PO baru dengan item anggaran dan nilai PO', () => {
    const parsed = purchaseOrderUpsertSchema.parse({
      budgetItemId: 'budget-1',
      poValue: '1500.00',
    });

    expect(parsed.budgetItemId).toBe('budget-1');
    expect(parsed.poValue).toBe('1500.00');
  });

  it('menerima Split PO dengan dua PO bernilai penuh', () => {
    const parsed = splitPurchaseOrderSchema.parse({
      budgetItemId: 'budget-1',
      purchaseOrders: [
        { poValue: '1000.00', supplierName: 'Supplier A' },
        { poValue: '2500.00', supplierName: 'Supplier B' },
      ],
    });

    expect(parsed.purchaseOrders).toHaveLength(2);
  });

  it('menolak Split PO dengan PO tanpa nilai', () => {
    expect(() =>
      splitPurchaseOrderSchema.parse({
        budgetItemId: 'budget-1',
        purchaseOrders: [{ supplierName: 'Supplier A' }],
      }),
    ).toThrow();
  });
});
