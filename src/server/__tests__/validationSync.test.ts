import { describe, expect, it } from 'vitest';

import {
  activityLogQuerySchema,
  contractUpsertSchema,
  projectCreateSchema,
  projectUpdateSchema,
  purchaseOrderUpsertSchema,
  reopenPeriodSchema,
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

  it('menerima kontrak tanpa DP/retensi karena service mempertahankan nilai lama', () => {
    const parsed = contractUpsertSchema.parse({
      name: 'Addendum 1',
      contractValue: '1000000.00',
      signedDate: '2026-01-01',
    });

    expect(parsed.dpPercentage).toBeUndefined();
    expect(parsed.retentionPercentage).toBeUndefined();
  });

  it('menolak kontrak tanpa tanggal kontrak dan proyek tanpa lokasi/owner/tanggal mulai', () => {
    expect(() =>
      contractUpsertSchema.parse({ name: 'Addendum 1', contractValue: '1000000.00' }),
    ).toThrow();
    expect(() => contractUpsertSchema.parse({
      name: 'Addendum 1',
      contractValue: '1000000.00',
      signedDate: null,
    })).toThrow();

    const proyek = {
      code: 'F2M-001',
      name: 'Proyek Uji',
      location: 'Merauke',
      ownerName: 'PT Owner',
      startDate: '2026-01-05',
      cashFlowStartYear: 2026,
      cashFlowStartMonth: 1,
      cashFlowEndYear: 2026,
      cashFlowEndMonth: 12,
      contracts: [
        {
          type: 'UTAMA' as const,
          name: 'Kontrak Utama',
          contractValue: '1000000.00',
          signedDate: '2026-01-01',
        },
      ],
    };
    expect(projectCreateSchema.parse(proyek)).toMatchObject({ code: 'F2M-001' });
    expect(() => projectCreateSchema.parse({ ...proyek, location: ' ' })).toThrow();
    expect(() => projectCreateSchema.parse({ ...proyek, startDate: null })).toThrow();
    expect(() => projectUpdateSchema.parse({ ownerName: '' })).toThrow();
  });

  it('menerima PATCH PO hanya dengan id + mosTargetDate (kasus role PIC/PM Proyek)', () => {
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

  it('menerima PO baru dari PO Master tanpa nilai PO manual', () => {
    const parsed = purchaseOrderUpsertSchema.parse({
      budgetItemId: 'budget-1',
      purchaseOrderId: 'po-master-1',
    });

    expect(parsed.purchaseOrderId).toBe('po-master-1');
    expect(parsed.poValue).toBeUndefined();
  });

  it('menolak PO Master saat mengubah PO lewat id', () => {
    expect(() =>
      purchaseOrderUpsertSchema.parse({
        id: 'po-1',
        purchaseOrderId: 'po-master-1',
      }),
    ).toThrow();
  });

  it('menerima termin pada PO baru dan saat mengubah PO, menolak id termin saat membuat baru', () => {
    const created = purchaseOrderUpsertSchema.parse({
      budgetItemId: 'budget-1',
      poValue: '1500.00',
      terms: [
        { label: 'DP', sortOrder: 0, percentage: '20', plannedDate: null, paymentMethod: 'TRANSFER', notes: null },
        { label: 'Pelunasan', sortOrder: 1, percentage: '80', plannedDate: '2026-04-01', paymentMethod: 'TRANSFER', notes: null },
      ],
    });
    expect(created.terms).toHaveLength(2);

    const updated = purchaseOrderUpsertSchema.parse({
      id: 'po-1',
      terms: [{ id: 'term-1', label: 'DP', sortOrder: 0, percentage: '100' }],
    });
    expect(updated.terms?.[0].id).toBe('term-1');

    expect(() =>
      purchaseOrderUpsertSchema.parse({
        budgetItemId: 'budget-1',
        poValue: '1500.00',
        terms: [{ id: 'term-1', label: 'DP', percentage: '100' }],
      }),
    ).toThrow();

    expect(() =>
      purchaseOrderUpsertSchema.parse({
        budgetItemId: 'budget-1',
        poValue: '1500.00',
        terms: [{ label: 'DP', percentage: '20', amount: '300.00' }],
      }),
    ).toThrow();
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

  it('mewajibkan alasan minimal 5 karakter saat buka kembali periode', () => {
    expect(() =>
      reopenPeriodSchema.parse({ periodYear: 2026, periodMonth: 12, reason: 'abc' }),
    ).toThrow();

    expect(
      reopenPeriodSchema.parse({
        periodYear: 2026,
        periodMonth: 12,
        reason: 'Koreksi nominal PO salah input',
      }),
    ).toMatchObject({ periodYear: 2026, periodMonth: 12 });
  });

  it('memvalidasi filter & paginasi Activity Log admin', () => {
    expect(activityLogQuerySchema.parse({})).toMatchObject({
      page: 1,
      pageSize: 25,
    });

    expect(() => activityLogQuerySchema.parse({ action: 'REOPEN' })).toThrow();
    expect(() => activityLogQuerySchema.parse({ pageSize: 500 })).toThrow();
    expect(
      activityLogQuerySchema.parse({
        page: '2',
        pageSize: '50',
        role: 'ADMIN',
        action: 'UPDATE',
      }),
    ).toMatchObject({ page: 2, pageSize: 50, role: 'ADMIN', action: 'UPDATE' });
  });

  it('memvalidasi filter tanggal YYYY-MM-DD Activity Log', () => {
    expect(
      activityLogQuerySchema.parse({
        dateFrom: '2026-12-15',
        dateTo: '2026-12-20',
      }),
    ).toMatchObject({ dateFrom: '2026-12-15', dateTo: '2026-12-20' });

    expect(() => activityLogQuerySchema.parse({ dateFrom: '15-12-2026' })).toThrow();
    expect(() => activityLogQuerySchema.parse({ dateFrom: '2026-02-30' })).toThrow();
    expect(() =>
      activityLogQuerySchema.parse({ dateFrom: '2026-12-20', dateTo: '2026-12-15' }),
    ).toThrow();
  });
});
