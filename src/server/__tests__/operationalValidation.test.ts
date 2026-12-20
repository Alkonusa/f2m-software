import { describe, expect, it } from 'vitest';

import {
  materialRequestActionSchema,
  materialRequestCreateSchema,
  materialRequestListQuerySchema,
  materialRequestMaterialSourceQuerySchema,
} from '../validation/operational';

const budgetItem = { estimationBudgetItemId: 'eb-1', qtyRequested: '2' };
const materialItem = { materialMasterId: 'mat-1', qtyRequested: '3' };

describe('Validasi FPB', () => {
  it('menerima FPB-P, FPB-MB, dan FPB-NP yang valid', () => {
    expect(
      materialRequestCreateSchema.parse({
        type: 'MATERIAL_UTAMA',
        projectId: 'prj-1',
        items: [budgetItem],
      }).type,
    ).toBe('MATERIAL_UTAMA');

    expect(
      materialRequestCreateSchema.parse({
        type: 'MATERIAL_BANTU',
        projectId: 'prj-1',
        items: [materialItem],
      }).items,
    ).toHaveLength(1);

    expect(
      materialRequestCreateSchema.parse({
        type: 'NON_PROJECT',
        projectId: 'prj-1',
        items: [materialItem],
      }).projectId,
    ).toBe('prj-1');
  });

  it('mewajibkan proyek untuk semua tipe FPB, termasuk Non Project', () => {
    expect(() =>
      materialRequestCreateSchema.parse({ type: 'MATERIAL_UTAMA', items: [budgetItem] }),
    ).toThrow();
    expect(() =>
      materialRequestCreateSchema.parse({ type: 'MATERIAL_BANTU', items: [materialItem] }),
    ).toThrow();
    expect(() =>
      materialRequestCreateSchema.parse({ type: 'NON_PROJECT', items: [materialItem] }),
    ).toThrow();
  });

  it('FPB-NP wajib memilih Master Material, bukan input manual', () => {
    expect(() =>
      materialRequestCreateSchema.parse({
        type: 'NON_PROJECT',
        projectId: 'prj-1',
        items: [{ qtyRequested: '1', materialName: 'Semen', uom: 'sak' }],
      }),
    ).toThrow();
  });

  it('menolak qty nol/negatif dan sumber duplikat', () => {
    expect(() =>
      materialRequestCreateSchema.parse({
        type: 'NON_PROJECT',
        projectId: 'prj-1',
        items: [{ ...materialItem, qtyRequested: '0' }],
      }),
    ).toThrow();

    expect(() =>
      materialRequestCreateSchema.parse({
        type: 'NON_PROJECT',
        projectId: 'prj-1',
        items: [materialItem, materialItem],
      }),
    ).toThrow();
  });

  it('scope sumber material default BANTU dan menerima ALL', () => {
    expect(materialRequestMaterialSourceQuerySchema.parse({}).scope).toBe('BANTU');
    expect(materialRequestMaterialSourceQuerySchema.parse({ scope: 'ALL' }).scope).toBe('ALL');
    expect(() =>
      materialRequestMaterialSourceQuerySchema.parse({ scope: 'UTAMA' }),
    ).toThrow();
  });

  it('mewajibkan alasan untuk reject, clarify, dan answer', () => {
    expect(() => materialRequestActionSchema.parse({ action: 'reject' })).toThrow();
    expect(() => materialRequestActionSchema.parse({ action: 'clarify' })).toThrow();
    expect(() => materialRequestActionSchema.parse({ action: 'answer' })).toThrow();

    expect(
      materialRequestActionSchema.parse({
        action: 'answer',
        reason: 'Harga penawaran supplier',
      }).action,
    ).toBe('answer');
    expect(materialRequestActionSchema.parse({ action: 'approve' }).action).toBe('approve');
  });

  it('query daftar memakai halaman default dan menolak pageSize berlebih', () => {
    const parsed = materialRequestListQuerySchema.parse({});

    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(10);
    expect(() => materialRequestListQuerySchema.parse({ pageSize: '51' })).toThrow();
  });
});
