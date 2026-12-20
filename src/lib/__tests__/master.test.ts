import { describe, expect, it } from 'vitest';

import {
  buildMasterUrl,
  masterPageRange,
  normalizeMasterStatus,
  resolveMasterPage,
} from '../master';

describe('buildMasterUrl', () => {
  it('hanya menulis tab saat filter default', () => {
    expect(buildMasterUrl('supplier')).toBe('/master?tab=supplier');
    expect(buildMasterUrl('proyek')).toBe('/master?tab=proyek');
    expect(
      buildMasterUrl('material', { q: '', status: 'all', category: 'all', page: 1 }),
    ).toBe('/master?tab=material');
  });

  it('menyertakan seluruh filter non-default dan memangkas spasi pencarian', () => {
    expect(
      buildMasterUrl('material', {
        q: '  semen ',
        status: 'active',
        category: 'UTAMA',
        page: 3,
      }),
    ).toBe('/master?tab=material&q=semen&status=active&category=UTAMA&page=3');
  });

  it('tab proyek menulis status proyek apa adanya', () => {
    expect(buildMasterUrl('proyek', { status: 'AKTIF', page: 2 })).toBe(
      '/master?tab=proyek&status=AKTIF&page=2',
    );
  });
});

describe('normalizeMasterStatus', () => {
  it('tab proyek menerima ProjectStatus dan menolak nilai lain', () => {
    expect(normalizeMasterStatus('proyek', 'AKTIF')).toBe('AKTIF');
    expect(normalizeMasterStatus('proyek', 'ARSIP')).toBe('ARSIP');
    expect(normalizeMasterStatus('proyek', 'active')).toBe('all');
    expect(normalizeMasterStatus('proyek', undefined)).toBe('all');
  });

  it('tab master lain hanya menerima active/inactive', () => {
    expect(normalizeMasterStatus('supplier', 'active')).toBe('active');
    expect(normalizeMasterStatus('material', 'inactive')).toBe('inactive');
    expect(normalizeMasterStatus('material', 'AKTIF')).toBe('all');
    expect(normalizeMasterStatus('subkon', 'all')).toBe('all');
  });
});

describe('masterPageRange', () => {
  it('kosong menghasilkan 0–0', () => {
    expect(masterPageRange(1, 10, 0)).toEqual({ from: 0, to: 0 });
  });

  it('halaman tengah dan terakhir dibatasi total', () => {
    expect(masterPageRange(2, 10, 25)).toEqual({ from: 11, to: 20 });
    expect(masterPageRange(3, 10, 25)).toEqual({ from: 21, to: 25 });
  });
});

describe('resolveMasterPage', () => {
  it('menjepit halaman melewati batas ke halaman terakhir', () => {
    expect(resolveMasterPage(25, 99, 10)).toEqual({ page: 3, totalPages: 3 });
    expect(resolveMasterPage(25, 0, 10)).toEqual({ page: 1, totalPages: 3 });
  });

  it('total kosong tetap halaman 1 dengan totalPages 0', () => {
    expect(resolveMasterPage(0, 5, 10)).toEqual({ page: 1, totalPages: 0 });
  });
});
