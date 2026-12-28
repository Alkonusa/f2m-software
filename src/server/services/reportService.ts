import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';

import {
  compareBudgetFpbQty,
  type FpbCompareStatus,
} from '../../core/engine';
import { REPORT_ROLES } from '../../lib/roles';
import { db } from '../db';
import { authorizeGlobalAccess } from '../rbac';
import { decimalToString } from '../serializers';
import {
  MATERIAL_PRICE_MATERIAL_LIMIT,
  MATERIAL_PRICE_ROW_LIMIT,
  materialPriceQuerySchema,
  materialPriceSearchSchema,
  reportBudgetFpbQuerySchema,
  type MaterialPriceQueryInput,
  type MaterialPriceSearchInput,
  type ReportBudgetFpbQueryInput,
} from '../validation';
import { todayWibDateOnly } from './financePoService';

const FPB_ACTIVE = ['DIAJUKAN', 'PERLU_KLARIFIKASI', 'DISETUJUI'] as const;

export interface ReportBudgetFpbRowDTO {
  id: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  projectStatus: string;
  headerId: string;
  kodeBudget: string;
  namaPekerjaan: string;
  budgetKind: string;
  no: string;
  materialName: string;
  specification: string | null;
  uom: string;
  budgetQty: string;
  hargaSatuan: string;
  nilaiBudget: string;
  qtyFpbAktif: string;
  qtyFpbDisetujui: string;
  qtyFpbMenunggu: string;
  nilaiFpbAktif: string;
  sisaQty: string;
  overQty: string;
  serapPct: string;
  status: FpbCompareStatus;
  fpbCount: number;
}

export interface ReportBudgetFpbKpiDTO {
  totalItem: number;
  totalBudgetQtyRows: number;
  aman: number;
  mendekati: number;
  over: number;
  totalNilaiBudget: string;
  totalNilaiFpbAktif: string;
}

export interface ReportBudgetFpbFilterOptionsDTO {
  projects: Array<{ id: string; code: string; name: string }>;
  budgetKinds: string[];
  statuses: Array<FpbCompareStatus | 'SEMUA'>;
}

export interface ReportBudgetFpbPageDTO {
  rows: ReportBudgetFpbRowDTO[];
  kpis: ReportBudgetFpbKpiDTO;
  filters: ReportBudgetFpbFilterOptionsDTO;
  query: {
    projectId?: string;
    projectStatus?: string;
    budgetKind?: string;
    status: string;
    q?: string;
  };
  today: string;
  generatedAt: string;
}

async function scopedProjectIds(userId: string, role: string): Promise<string[] | null> {
  if (role === 'ADMIN' || role === 'DIREKSI') return null;
  const memberships = await db.projectMember.findMany({
    where: { userId },
    select: { projectId: true },
  });
  return memberships.map((m) => m.projectId);
}

