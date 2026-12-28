import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  role: 'ADMIN',
  projects: [] as Array<{ projectId: string }>,
  materials: null as Array<Record<string, string>> | null,
  lineArgs: null as Record<string, unknown> | null,
  lineCalls: 0,
}));

vi.mock('../db', () => ({
  db: {
    materialMaster: {
      findMany: vi.fn(async () =>
        state.materials ??
        Array.from({ length: 11 }, (_, i) => ({
          id: `m${i}`, code: `M-${i}`, name: `Material ${i}`, category: 'UTAMA', unit: 'kg',
        })),
      ),
    },
    projectMember: { findMany: vi.fn(async () => state.projects) },
    purchaseOrderLine: {
      findMany: vi.fn(async (args: Record<string, unknown>) => {
        state.lineArgs = args;
        state.lineCalls += 1;
        return Array.from({ length: 21 }, (_, i) => ({
          materialMasterId: 'm0', uom: 'kg', unitPrice: '12500.00',
          purchaseOrder: {
            poNumber: `PO-${21 - i}`, poDate: new Date(`2026-02-${String(21 - i).padStart(2, '0')}T00:00:00Z`),
            supplierName: 'PT Sumber Baja', project: { code: 'PRJ-1', name: 'Gedung A' },
          },
        }));
      }),
    },
  },
}));

vi.mock('../rbac', () => ({
  authorizeGlobalAccess: vi.fn(async () => ({ id: 'u1', role: state.role })),
}));

import { listMaterialPrices, searchMaterialPriceMaterials } from '../services/reportService';
import { materialPriceQuerySchema, materialPriceSearchSchema } from '../validation/report';

describe('Laporan Material Price', () => {
  beforeEach(() => { state.role = 'ADMIN'; state.projects = []; state.materials = null; state.lineArgs = null; state.lineCalls = 0; });

  it('material: ambil 11, tampilkan 10, hasMore=true', async () => {
    const res = await searchMaterialPriceMaterials('u1', { q: 'besi' });
    expect(res.materials).toHaveLength(10);
    expect(res.hasMore).toBe(true);
  });

  it('material: kecocokan persis & awalan didahulukan dari hasil alfabetis', async () => {
    state.materials = [
      { id: 'a', code: 'MAT-0001', name: 'PIPA BESI SCH 40', category: 'UTAMA', unit: 'BTG' },
      { id: 'b', code: 'MAT-0202', name: 'KABEL NYM 3 X 2.5 MM2', category: 'UTAMA', unit: 'MTR' },
      { id: 'c', code: 'MAT-0002', name: 'KABEL NYM 2 X 1.5 MM2', category: 'UTAMA', unit: 'MTR' },
    ];
    const exact = await searchMaterialPriceMaterials('u1', { q: 'MAT-0202' });
    expect(exact.materials[0].id).toBe('b');

    const prefix = await searchMaterialPriceMaterials('u1', { q: 'kabel nym 2' });
    expect(prefix.materials[0].id).toBe('c');
  });

  it('harga: ambil 21, tampilkan 20, urut tanggal terbaru, hanya DISETUJUI', async () => {
    const res = await listMaterialPrices('u1', { materialIds: ['m0'] });
    expect(res.rows).toHaveLength(20);
    expect(res.hasMore).toBe(true);
    expect(res.rows[0].poNumber).toBe('PO-21');
    expect(res.rows[0].unitPrice).toBe('12500');
    expect(state.lineArgs?.take).toBe(21);
    expect(JSON.stringify(state.lineArgs)).toContain('DISETUJUI');
    expect(JSON.stringify(state.lineArgs)).toContain('"desc"');
  });

  it('non-admin tanpa proyek: hasil kosong tanpa query harga', async () => {
    state.role = 'PURCHASING';
    const res = await listMaterialPrices('u1', { materialIds: ['m0'] });
    expect(res.rows).toEqual([]);
    expect(state.lineCalls).toBe(0);
  });

  it('validasi: >10 material ditolak, filter kosong ditolak, duplikat dibuang', () => {
    expect(materialPriceQuerySchema.safeParse({ materialIds: Array(11).fill('m0') }).success).toBe(false);
    expect(materialPriceSearchSchema.safeParse({}).success).toBe(false);
    expect(materialPriceQuerySchema.parse({ materialIds: ['a', 'a', 'b'] }).materialIds).toEqual(['a', 'b']);
  });
});
