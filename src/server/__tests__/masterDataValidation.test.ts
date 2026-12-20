import { SystemRole } from '@prisma/client';
import { describe, expect, it } from 'vitest';

import { ForbiddenError } from '../errors';
import { assertFieldPermissions } from '../rbac/permissions';
import {
  masterListQuerySchema,
  materialCreateSchema,
  materialUpdateSchema,
  projectMasterListQuerySchema,
  supplierCreateSchema,
  supplierOptionQuerySchema,
  supplierUpdateSchema,
  subcontractorCreateSchema,
  subcontractorUpdateSchema,
} from '../validation/masterData';

describe('Validasi master data', () => {
  it('supplier minimal memakai default kategori MATERIAL dan menerima field opsional kosong', () => {
    const parsed = supplierCreateSchema.parse({
      name: 'PT Sumber Bangunan',
      email: '',
      contactPerson: '',
      defaultPaymentTermDays: 45,
    });

    expect(parsed.category).toBe('MATERIAL');
    expect(parsed.email).toBeNull();
    expect(parsed.defaultPaymentTermDays).toBe(45);
  });

  it('supplier menolak email tidak valid dan nama kosong', () => {
    expect(() =>
      supplierCreateSchema.parse({ name: 'PT A', email: 'bukan-email' }),
    ).toThrow();
    expect(() => supplierCreateSchema.parse({ name: '   ' })).toThrow();
  });

  it('supplier update menolak payload kosong', () => {
    expect(() => supplierUpdateSchema.parse({})).toThrow();
    expect(supplierUpdateSchema.parse({ isActive: false })).toEqual({ isActive: false });
  });

  it('query opsi supplier menerima kata kunci kosong/terisi dan menolak > 150 karakter', () => {
    expect(supplierOptionQuerySchema.parse({})).toEqual({});
    expect(supplierOptionQuerySchema.parse({ q: '  semen  ' })).toEqual({ q: 'semen' });
    expect(() => supplierOptionQuerySchema.parse({ q: 'x'.repeat(151) })).toThrow();
  });

  it('material hanya menerima kategori UTAMA atau BANTU dan satuan wajib', () => {
    expect(
      materialCreateSchema.parse({ name: 'Semen 50 kg', category: 'UTAMA', unit: 'sak' }),
    ).toMatchObject({ category: 'UTAMA', unit: 'sak' });

    expect(() =>
      materialCreateSchema.parse({ name: 'Semen', category: 'LAINNYA', unit: 'sak' }),
    ).toThrow();
    expect(() => materialCreateSchema.parse({ name: 'Semen', category: 'BANTU' })).toThrow();
    expect(() => materialUpdateSchema.parse({})).toThrow();
  });

  it('subkon mewajibkan lingkup pekerjaan dan nama perusahaan', () => {
    expect(
      subcontractorCreateSchema.parse({ name: 'CV Karya Pondasi', workScope: 'Pondasi' }),
    ).toMatchObject({ name: 'CV Karya Pondasi', workScope: 'Pondasi' });

    expect(() => subcontractorCreateSchema.parse({ name: 'CV A' })).toThrow();
    expect(() => subcontractorCreateSchema.parse({ workScope: 'Pondasi' })).toThrow();
    expect(() => subcontractorUpdateSchema.parse({})).toThrow();
  });

  it('filter daftar master menolak status di luar all/active/inactive', () => {
    expect(masterListQuerySchema.parse({ status: 'active', q: 'semen' })).toEqual({
      status: 'active',
      q: 'semen',
    });
    expect(() => masterListQuerySchema.parse({ status: 'hapus' })).toThrow();
  });

  it('pagination master dibatasi maksimal 10 baris per halaman', () => {
    expect(masterListQuerySchema.parse({ page: '2', pageSize: '10' })).toMatchObject({
      page: 2,
      pageSize: 10,
    });
    expect(() => masterListQuerySchema.parse({ pageSize: '11' })).toThrow();
    expect(() => masterListQuerySchema.parse({ page: '0' })).toThrow();
  });

  it('filter Master Proyek menerima status ProjectStatus dan menolak nilai lain', () => {
    expect(
      projectMasterListQuerySchema.parse({ status: 'AKTIF', q: ' fairfield ', page: '2' }),
    ).toEqual({ status: 'AKTIF', q: 'fairfield', page: 2 });
    expect(() => projectMasterListQuerySchema.parse({ status: 'active' })).toThrow();
    expect(() => projectMasterListQuerySchema.parse({ pageSize: '11' })).toThrow();
  });
});

describe('RBAC master data: hanya ADMIN', () => {
  const supplierPayload = {
    code: 'SUP-0001',
    name: 'PT Sumber Bangunan',
    category: 'MATERIAL' as const,
    defaultPaymentTermDays: 30,
    isActive: true,
  };

  it('ADMIN boleh membuat/mengubah/menghapus seluruh master', () => {
    for (const entity of ['Supplier', 'MaterialMaster', 'Subcontractor'] as const) {
      for (const action of ['CREATE', 'UPDATE', 'DELETE'] as const) {
        expect(() =>
          assertFieldPermissions(
            SystemRole.ADMIN,
            entity,
            entity === 'Supplier' ? supplierPayload : {},
            action,
          ),
        ).not.toThrow();
      }
    }
  });

  it.each([
    SystemRole.DIREKSI,
    SystemRole.PIC_PROYEK,
    SystemRole.PM_PROYEK,
    SystemRole.PURCHASING,
    SystemRole.KEUANGAN,
  ])('%s tidak boleh menulis master supplier', (role) => {
    expect(() =>
      assertFieldPermissions(role, 'Supplier', supplierPayload, 'CREATE'),
    ).toThrow(ForbiddenError);
  });
});