export async function listBudgetVsFpbReport(
  userId: string,
  rawQuery: ReportBudgetFpbQueryInput,
): Promise<ReportBudgetFpbPageDTO> {
  await authorizeGlobalAccess(userId, REPORT_ROLES);
  const query = reportBudgetFpbQuerySchema.parse(rawQuery);
  const role = (await db.user.findUniqueOrThrow({ where: { id: userId }, select: { role: true } })).role;
  const allowed = await scopedProjectIds(userId, role);

  if (query.projectId && allowed && !allowed.includes(query.projectId)) {
    // Paksa ke hasil kosong bila projectId di luar cakupan anggota.
    return {
      rows: [],
      kpis: { totalItem: 0, totalBudgetQtyRows: 0, aman: 0, mendekati: 0, over: 0, totalNilaiBudget: '0.00', totalNilaiFpbAktif: '0.00' },
      filters: { projects: [], budgetKinds: ['KONTRAK', 'ADDENDUM', 'OVERBUDGET'], statuses: ['SEMUA', 'AMAN', 'MENDEKATI', 'OVER'] },
      query: { projectId: query.projectId, projectStatus: query.projectStatus, budgetKind: query.budgetKind, status: query.status ?? 'SEMUA', q: query.q },
      today: todayWibDateOnly(),
      generatedAt: new Date().toISOString(),
    };
  }

  const projectWhere: Prisma.ProjectWhereInput = allowed ? { id: { in: allowed } } : {};
  const projects = await db.project.findMany({
    where: projectWhere,
    select: { id: true, code: true, name: true },
    orderBy: [{ code: 'asc' }],
  });

  const itemWhere: Prisma.EstimationBudgetItemWhereInput = {
    header: {
      project: {
        ...(allowed ? { id: { in: allowed } } : {}),
        ...(query.projectId ? { id: query.projectId } : {}),
        ...(query.projectStatus ? { status: query.projectStatus } : {}),
      },
      ...(query.budgetKind ? { budgetKind: query.budgetKind } : {}),
    },
  };

  const items = await db.estimationBudgetItem.findMany({
    where: itemWhere,
    include: {
      header: {
        select: {
          id: true,
          kodeBudget: true,
          namaPekerjaan: true,
          budgetKind: true,
          projectId: true,
          project: { select: { id: true, code: true, name: true, status: true } },
        },
      },
    },
    orderBy: [
      { header: { project: { code: 'asc' } } },
      { header: { kodeBudget: 'asc' } },
      { sortOrder: 'asc' },
      { no: 'asc' },
    ],
  });

  const itemIds = items.map((i) => i.id);
  const fpbItems = itemIds.length
    ? await db.materialRequestItem.findMany({
        where: {
          estimationBudgetItemId: { in: itemIds },
          materialRequest: { status: { in: [...FPB_ACTIVE] } },
        },
        select: {
          estimationBudgetItemId: true,
          qtyRequested: true,
          materialRequest: { select: { id: true, status: true } },
        },
      })
    : [];

  type Agg = { aktif: Decimal; disetujui: Decimal; menunggu: Decimal; fpbIds: Set<string> };
  const byItem = new Map<string, Agg>();
  for (const row of fpbItems) {
    const id = row.estimationBudgetItemId;
    if (!id) continue;
    const agg = byItem.get(id) ?? {
      aktif: new Decimal(0),
      disetujui: new Decimal(0),
      menunggu: new Decimal(0),
      fpbIds: new Set<string>(),
    };
    const qty = new Decimal(row.qtyRequested.toString());
    agg.aktif = agg.aktif.plus(qty);
    if (row.materialRequest.status === 'DISETUJUI') agg.disetujui = agg.disetujui.plus(qty);
    else agg.menunggu = agg.menunggu.plus(qty); // DIAJUKAN / PERLU_KLARIFIKASI
    agg.fpbIds.add(row.materialRequest.id);
    byItem.set(id, agg);
  }

  const q = query.q?.trim().toLowerCase();
  let rows: ReportBudgetFpbRowDTO[] = items.map((item) => {
    const agg = byItem.get(item.id);
    const cmp = compareBudgetFpbQty({
      budgetQty: item.qty.toString(),
      hargaSatuan: item.hargaSatuan.toString(),
      qtyFpbAktif: agg?.aktif.toString() ?? '0',
      qtyFpbDisetujui: agg?.disetujui.toString() ?? '0',
      qtyFpbMenunggu: agg?.menunggu.toString() ?? '0',
    });
    return {
      id: item.id,
      projectId: item.header.project.id,
      projectCode: item.header.project.code,
      projectName: item.header.project.name,
      projectStatus: item.header.project.status,
      headerId: item.header.id,
      kodeBudget: item.header.kodeBudget,
      namaPekerjaan: item.header.namaPekerjaan,
      budgetKind: item.header.budgetKind,
      no: item.no,
      materialName: item.materialName,
      specification: item.specification,
      uom: item.uom,
      budgetQty: decimalToString(cmp.budgetQty),
      hargaSatuan: decimalToString(item.hargaSatuan),
      nilaiBudget: decimalToString(cmp.nilaiBudget),
      qtyFpbAktif: decimalToString(cmp.qtyFpbAktif),
      qtyFpbDisetujui: decimalToString(cmp.qtyFpbDisetujui),
      qtyFpbMenunggu: decimalToString(cmp.qtyFpbMenunggu),
      nilaiFpbAktif: decimalToString(cmp.nilaiFpbAktif),
      sisaQty: decimalToString(cmp.sisaQty),
      overQty: decimalToString(cmp.overQty),
      serapPct: decimalToString(cmp.serapPct),
      status: cmp.status,
      fpbCount: agg?.fpbIds.size ?? 0,
    };
  });

  if (q) {
    rows = rows.filter((r) =>
      [r.projectCode, r.projectName, r.kodeBudget, r.namaPekerjaan, r.materialName, r.specification ?? '', r.no]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }
  if (query.status && query.status !== 'SEMUA') {
    rows = rows.filter((r) => r.status === query.status);
  }

  const kpis: ReportBudgetFpbKpiDTO = {
    totalItem: rows.length,
    totalBudgetQtyRows: rows.length,
    aman: rows.filter((r) => r.status === 'AMAN').length,
    mendekati: rows.filter((r) => r.status === 'MENDEKATI').length,
    over: rows.filter((r) => r.status === 'OVER').length,
    totalNilaiBudget: rows
      .reduce((a, r) => a.plus(new Decimal(r.nilaiBudget)), new Decimal(0))
      .toFixed(2),
    totalNilaiFpbAktif: rows
      .reduce((a, r) => a.plus(new Decimal(r.nilaiFpbAktif)), new Decimal(0))
      .toFixed(2),
  };

  return {
    rows,
    kpis,
    filters: {
      projects,
      budgetKinds: ['KONTRAK', 'ADDENDUM', 'OVERBUDGET'],
      statuses: ['SEMUA', 'AMAN', 'MENDEKATI', 'OVER'],
    },
    query: {
      projectId: query.projectId,
      projectStatus: query.projectStatus,
      budgetKind: query.budgetKind,
      status: query.status ?? 'SEMUA',
      q: query.q,
    },
    today: todayWibDateOnly(),
    generatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Laporan Material Price: 1 query ringan per klik, tanpa COUNT/N+1.
// ---------------------------------------------------------------------------

export interface MaterialPriceMaterialDTO {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
}

export interface MaterialPriceRowDTO {
  materialId: string;
  poNumber: string;
  poDate: string;
  supplierName: string;
  projectCode: string;
  projectName: string;
  uom: string;
  unitPrice: string;
}

/**
 * Cari material (maks. 10). Hasil diurutkan berdasarkan kecocokan kata kunci:
 * sama persis > diawali kata kunci > mengandung kata kunci, lalu nama.
 * shortcut: kandidat diambil 51 baris alfabetis lalu di-ranking di memori;
 * naikkan batas ini bila master material tumbuh besar.
 */
export async function searchMaterialPriceMaterials(
  userId: string,
  rawQuery: MaterialPriceSearchInput,
): Promise<{ materials: MaterialPriceMaterialDTO[]; hasMore: boolean }> {
  await authorizeGlobalAccess(userId, REPORT_ROLES);
  const query = materialPriceSearchSchema.parse(rawQuery);
  const contains = (value: string) => ({ contains: value, mode: 'insensitive' as const });

  const rows = await db.materialMaster.findMany({
    where: {
      ...(query.category ? { category: query.category } : {}),
      ...(query.q ? { OR: [{ code: contains(query.q) }, { name: contains(query.q) }] } : {}),
    },
    orderBy: [{ name: 'asc' }, { code: 'asc' }],
    take: 51,
    select: { id: true, code: true, name: true, category: true, unit: true },
  });

  const keyword = query.q?.toLowerCase();
  const rank = (row: (typeof rows)[number]) => {
    if (!keyword) return 2;
    const code = row.code.toLowerCase();
    const name = row.name.toLowerCase();
    if (code === keyword || name === keyword) return 0;
    if (code.startsWith(keyword) || name.startsWith(keyword)) return 1;
    return 2;
  };
  const ranked = [...rows].sort((a, b) => rank(a) - rank(b));

  return {
    materials: ranked.slice(0, MATERIAL_PRICE_MATERIAL_LIMIT),
    hasMore: rows.length > MATERIAL_PRICE_MATERIAL_LIMIT,
  };
}

/** Harga PO disetujui untuk maks. 10 material, terbaru di atas, maks. 20 baris. */
export async function listMaterialPrices(
  userId: string,
  rawQuery: MaterialPriceQueryInput,
): Promise<{ rows: MaterialPriceRowDTO[]; hasMore: boolean }> {
  const actor = await authorizeGlobalAccess(userId, REPORT_ROLES);
  const query = materialPriceQuerySchema.parse(rawQuery);

  const allowed =
    actor.role === 'ADMIN' || actor.role === 'DIREKSI'
      ? null
      : (
          await db.projectMember.findMany({
            where: { userId },
            select: { projectId: true },
          })
        ).map((m) => m.projectId);
  if (allowed?.length === 0) return { rows: [], hasMore: false };

  // shortcut: ambil 21 baris (20 + 1 penanda), tanpa COUNT; sort di DB.
  const rows = await db.purchaseOrderLine.findMany({
    where: {
      materialMasterId: { in: query.materialIds },
      purchaseOrder: {
        status: 'DISETUJUI',
        ...(allowed ? { projectId: { in: allowed } } : {}),
      },
    },
    orderBy: [{ purchaseOrder: { poDate: 'desc' } }, { purchaseOrder: { poNumber: 'desc' } }],
    take: MATERIAL_PRICE_ROW_LIMIT + 1,
    select: {
      materialMasterId: true,
      uom: true,
      unitPrice: true,
      purchaseOrder: {
        select: {
          poNumber: true,
          poDate: true,
          supplierName: true,
          project: { select: { code: true, name: true } },
        },
      },
    },
  });

  return {
    rows: rows.slice(0, MATERIAL_PRICE_ROW_LIMIT).map((row) => ({
      materialId: row.materialMasterId ?? '',
      poNumber: row.purchaseOrder.poNumber,
      poDate: row.purchaseOrder.poDate.toISOString().slice(0, 10),
      supplierName: row.purchaseOrder.supplierName,
      projectCode: row.purchaseOrder.project.code,
      projectName: row.purchaseOrder.project.name,
      uom: row.uom,
      unitPrice: decimalToString(row.unitPrice),
    })),
    hasMore: rows.length > MATERIAL_PRICE_ROW_LIMIT,
  };
}
