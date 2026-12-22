import { Prisma } from '@prisma/client';
import type { MaterialMaster, Subcontractor, Supplier } from '@prisma/client';

import { resolveMasterPage } from '@/lib/master';
import { db, withTransaction, type DbClient } from '../db';
import { ConflictError, NotFoundError } from '../errors';
import { assertFieldPermissions, authorizeGlobalAccess, logActivity } from '../rbac';
import {
  MATERIAL_CATEGORIES,
  MATERIAL_OPTION_LIMIT,
  SUPPLIER_CATEGORIES,
  materialCreateSchema,
  materialOptionQuerySchema,
  materialUpdateSchema,
  masterListQuerySchema,
  SUPPLIER_OPTION_LIMIT,
  supplierCreateSchema,
  supplierOptionQuerySchema,
  supplierUpdateSchema,
  subcontractorCreateSchema,
  subcontractorUpdateSchema,
  type MasterListQueryInput,
  type MaterialCreateInput,
  type MaterialOptionQueryInput,
  type MaterialUpdateInput,
  type SupplierCreateInput,
  type SupplierOptionQueryInput,
  type SupplierUpdateInput,
  type SubcontractorCreateInput,
  type SubcontractorUpdateInput,
} from '../validation';

// ---------------------------------------------------------------------------
// DTO (dipakai langsung oleh komponen klien melalui `src/lib/dto.ts`)
// ---------------------------------------------------------------------------

