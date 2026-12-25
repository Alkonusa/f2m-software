import { describe, expect, it } from 'vitest';

import {
  estimationBudgetActionSchema,
  estimationHeaderCreateSchema,
  estimationItemInputSchema,
  saveEstimationBudgetSchema,
  saveEstimationHeaderSchema,
} from '../validation/estimation';
import { materialOptionQuerySchema } from '../validation/masterData';

const validItem = {
  materialMasterId: 'mat-1',
  qty: '150',
  uom: 'MTR',
  hargaSatuan: '25000',
};

describe('Validasi estimasi budget', () => {
  it('aksi approval: reject wajib alasan, submit/approve tanpa alasan', () => {
    expect(estimationBudgetActionSchema.parse({ action: 'submit' }).action).toBe('submit');
    expect(estimationBudgetActionSchema.parse({ action: 'approve' }).action).toBe('approve');
    expect(() => estimationBudgetActionSchema.parse({ action: 'reject' })).toThrow();
    expect(() => estimationBudgetActionSchema.parse({ action: 'reject', reason: '  ' })).toThrow();
    expect(
      estimationBudgetActionSchema.parse({ action: 'reject', reason: 'Harga belum sesuai' })
        .reason,
    ).toBe('Harga belum sesuai');
  });

  it('menerima item valid dan mengisi deskripsi tarikan kosong', () => {
    const parsed = estimationItemInputSchema.parse(validItem);

    expect(parsed.qty).toBe('150');
    expect(parsed.hargaSatuan).toBe('25000');
    expect(parsed.deskripsiTarikan).toBe('');
  });

  it('mengubah angka menjadi string desimal', () => {
    expect(estimationItemInputSchema.parse({ ...validItem, qty: 12.5 }).qty).toBe('12.5');
    expect(estimationItemInputSchema.parse({ ...validItem, qty: '1' }).qty).toBe('1');
    expect(estimationItemInputSchema.parse({ ...validItem, hargaSatuan: '1.00' }).hargaSatuan).toBe(
      '1.00',
    );
  });

  it('menolak QTY/harga satuan kosong atau di bawah 1', () => {
    expect(() => estimationItemInputSchema.parse({ ...validItem, qty: '' })).toThrow();
    expect(() => estimationItemInputSchema.parse({ ...validItem, qty: '0' })).toThrow();
    expect(() => estimationItemInputSchema.parse({ ...validItem, qty: '0.5' })).toThrow();
    expect(() => estimationItemInputSchema.parse({ ...validItem, hargaSatuan: '' })).toThrow();
    expect(() => estimationItemInputSchema.parse({ ...validItem, hargaSatuan: '0' })).toThrow();
    expect(() => estimationItemInputSchema.parse({ ...validItem, hargaSatuan: '0.00' })).toThrow();
  });

  it('menolak nominal negatif, bukan angka, dan desimal berlebih', () => {
    expect(() => estimationItemInputSchema.parse({ ...validItem, qty: '-1' })).toThrow();
    expect(() => estimationItemInputSchema.parse({ ...validItem, hargaSatuan: 'abc' })).toThrow();
    expect(() =>
      estimationItemInputSchema.parse({ ...validItem, hargaSatuan: '1000.123' }),
    ).toThrow();
    expect(() => estimationItemInputSchema.parse({ ...validItem, qty: '1.12345' })).toThrow();
  });

  it('mewajibkan material master dan UOM', () => {
    expect(() =>
      estimationItemInputSchema.parse({ ...validItem, materialMasterId: '  ' }),
    ).toThrow();
    expect(() => estimationItemInputSchema.parse({ ...validItem, uom: ' ' })).toThrow();
  });

  it('menolak id item duplikat dalam satu payload', () => {
    expect(() =>
      saveEstimationHeaderSchema.parse({
        items: [
          { ...validItem, id: 'item-1' },
          { ...validItem, id: 'item-1' },
        ],
      }),
    ).toThrow();

    expect(saveEstimationHeaderSchema.parse({ items: [] })).toEqual({ items: [] });
  });

  it('membatasi maksimal 500 item per pekerjaan dan 50 header per proyek', () => {
    const items = Array.from({ length: 501 }, () => validItem);

    expect(() => saveEstimationHeaderSchema.parse({ items })).toThrow();

    const headers = Array.from({ length: 51 }, (_, index) => ({
      headerId: `hdr-${index}`,
      items: [],
    }));

    expect(() => saveEstimationBudgetSchema.parse({ headers })).toThrow();
    expect(
      saveEstimationBudgetSchema.parse({ headers: headers.slice(0, 50) }).headers,
    ).toHaveLength(50);
  });

  it('header baru wajib memiliki nama pekerjaan', () => {
    expect(estimationHeaderCreateSchema.parse({ namaPekerjaan: '  Elektrikal ' })).toEqual({
      namaPekerjaan: 'Elektrikal',
      budgetKind: 'KONTRAK',
    });
    expect(() => estimationHeaderCreateSchema.parse({ namaPekerjaan: '   ' })).toThrow();
    expect(() => estimationHeaderCreateSchema.parse({ namaPekerjaan: 'x'.repeat(121) })).toThrow();
  });

  it('query opsi material menerima kata kunci kosong/terisi dan menolak > 150 karakter', () => {
    expect(materialOptionQuerySchema.parse({})).toEqual({});
    expect(materialOptionQuerySchema.parse({ q: ' kabel ' })).toEqual({ q: 'kabel' });
    expect(() => materialOptionQuerySchema.parse({ q: 'x'.repeat(151) })).toThrow();
  });
});
