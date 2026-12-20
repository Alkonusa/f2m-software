import { describe, expect, it } from 'vitest';

import {
  buildMaterialRequestUrl,
  materialRequestPageRange,
  normalizeMaterialRequestSearch,
  normalizeMaterialRequestStatus,
  normalizeMaterialRequestType,
  resolveMaterialRequestPage,
} from '../operasional';

describe('helper Operasional FPB', () => {
  it('menormalkan pencarian dan mendukung pola bintang', () => {
    expect(normalizeMaterialRequestSearch('  *pipa*  ')).toBe('pipa');
    expect(normalizeMaterialRequestSearch('FPB *3192419*')).toBe('FPB 3192419');
    expect(normalizeMaterialRequestSearch('   ')).toBeUndefined();
    expect(normalizeMaterialRequestSearch(undefined)).toBeUndefined();
  });

  it('menormalkan tipe/status yang tidak dikenal menjadi all', () => {
    expect(normalizeMaterialRequestType('MATERIAL_BANTU')).toBe('MATERIAL_BANTU');
    expect(normalizeMaterialRequestType('bukan')).toBe('all');
    expect(normalizeMaterialRequestStatus('DIAJUKAN')).toBe('DIAJUKAN');
    expect(normalizeMaterialRequestStatus('bukan')).toBe('all');
  });

  it('membangun URL filter tanpa parameter kosong', () => {
    expect(buildMaterialRequestUrl({})).toBe('/operasional/fpb');
    expect(
      buildMaterialRequestUrl({
        q: 'pipa',
        type: 'NON_PROJECT',
        status: 'DIAJUKAN',
        projectId: 'prj-1',
        page: 2,
      }),
    ).toBe(
      '/operasional/fpb?q=pipa&type=NON_PROJECT&status=DIAJUKAN&projectId=prj-1&page=2',
    );
  });

  it('menghitung rentang dan menjepit halaman', () => {
    expect(materialRequestPageRange(1, 10, 0)).toEqual({ from: 0, to: 0 });
    expect(materialRequestPageRange(2, 10, 25)).toEqual({ from: 11, to: 20 });
    expect(resolveMaterialRequestPage(25, 9, 10)).toEqual({ page: 3, totalPages: 3 });
    expect(resolveMaterialRequestPage(0, 1, 10)).toEqual({ page: 1, totalPages: 0 });
  });
});
