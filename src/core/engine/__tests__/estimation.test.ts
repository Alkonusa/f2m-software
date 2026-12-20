import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';

import {
  budgetCodeSequence,
  calculateGrandTotal,
  calculateHeaderTotal,
  calculateItemsTotal,
  calculateLineTotal,
  formatRupiah,
  fromRomanNumeral,
  nextBudgetCode,
  nextItemNo,
  normalizeUom,
  safeEstimationDecimal,
  toRomanNumeral,
} from '../estimation';

describe('kalkulasi estimasi', () => {
  it('menghitung total baris dengan presisi desimal', () => {
    expect(calculateLineTotal({ qty: '150', hargaSatuan: '25000' }).toFixed(2)).toBe('3750000.00');
    expect(calculateLineTotal({ qty: '1.5', hargaSatuan: '333.33' }).toFixed(2)).toBe('500.00');
    expect(calculateLineTotal({ qty: '0.1', hargaSatuan: '0.2' }).toFixed(2)).toBe('0.02');
  });

  it('menganggap qty/harga kosong, NaN, atau negatif sebagai 0', () => {
    expect(calculateLineTotal({ qty: '', hargaSatuan: '1000' }).toFixed(2)).toBe('0.00');
    expect(calculateLineTotal({ qty: 'abc', hargaSatuan: '1000' }).toFixed(2)).toBe('0.00');
    expect(calculateLineTotal({ qty: '-5', hargaSatuan: '1000' }).toFixed(2)).toBe('0.00');
    expect(safeEstimationDecimal(Number.POSITIVE_INFINITY).toFixed(2)).toBe('0.00');
  });

  it('menjumlahkan item dan memfilter per header', () => {
    const items = [
      { headerId: 'a', qty: '2', hargaSatuan: '1000' },
      { headerId: 'a', qty: '1', hargaSatuan: '500' },
      { headerId: 'b', qty: '10', hargaSatuan: '100' },
    ];

    expect(calculateHeaderTotal(items, 'a').toFixed(2)).toBe('2500.00');
    expect(calculateHeaderTotal(items, 'b').toFixed(2)).toBe('1000.00');
    expect(calculateHeaderTotal(items, 'tidak-ada').toFixed(2)).toBe('0.00');
    expect(calculateItemsTotal(items).toFixed(2)).toBe('3500.00');
    expect(calculateGrandTotal(items).toFixed(2)).toBe('3500.00');
  });

  it('grand total tidak menggandakan nilai anggaran', () => {
    const items = [
      { headerId: 'a', qty: '1', hargaSatuan: '1000000' },
      { headerId: 'b', qty: '1', hargaSatuan: '2000000' },
    ];

    expect(calculateGrandTotal(items).toFixed(2)).toBe('3000000.00');
  });

  it('memformat Rupiah dengan pemisah ribuan Indonesia', () => {
    expect(formatRupiah('1500000')).toBe('Rp 1.500.000');
    expect(formatRupiah(new Decimal('30705000'))).toBe('Rp 30.705.000');
    expect(formatRupiah('0')).toBe('Rp 0');
    expect(formatRupiah('1234.5')).toBe('Rp 1.234,5');
    expect(formatRupiah(undefined)).toBe('Rp 0');
  });
});

describe('kode budget otomatis', () => {
  it('mengubah angka ke Romawi dan sebaliknya', () => {
    expect(toRomanNumeral(1)).toBe('I');
    expect(toRomanNumeral(2)).toBe('II');
    expect(toRomanNumeral(4)).toBe('IV');
    expect(toRomanNumeral(26)).toBe('XXVI');
    expect(fromRomanNumeral('IV')).toBe(4);
    expect(fromRomanNumeral('XXVI')).toBe(26);
  });

  it('menghitung urutan kode', () => {
    expect(budgetCodeSequence('I.A')).toBe(0);
    expect(budgetCodeSequence('I.B')).toBe(1);
    expect(budgetCodeSequence('I.Z')).toBe(25);
    expect(budgetCodeSequence('II.A')).toBe(26);
    expect(budgetCodeSequence('bukan-kode')).toBeNull();
  });

  it('membuat kode berikutnya tanpa mengisi celah', () => {
    expect(nextBudgetCode([])).toBe('I.A');
    expect(nextBudgetCode(['I.A'])).toBe('I.B');
    expect(nextBudgetCode(['I.A', 'I.B'])).toBe('I.C');
    expect(nextBudgetCode(['I.Z'])).toBe('II.A');
    expect(nextBudgetCode(['II.A', 'I.A'])).toBe('II.B');
    expect(nextBudgetCode(['tidak-valid'])).toBe('I.A');
  });

  it('membuat nomor item berikutnya per header', () => {
    expect(nextItemNo('I.A', [])).toBe('I.A.1');
    expect(nextItemNo('I.A', ['I.A.1', 'I.A.2'])).toBe('I.A.3');
    expect(nextItemNo('I.A', ['I.B.9'])).toBe('I.A.1');
  });
});

describe('normalisasi UOM', () => {
  it('memetakan satuan master ke UOM utama', () => {
    expect(normalizeUom('m')).toBe('MTR');
    expect(normalizeUom('btg')).toBe('BTG');
    expect(normalizeUom('unit')).toBe('UNIT');
    expect(normalizeUom('lot')).toBe('LS');
    expect(normalizeUom('m2')).toBe('M2');
    expect(normalizeUom('')).toBe('UNIT');
  });
});
