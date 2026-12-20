import { z } from 'zod';

import { dayCountSchema, isNonEmptyObject, optionalText, PROJECT_STATUSES } from './common';

/** Pilihan jenis supplier pada master data. */
export const SUPPLIER_CATEGORIES = ['MATERIAL', 'JASA', 'ALAT', 'LAINNYA'] as const;
export type SupplierCategoryValue = (typeof SUPPLIER_CATEGORIES)[number];

/** Kategori material: utama atau bantu. */
export const MATERIAL_CATEGORIES = ['UTAMA', 'BANTU'] as const;
export type MaterialCategoryValue = (typeof MATERIAL_CATEGORIES)[number];

/** Filter status untuk daftar master (semua / aktif / nonaktif). */
export const MASTER_STATUS_FILTERS = ['all', 'active', 'inactive'] as const;
export type MasterStatusFilter = (typeof MASTER_STATUS_FILTERS)[number];

const nameSchema = z
  .string()
  .trim()
  .min(1, 'Nama wajib diisi.')
  .max(150, 'Nama maksimal 150 karakter.');

const optionalEmailSchema = z
  .string()
  .trim()
  .max(150, 'Email maksimal 150 karakter.')
  .transform((value) => (value === '' ? null : value.toLowerCase()))
  .pipe(z.email('Format email tidak valid.').nullable())
  .nullish();

const paymentTermDaysSchema = dayCountSchema
  .max(365, 'Termin pembayaran maksimal 365 hari.')
  .optional();

// ---------------------------------------------------------------------------
// Supplier
// ---------------------------------------------------------------------------

const supplierBaseSchema = z.object({
  name: nameSchema,
  category: z.enum(SUPPLIER_CATEGORIES),
  contactPerson: optionalText(150, 'Kontak PIC').nullish(),
  phone: optionalText(30, 'Telepon').nullish(),
  email: optionalEmailSchema,
  address: optionalText(500, 'Alamat').nullish(),
  city: optionalText(100, 'Kota').nullish(),
  npwp: optionalText(30, 'NPWP').nullish(),
  bankName: optionalText(100, 'Nama bank').nullish(),
  bankAccountNumber: optionalText(50, 'Nomor rekening').nullish(),
  bankAccountName: optionalText(150, 'Nama pemilik rekening').nullish(),
  defaultPaymentTermDays: paymentTermDaysSchema,
  isActive: z.boolean().optional(),
  notes: optionalText(500, 'Catatan').nullish(),
});

export const supplierCreateSchema = supplierBaseSchema.extend({
  category: z.enum(SUPPLIER_CATEGORIES).default('MATERIAL'),
});

export type SupplierCreateInput = z.infer<typeof supplierCreateSchema>;

export const supplierUpdateSchema = supplierBaseSchema
  .partial()
  .refine(isNonEmptyObject, 'Tidak ada perubahan supplier yang dikirim.');

export type SupplierUpdateInput = z.infer<typeof supplierUpdateSchema>;

/**
 * Pemilih supplier pada dialog PO: pencarian dibatasi 5 hasil teratas dan
 * daftar hanya diminta saat kata kunci diisi.
 */
export const SUPPLIER_OPTION_LIMIT = 5;

export const supplierOptionQuerySchema = z.object({
  q: z.string().trim().max(150, 'Kata kunci maksimal 150 karakter.').optional(),
});

export type SupplierOptionQueryInput = z.infer<typeof supplierOptionQuerySchema>;

/**
 * Pemilih material pada modul Estimasi: maksimal 15 hasil, boleh kosong
 * (menampilkan daftar awal) agar estimator langsung melihat pilihan.
 */
export const MATERIAL_OPTION_LIMIT = 15;

export const materialOptionQuerySchema = z.object({
  q: z.string().trim().max(150, 'Kata kunci maksimal 150 karakter.').optional(),
});

export type MaterialOptionQueryInput = z.infer<typeof materialOptionQuerySchema>;

// ---------------------------------------------------------------------------
// Material (versi umum: kode, nama, kategori utama/bantu, satuan)
// ---------------------------------------------------------------------------

const materialBaseSchema = z.object({
  name: nameSchema,
  category: z.enum(MATERIAL_CATEGORIES),
  unit: z
    .string()
    .trim()
    .min(1, 'Satuan wajib diisi.')
    .max(30, 'Satuan maksimal 30 karakter.'),
});