export interface SupplierDTO {
  id: string;
  code: string;
  name: string;
  category: 'MATERIAL' | 'JASA' | 'ALAT' | 'LAINNYA';
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  npwp: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
  defaultPaymentTermDays: number;
  isActive: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Data ringkas supplier untuk pemilih pada dialog PO (hanya id + nama). */
export interface SupplierOptionDTO {
  id: string;
  name: string;
}

/** Data ringkas material untuk pemilih checkbox pada modul Estimasi. */
export interface MaterialOptionDTO {
  id: string;
  code: string;
  name: string;
  unit: string;
  category: 'UTAMA' | 'BANTU';
}

export interface MaterialDTO {
  id: string;
  code: string;
  name: string;
  category: 'UTAMA' | 'BANTU';
  unit: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubcontractorDTO {
  id: string;
  code: string;
  name: string;
  workScope: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  npwp: string | null;
  nib: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
  defaultPaymentTermDays: number;
  isActive: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Satu halaman daftar master (server-side pagination, maks. 10 baris). */
export interface MasterPageDTO<Item> {
  items: Item[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Ringkasan jumlah untuk KPI master tanpa memuat baris. */
export interface MasterDataCountsDTO {
  supplierTotal: number;
  supplierActive: number;
  materialTotal: number;
  materialUtama: number;
  materialBantu: number;
  subcontractorTotal: number;
  subcontractorActive: number;
  projectTotal: number;
  projectActive: number;
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

const DEFAULT_MASTER_PAGE_SIZE = 10;

/** Role yang boleh mengelola seluruh Master Data (sama dengan ADMIN). */
const MASTER_ACCESS_ROLES = ['ADMIN', 'ESTIMATOR'] as const;

/** Jumlah ringkas untuk KPI master (COUNT, tanpa memuat baris). */
export async function getMasterDataCounts(actorId: string): Promise<MasterDataCountsDTO> {
  await authorizeGlobalAccess(actorId, MASTER_ACCESS_ROLES);

  const [
    supplierTotal,
    supplierActive,
    materialTotal,
    materialUtama,
    materialBantu,
    subcontractorTotal,
    subcontractorActive,
    projectTotal,
    projectActive,
  ] = await Promise.all([
    db.supplier.count(),
    db.supplier.count({ where: { isActive: true } }),
    db.materialMaster.count(),
    db.materialMaster.count({ where: { category: 'UTAMA' } }),
    db.materialMaster.count({ where: { category: 'BANTU' } }),
    db.subcontractor.count(),
    db.subcontractor.count({ where: { isActive: true } }),
    db.project.count(),
    db.project.count({ where: { status: 'AKTIF' } }),
  ]);

  return {
    supplierTotal,
    supplierActive,
    materialTotal,
    materialUtama,
    materialBantu,
    subcontractorTotal,
    subcontractorActive,
    projectTotal,
    projectActive,
  };
}

function contains(value: string): { contains: string; mode: 'insensitive' } {
  return { contains: value, mode: 'insensitive' };
}

function blankToNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }

  const trimmed = value.trim();

  return trimmed === '' ? null : trimmed;
}

function activeFilter(status: string | undefined): boolean | undefined {
  if (status === 'active') {
    return true;
  }

  if (status === 'inactive') {
    return false;
  }

  return undefined;
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/** Kode otomatis berurutan (SUP-0001, MAT-0001, SUB-0001) tanpa bentrok. */
function nextCode(prefix: string, existingCodes: readonly string[]): string {
  const used = new Set(existingCodes);

  for (let index = 1; index <= 9999; index += 1) {
    const candidate = `${prefix}-${String(index).padStart(4, '0')}`;

    if (!used.has(candidate)) {
      return candidate;
    }
  }

  return `${prefix}-${Date.now()}`;
}

function toSupplierDto(row: Supplier): SupplierDTO {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    contactPerson: row.contactPerson,
    phone: row.phone,
    email: row.email,
    address: row.address,
    city: row.city,
    npwp: row.npwp,
    bankName: row.bankName,
    bankAccountNumber: row.bankAccountNumber,
    bankAccountName: row.bankAccountName,
    defaultPaymentTermDays: row.defaultPaymentTermDays,
    isActive: row.isActive,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toMaterialDto(row: MaterialMaster): MaterialDTO {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    unit: row.unit,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toSubcontractorDto(row: Subcontractor): SubcontractorDTO {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    workScope: row.workScope,
    contactPerson: row.contactPerson,
    phone: row.phone,
    email: row.email,
    address: row.address,
    city: row.city,
    npwp: row.npwp,
    nib: row.nib,
    bankName: row.bankName,
    bankAccountNumber: row.bankAccountNumber,
    bankAccountName: row.bankAccountName,
    defaultPaymentTermDays: row.defaultPaymentTermDays,
    isActive: row.isActive,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function supplierAudit(row: Supplier): Record<string, unknown> {
  return {
    code: row.code,
    name: row.name,
    category: row.category,
    contactPerson: row.contactPerson,
    phone: row.phone,
    email: row.email,
    address: row.address,
    city: row.city,
    npwp: row.npwp,
    bankName: row.bankName,
    bankAccountNumber: row.bankAccountNumber,
    bankAccountName: row.bankAccountName,
    defaultPaymentTermDays: row.defaultPaymentTermDays,
    isActive: row.isActive,
    notes: row.notes,
  };
}

function materialAudit(row: MaterialMaster): Record<string, unknown> {
  return {
    code: row.code,
    name: row.name,
    category: row.category,
    unit: row.unit,
  };
}

function subcontractorAudit(row: Subcontractor): Record<string, unknown> {
  return {
    code: row.code,
    name: row.name,
    workScope: row.workScope,
    contactPerson: row.contactPerson,
    phone: row.phone,
    email: row.email,
    address: row.address,
    city: row.city,
    npwp: row.npwp,
    nib: row.nib,
    bankName: row.bankName,
    bankAccountNumber: row.bankAccountNumber,
    bankAccountName: row.bankAccountName,
    defaultPaymentTermDays: row.defaultPaymentTermDays,
    isActive: row.isActive,
    notes: row.notes,
  };
}

async function supplierCodes(client: DbClient): Promise<string[]> {
  const rows = await client.supplier.findMany({ select: { code: true } });
  return rows.map((row) => row.code);
}

async function materialCodes(client: DbClient): Promise<string[]> {
  const rows = await client.materialMaster.findMany({ select: { code: true } });
  return rows.map((row) => row.code);
}

async function subcontractorCodes(client: DbClient): Promise<string[]> {
  const rows = await client.subcontractor.findMany({ select: { code: true } });
  return rows.map((row) => row.code);
}

// ---------------------------------------------------------------------------
// Supplier
// ---------------------------------------------------------------------------

/** Daftar supplier (ADMIN/ESTIMATOR; filter opsional q/status/kategori + pagination). */
export async function listSuppliers(
  actorId: string,
  filter: MasterListQueryInput = {},
): Promise<MasterPageDTO<SupplierDTO>> {
  await authorizeGlobalAccess(actorId, MASTER_ACCESS_ROLES);
  const query = masterListQuerySchema.parse(filter);
  const where: Prisma.SupplierWhereInput = {};

  const active = activeFilter(query.status);
  if (active !== undefined) {
    where.isActive = active;
  }

  if (query.q) {
    where.OR = [
      { code: contains(query.q) },
      { name: contains(query.q) },
      { contactPerson: contains(query.q) },
      { city: contains(query.q) },
    ];
  }

  if (query.category && (SUPPLIER_CATEGORIES as readonly string[]).includes(query.category)) {
    where.category = query.category as (typeof SUPPLIER_CATEGORIES)[number];
  }

  const pageSize = query.pageSize ?? DEFAULT_MASTER_PAGE_SIZE;
  const total = await db.supplier.count({ where });
  const { page, totalPages } = resolveMasterPage(total, query.page ?? 1, pageSize);
  const rows = await db.supplier.findMany({
    where,
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });

  return { items: rows.map(toSupplierDto), total, page, pageSize, totalPages };
}

/** Tambah supplier. `code` kosong diisi otomatis SUP-0001. */
export async function createSupplier(
  actorId: string,
  input: SupplierCreateInput,
): Promise<SupplierDTO> {
  const actor = await authorizeGlobalAccess(actorId, MASTER_ACCESS_ROLES);
  const parsed = supplierCreateSchema.parse(input);

  assertFieldPermissions(
    actor.role,
    'Supplier',
    {
      name: parsed.name,
      category: parsed.category,
      contactPerson: parsed.contactPerson ?? undefined,
      phone: parsed.phone ?? undefined,
      email: parsed.email ?? undefined,
      address: parsed.address ?? undefined,
      city: parsed.city ?? undefined,
      npwp: parsed.npwp ?? undefined,
      bankName: parsed.bankName ?? undefined,
      bankAccountNumber: parsed.bankAccountNumber ?? undefined,
      bankAccountName: parsed.bankAccountName ?? undefined,
      defaultPaymentTermDays: parsed.defaultPaymentTermDays,
      isActive: parsed.isActive,
      notes: parsed.notes ?? undefined,
    },
    'CREATE',
  );

  const nameTaken = await db.supplier.findUnique({
    where: { name: parsed.name },
    select: { id: true },
  });

  if (nameTaken) {
    throw new ConflictError(`Nama supplier "${parsed.name}" sudah terdaftar.`, {
      fieldErrors: { name: ['Nama supplier sudah terdaftar.'] },
    });
  }

  try {
    const created = await withTransaction(async (tx) => {
      const code = nextCode('SUP', await supplierCodes(tx));

      const row = await tx.supplier.create({
        data: {
          code,
          name: parsed.name,
          category: parsed.category,
          contactPerson: blankToNull(parsed.contactPerson),
          phone: blankToNull(parsed.phone),
          email: blankToNull(parsed.email),
          address: blankToNull(parsed.address),
          city: blankToNull(parsed.city),
          npwp: blankToNull(parsed.npwp),
          bankName: blankToNull(parsed.bankName),
          bankAccountNumber: blankToNull(parsed.bankAccountNumber),
          bankAccountName: blankToNull(parsed.bankAccountName),
          defaultPaymentTermDays: parsed.defaultPaymentTermDays ?? 30,
          isActive: parsed.isActive ?? true,
          notes: blankToNull(parsed.notes),
        },
      });

      await logActivity(
        {
          userId: actorId,
          action: 'CREATE',
          entityName: 'Supplier',
          entityId: row.id,
          newValue: supplierAudit(row),
        },
        tx,
      );

      return row;
    });

    return toSupplierDto(created);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError('Kode atau nama supplier sudah digunakan.', {
        fieldErrors: { code: ['Kode supplier sudah digunakan.'] },
      });
    }

    throw error;
  }
}

/**
 * Cari supplier aktif untuk pemilih pada dialog PO (ADMIN & PURCHASING).
 * Mengembalikan maksimal 5 hasil { id, name }; kata kunci kosong → daftar kosong
 * agar seluruh master supplier tidak pernah dimuat sekaligus.
 */
export async function listSupplierOptions(
  actorId: string,
  filter: SupplierOptionQueryInput = {},
): Promise<SupplierOptionDTO[]> {
  await authorizeGlobalAccess(actorId, ['ADMIN', 'PURCHASING']);
  const query = supplierOptionQuerySchema.parse(filter);
  const keyword = query.q?.trim() ?? '';

  if (keyword === '') {
    return [];
  }

  const rows = await db.supplier.findMany({
    where: { isActive: true, name: contains(keyword) },
    orderBy: { name: 'asc' },
    take: SUPPLIER_OPTION_LIMIT,
    select: { id: true, name: true },
  });

  return rows.map((row) => ({ id: row.id, name: row.name }));
}

/**
 * Cari material untuk pemilih checkbox pada modul Estimasi (ADMIN).
 * Maksimal 15 hasil; kata kunci kosong tetap menampilkan daftar awal
 * agar estimator langsung melihat pilihan tanpa mengetik.
 */
export async function listMaterialOptions(
  actorId: string,
  filter: MaterialOptionQueryInput = {},
): Promise<MaterialOptionDTO[]> {
  await authorizeGlobalAccess(actorId, MASTER_ACCESS_ROLES);
  const query = materialOptionQuerySchema.parse(filter);
  const keyword = query.q?.trim() ?? '';

  const rows = await db.materialMaster.findMany({
    where:
      keyword === ''
        ? undefined
        : {
            OR: [{ code: contains(keyword) }, { name: contains(keyword) }],
          },
    orderBy: [{ name: 'asc' }, { code: 'asc' }],
    take: MATERIAL_OPTION_LIMIT,
    select: { id: true, code: true, name: true, unit: true, category: true },
  });

  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    unit: row.unit,
    category: row.category,
  }));
}

/** Ubah supplier, termasuk aktivasi/nonaktivasi (ADMIN/ESTIMATOR). */
export async function updateSupplier(
  actorId: string,
  supplierId: string,
  input: SupplierUpdateInput,
): Promise<SupplierDTO> {
  const actor = await authorizeGlobalAccess(actorId, MASTER_ACCESS_ROLES);
  const parsed = supplierUpdateSchema.parse(input);
  const id = supplierId.trim();

  assertFieldPermissions(actor.role, 'Supplier', parsed, 'UPDATE');

  const existing = await db.supplier.findUnique({ where: { id } });

  if (!existing) {
    throw new NotFoundError('Supplier tidak ditemukan.');
  }

  if (parsed.name !== undefined && parsed.name !== existing.name) {
    const nameTaken = await db.supplier.findUnique({
      where: { name: parsed.name },
      select: { id: true },
    });

    if (nameTaken) {
      throw new ConflictError(`Nama supplier "${parsed.name}" sudah terdaftar.`, {
        fieldErrors: { name: ['Nama supplier sudah terdaftar.'] },
      });
    }
  }

  try {
    const updated = await withTransaction(async (tx) => {
      const row = await tx.supplier.update({
        where: { id: existing.id },
        data: {
          ...(parsed.name === undefined ? {} : { name: parsed.name }),
          ...(parsed.category === undefined ? {} : { category: parsed.category }),
          ...(parsed.contactPerson === undefined
            ? {}
            : { contactPerson: blankToNull(parsed.contactPerson) }),
          ...(parsed.phone === undefined ? {} : { phone: blankToNull(parsed.phone) }),
          ...(parsed.email === undefined ? {} : { email: blankToNull(parsed.email) }),
          ...(parsed.address === undefined ? {} : { address: blankToNull(parsed.address) }),
          ...(parsed.city === undefined ? {} : { city: blankToNull(parsed.city) }),
          ...(parsed.npwp === undefined ? {} : { npwp: blankToNull(parsed.npwp) }),
          ...(parsed.bankName === undefined ? {} : { bankName: blankToNull(parsed.bankName) }),
          ...(parsed.bankAccountNumber === undefined
            ? {}
            : { bankAccountNumber: blankToNull(parsed.bankAccountNumber) }),
          ...(parsed.bankAccountName === undefined
            ? {}
            : { bankAccountName: blankToNull(parsed.bankAccountName) }),
          ...(parsed.defaultPaymentTermDays === undefined
            ? {}
            : { defaultPaymentTermDays: parsed.defaultPaymentTermDays }),
          ...(parsed.isActive === undefined ? {} : { isActive: parsed.isActive }),
          ...(parsed.notes === undefined ? {} : { notes: blankToNull(parsed.notes) }),
        },
      });

      await logActivity(
        {
          userId: actorId,
          action: 'UPDATE',
          entityName: 'Supplier',
          entityId: row.id,
          oldValue: supplierAudit(existing),
          newValue: supplierAudit(row),
        },
        tx,
      );

      return row;
    });

    return toSupplierDto(updated);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError('Kode atau nama supplier sudah digunakan.', {
        fieldErrors: { code: ['Kode supplier sudah digunakan.'] },
      });
    }

    throw error;
  }
}

// ---------------------------------------------------------------------------
// Material
// ---------------------------------------------------------------------------

/** Daftar material umum (ADMIN/ESTIMATOR; filter q + kategori utama/bantu + pagination). */
export async function listMaterials(
  actorId: string,
  filter: MasterListQueryInput = {},
): Promise<MasterPageDTO<MaterialDTO>> {
  await authorizeGlobalAccess(actorId, MASTER_ACCESS_ROLES);
  const query = masterListQuerySchema.parse(filter);
  const where: Prisma.MaterialMasterWhereInput = {};

  if (query.q) {
    where.OR = [
      { code: contains(query.q) },
      { name: contains(query.q) },
      { unit: contains(query.q) },
    ];
  }

  if (query.category && (MATERIAL_CATEGORIES as readonly string[]).includes(query.category)) {
    where.category = query.category as (typeof MATERIAL_CATEGORIES)[number];
  }

  const pageSize = query.pageSize ?? DEFAULT_MASTER_PAGE_SIZE;
  const total = await db.materialMaster.count({ where });
  const { page, totalPages } = resolveMasterPage(total, query.page ?? 1, pageSize);
  const rows = await db.materialMaster.findMany({
    where,
    orderBy: [{ name: 'asc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });

  return { items: rows.map(toMaterialDto), total, page, pageSize, totalPages };
}

/** Tambah material umum. `code` kosong diisi otomatis MAT-0001. */
export async function createMaterial(
  actorId: string,
  input: MaterialCreateInput,
): Promise<MaterialDTO> {
  const actor = await authorizeGlobalAccess(actorId, MASTER_ACCESS_ROLES);
  const parsed = materialCreateSchema.parse(input);

  assertFieldPermissions(
    actor.role,
    'MaterialMaster',
    {
      name: parsed.name,
      category: parsed.category,
      unit: parsed.unit,
    },
    'CREATE',
  );

  const duplicate = await db.materialMaster.findFirst({
    where: { name: { equals: parsed.name, mode: 'insensitive' }, unit: parsed.unit },
    select: { id: true },
  });

  if (duplicate) {
    throw new ConflictError(
      `Material "${parsed.name}" dengan satuan "${parsed.unit}" sudah terdaftar.`,
      { fieldErrors: { name: ['Nama material + satuan sudah terdaftar.'] } },
    );
  }

  try {
    const created = await withTransaction(async (tx) => {
      const code = nextCode('MAT', await materialCodes(tx));

      const row = await tx.materialMaster.create({
        data: {
          code,
          name: parsed.name,
          category: parsed.category,
          unit: parsed.unit,
        },
      });

      await logActivity(
        {
          userId: actorId,
          action: 'CREATE',
          entityName: 'MaterialMaster',
          entityId: row.id,
          newValue: materialAudit(row),
        },
        tx,
      );

      return row;
    });

    return toMaterialDto(created);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError('Kode material sudah digunakan.', {
        fieldErrors: { code: ['Kode material sudah digunakan.'] },
      });
    }

    throw error;
  }
}

/** Ubah material umum (ADMIN/ESTIMATOR). */
export async function updateMaterial(
  actorId: string,
  materialId: string,
  input: MaterialUpdateInput,
): Promise<MaterialDTO> {
  const actor = await authorizeGlobalAccess(actorId, MASTER_ACCESS_ROLES);
  const parsed = materialUpdateSchema.parse(input);
  const id = materialId.trim();

  assertFieldPermissions(actor.role, 'MaterialMaster', parsed, 'UPDATE');

  const existing = await db.materialMaster.findUnique({ where: { id } });

  if (!existing) {
    throw new NotFoundError('Material tidak ditemukan.');
  }

  const nextName = parsed.name ?? existing.name;
  const nextUnit = parsed.unit ?? existing.unit;

  if (nextName !== existing.name || nextUnit !== existing.unit) {
    const duplicate = await db.materialMaster.findFirst({
      where: {
        id: { not: existing.id },
        name: { equals: nextName, mode: 'insensitive' },
        unit: nextUnit,
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictError(
        `Material "${nextName}" dengan satuan "${nextUnit}" sudah terdaftar.`,
        { fieldErrors: { name: ['Nama material + satuan sudah terdaftar.'] } },
      );
    }
  }

  try {
    const updated = await withTransaction(async (tx) => {
      const row = await tx.materialMaster.update({
        where: { id: existing.id },
        data: {
          ...(parsed.name === undefined ? {} : { name: parsed.name }),
          ...(parsed.category === undefined ? {} : { category: parsed.category }),
          ...(parsed.unit === undefined ? {} : { unit: parsed.unit }),
        },
      });

      await logActivity(
        {
          userId: actorId,
          action: 'UPDATE',
          entityName: 'MaterialMaster',
          entityId: row.id,
          oldValue: materialAudit(existing),
          newValue: materialAudit(row),
        },
        tx,
      );

      return row;
    });

    return toMaterialDto(updated);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError('Kode material sudah digunakan.', {
        fieldErrors: { code: ['Kode material sudah digunakan.'] },
      });
    }

    throw error;
  }
}

/** Hapus material umum (ADMIN/ESTIMATOR). Belum ada referensi PO pada versi ini. */
export async function deleteMaterial(actorId: string, materialId: string): Promise<void> {
  const actor = await authorizeGlobalAccess(actorId, MASTER_ACCESS_ROLES);
  const id = materialId.trim();

  assertFieldPermissions(actor.role, 'MaterialMaster', {}, 'DELETE');

  const existing = await db.materialMaster.findUnique({ where: { id } });

  if (!existing) {
    throw new NotFoundError('Material tidak ditemukan.');
  }

  await withTransaction(async (tx) => {
    await tx.materialMaster.delete({ where: { id: existing.id } });

    await logActivity(
      {
        userId: actorId,
        action: 'DELETE',
        entityName: 'MaterialMaster',
        entityId: existing.id,
        oldValue: materialAudit(existing),
      },
      tx,
    );
  });
}

// ---------------------------------------------------------------------------
// Subkon (subkontraktor)
// ---------------------------------------------------------------------------

/** Daftar subkon (ADMIN/ESTIMATOR; filter q/status + pagination). */
export async function listSubcontractors(
  actorId: string,
  filter: MasterListQueryInput = {},
): Promise<MasterPageDTO<SubcontractorDTO>> {
  await authorizeGlobalAccess(actorId, MASTER_ACCESS_ROLES);
  const query = masterListQuerySchema.parse(filter);
  const where: Prisma.SubcontractorWhereInput = {};

  const active = activeFilter(query.status);
  if (active !== undefined) {
    where.isActive = active;
  }

  if (query.q) {
    where.OR = [
      { code: contains(query.q) },
      { name: contains(query.q) },
      { workScope: contains(query.q) },
      { contactPerson: contains(query.q) },
      { city: contains(query.q) },
    ];
  }

  const pageSize = query.pageSize ?? DEFAULT_MASTER_PAGE_SIZE;
  const total = await db.subcontractor.count({ where });
  const { page, totalPages } = resolveMasterPage(total, query.page ?? 1, pageSize);
  const rows = await db.subcontractor.findMany({
    where,
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });

  return { items: rows.map(toSubcontractorDto), total, page, pageSize, totalPages };
}

/** Tambah subkon. `code` kosong diisi otomatis SUB-0001. */
export async function createSubcontractor(
  actorId: string,
  input: SubcontractorCreateInput,
): Promise<SubcontractorDTO> {
  const actor = await authorizeGlobalAccess(actorId, MASTER_ACCESS_ROLES);
  const parsed = subcontractorCreateSchema.parse(input);

  assertFieldPermissions(
    actor.role,
    'Subcontractor',
    {
      name: parsed.name,
      workScope: parsed.workScope,
      contactPerson: parsed.contactPerson ?? undefined,
      phone: parsed.phone ?? undefined,
      email: parsed.email ?? undefined,
      address: parsed.address ?? undefined,
      city: parsed.city ?? undefined,
      npwp: parsed.npwp ?? undefined,
      nib: parsed.nib ?? undefined,
      bankName: parsed.bankName ?? undefined,
      bankAccountNumber: parsed.bankAccountNumber ?? undefined,
      bankAccountName: parsed.bankAccountName ?? undefined,
      defaultPaymentTermDays: parsed.defaultPaymentTermDays,
      isActive: parsed.isActive,
      notes: parsed.notes ?? undefined,
    },
    'CREATE',
  );

  const nameTaken = await db.subcontractor.findUnique({
    where: { name: parsed.name },
    select: { id: true },
  });

  if (nameTaken) {
    throw new ConflictError(`Nama subkon "${parsed.name}" sudah terdaftar.`, {
      fieldErrors: { name: ['Nama subkon sudah terdaftar.'] },
    });
  }

  try {
    const created = await withTransaction(async (tx) => {
      const code = nextCode('SUB', await subcontractorCodes(tx));

      const row = await tx.subcontractor.create({
        data: {
          code,
          name: parsed.name,
          workScope: parsed.workScope,
          contactPerson: blankToNull(parsed.contactPerson),
          phone: blankToNull(parsed.phone),
          email: blankToNull(parsed.email),
          address: blankToNull(parsed.address),
          city: blankToNull(parsed.city),
          npwp: blankToNull(parsed.npwp),
          nib: blankToNull(parsed.nib),
          bankName: blankToNull(parsed.bankName),
          bankAccountNumber: blankToNull(parsed.bankAccountNumber),
          bankAccountName: blankToNull(parsed.bankAccountName),
          defaultPaymentTermDays: parsed.defaultPaymentTermDays ?? 30,
          isActive: parsed.isActive ?? true,
          notes: blankToNull(parsed.notes),
        },
      });

      await logActivity(
        {
          userId: actorId,
          action: 'CREATE',
          entityName: 'Subcontractor',
          entityId: row.id,
          newValue: subcontractorAudit(row),
        },
        tx,
      );

      return row;
    });

    return toSubcontractorDto(created);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError('Kode atau nama subkon sudah digunakan.', {
        fieldErrors: { code: ['Kode subkon sudah digunakan.'] },
      });
    }

    throw error;
  }
}

/** Ubah subkon, termasuk aktivasi/nonaktivasi (ADMIN/ESTIMATOR). */
export async function updateSubcontractor(
  actorId: string,
  subcontractorId: string,
  input: SubcontractorUpdateInput,
): Promise<SubcontractorDTO> {
  const actor = await authorizeGlobalAccess(actorId, MASTER_ACCESS_ROLES);
  const parsed = subcontractorUpdateSchema.parse(input);
  const id = subcontractorId.trim();

  assertFieldPermissions(actor.role, 'Subcontractor', parsed, 'UPDATE');

  const existing = await db.subcontractor.findUnique({ where: { id } });

  if (!existing) {
    throw new NotFoundError('Subkon tidak ditemukan.');
  }

  if (parsed.name !== undefined && parsed.name !== existing.name) {
    const nameTaken = await db.subcontractor.findUnique({
      where: { name: parsed.name },
      select: { id: true },
    });

    if (nameTaken) {
      throw new ConflictError(`Nama subkon "${parsed.name}" sudah terdaftar.`, {
        fieldErrors: { name: ['Nama subkon sudah terdaftar.'] },
      });
    }
  }

  try {
    const updated = await withTransaction(async (tx) => {
      const row = await tx.subcontractor.update({
        where: { id: existing.id },
        data: {
          ...(parsed.name === undefined ? {} : { name: parsed.name }),
          ...(parsed.workScope === undefined ? {} : { workScope: parsed.workScope }),
          ...(parsed.contactPerson === undefined
            ? {}
            : { contactPerson: blankToNull(parsed.contactPerson) }),
          ...(parsed.phone === undefined ? {} : { phone: blankToNull(parsed.phone) }),
          ...(parsed.email === undefined ? {} : { email: blankToNull(parsed.email) }),
          ...(parsed.address === undefined ? {} : { address: blankToNull(parsed.address) }),
          ...(parsed.city === undefined ? {} : { city: blankToNull(parsed.city) }),
          ...(parsed.npwp === undefined ? {} : { npwp: blankToNull(parsed.npwp) }),
          ...(parsed.nib === undefined ? {} : { nib: blankToNull(parsed.nib) }),
          ...(parsed.bankName === undefined ? {} : { bankName: blankToNull(parsed.bankName) }),
          ...(parsed.bankAccountNumber === undefined
            ? {}
            : { bankAccountNumber: blankToNull(parsed.bankAccountNumber) }),
          ...(parsed.bankAccountName === undefined
            ? {}
            : { bankAccountName: blankToNull(parsed.bankAccountName) }),
          ...(parsed.defaultPaymentTermDays === undefined
            ? {}
            : { defaultPaymentTermDays: parsed.defaultPaymentTermDays }),
          ...(parsed.isActive === undefined ? {} : { isActive: parsed.isActive }),
          ...(parsed.notes === undefined ? {} : { notes: blankToNull(parsed.notes) }),
        },
      });

      await logActivity(
        {
          userId: actorId,
          action: 'UPDATE',
          entityName: 'Subcontractor',
          entityId: row.id,
          oldValue: subcontractorAudit(existing),
          newValue: subcontractorAudit(row),
        },
        tx,
      );

      return row;
    });

    return toSubcontractorDto(updated);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError('Kode atau nama subkon sudah digunakan.', {
        fieldErrors: { code: ['Kode subkon sudah digunakan.'] },
      });
    }

    throw error;
  }
}