export const materialCreateSchema = materialBaseSchema;

export type MaterialCreateInput = z.infer<typeof materialCreateSchema>;

export const materialUpdateSchema = materialBaseSchema
  .partial()
  .refine(isNonEmptyObject, 'Tidak ada perubahan material yang dikirim.');

export type MaterialUpdateInput = z.infer<typeof materialUpdateSchema>;

// ---------------------------------------------------------------------------
// Subkon (subkontraktor)
// ---------------------------------------------------------------------------

const subcontractorBaseSchema = z.object({
  name: nameSchema,
  workScope: z
    .string()
    .trim()
    .min(1, 'Lingkup pekerjaan wajib diisi.')
    .max(200, 'Lingkup pekerjaan maksimal 200 karakter.'),
  contactPerson: optionalText(150, 'Kontak PIC').nullish(),
  phone: optionalText(30, 'Telepon').nullish(),
  email: optionalEmailSchema,
  address: optionalText(500, 'Alamat').nullish(),
  city: optionalText(100, 'Kota').nullish(),
  npwp: optionalText(30, 'NPWP').nullish(),
  nib: optionalText(30, 'NIB').nullish(),
  bankName: optionalText(100, 'Nama bank').nullish(),
  bankAccountNumber: optionalText(50, 'Nomor rekening').nullish(),
  bankAccountName: optionalText(150, 'Nama pemilik rekening').nullish(),
  defaultPaymentTermDays: paymentTermDaysSchema,
  isActive: z.boolean().optional(),
  notes: optionalText(500, 'Catatan').nullish(),
});

export const subcontractorCreateSchema = subcontractorBaseSchema;

export type SubcontractorCreateInput = z.infer<typeof subcontractorCreateSchema>;

export const subcontractorUpdateSchema = subcontractorBaseSchema
  .partial()
  .refine(isNonEmptyObject, 'Tidak ada perubahan subkon yang dikirim.');

export type SubcontractorUpdateInput = z.infer<typeof subcontractorUpdateSchema>;

// ---------------------------------------------------------------------------
// Query daftar master
// ---------------------------------------------------------------------------

/**
 * Query daftar master. Pagination dibatasi maksimal 10 baris per halaman agar
 * tabel tetap ringan; nilai default diterapkan di service.
 */
export const MASTER_MAX_PAGE_SIZE = 10;

export const masterListQuerySchema = z.object({
  q: z.string().trim().max(150).optional(),
  status: z.enum(MASTER_STATUS_FILTERS).optional(),
  category: z.string().trim().max(40).optional(),
  page: z.coerce
    .number()
    .int('Halaman harus bilangan bulat.')
    .min(1, 'Halaman minimal 1.')
    .optional(),
  pageSize: z.coerce
    .number()
    .int('Ukuran halaman harus bilangan bulat.')
    .min(1, 'Ukuran halaman minimal 1.')
    .max(MASTER_MAX_PAGE_SIZE, `Maksimal ${MASTER_MAX_PAGE_SIZE} baris per halaman.`)
    .optional(),
});

export type MasterListQueryInput = z.infer<typeof masterListQuerySchema>;

// ---------------------------------------------------------------------------
// Master Proyek (daftar proyek lintas workspace)
// ---------------------------------------------------------------------------

/** Filter status proyek memakai enum `ProjectStatus` yang sama dengan skema. */
export const PROJECT_MASTER_STATUSES = PROJECT_STATUSES;
export type ProjectMasterStatus = (typeof PROJECT_MASTER_STATUSES)[number];

export const projectMasterListQuerySchema = z.object({
  q: z.string().trim().max(150).optional(),
  status: z.enum(PROJECT_MASTER_STATUSES).optional(),
  page: z.coerce
    .number()
    .int('Halaman harus bilangan bulat.')
    .min(1, 'Halaman minimal 1.')
    .optional(),
  pageSize: z.coerce
    .number()
    .int('Ukuran halaman harus bilangan bulat.')
    .min(1, 'Ukuran halaman minimal 1.')
    .max(MASTER_MAX_PAGE_SIZE, `Maksimal ${MASTER_MAX_PAGE_SIZE} baris per halaman.`)
    .optional(),
});

export type ProjectMasterListQueryInput = z.infer<typeof projectMasterListQuerySchema>;
