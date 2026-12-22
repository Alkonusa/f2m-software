import type { Metadata } from 'next';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { MasterDataPage, type MasterActivePage } from '@/components/master/master-data-page';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  normalizeMasterStatus,
  type MasterFilters,
  type MasterTabKey,
} from '@/lib/master';
import { requireAuth } from '@/server/auth';
import {
  getMasterDataCounts,
  listMaterials,
  listProjectMasters,
  listSubcontractors,
  listSuppliers,
} from '@/server/services';
import type { ProjectMasterStatus } from '@/server/validation';

export const metadata: Metadata = {
  title: 'Master Data',
  description: 'Master proyek, supplier, material (utama/bantu), dan subkon.',
};

export const instant = false;

/** Batas baris per halaman: tabel master maksimal 10 baris. */
const PAGE_SIZE = 10;

const SUPPLIER_CATEGORIES = ['MATERIAL', 'JASA', 'ALAT', 'LAINNYA'] as const;
const MATERIAL_CATEGORIES = ['UTAMA', 'BANTU'] as const;

function normalizeTab(value: string | undefined): MasterTabKey {
  return value === 'supplier' || value === 'material' || value === 'subkon' || value === 'proyek'
    ? value
    : 'proyek';
}

function normalizeCategory(tab: MasterTabKey, value: string | undefined): string {
  if (!value) {
    return 'all';
  }

  const allowed: readonly string[] =
    tab === 'supplier' ? SUPPLIER_CATEGORIES : tab === 'material' ? MATERIAL_CATEGORIES : [];

  return allowed.includes(value) ? value : 'all';
}

function normalizePage(value: string | undefined): number {
  const parsed = Number.parseInt(value ?? '1', 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export default async function MasterPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    page?: string;
    q?: string;
    status?: string;
    category?: string;
  }>;
}) {
  const user = await requireAuth();

  if (user.role !== 'ADMIN' && user.role !== 'ESTIMATOR') {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Master Data hanya dapat diakses oleh ADMIN dan ESTIMATOR.
          </Alert>
          <Link href="/">
            <Button type="button" variant="outline">
              Kembali ke Portfolio Dashboard
            </Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  const params = await searchParams;
  const tab = normalizeTab(params.tab);
  const filters: MasterFilters = {
    q: (params.q ?? '').slice(0, 150),
    status: normalizeMasterStatus(tab, params.status),
    category: normalizeCategory(tab, params.category),
    page: normalizePage(params.page),
  };
  const baseQuery = {
    q: filters.q === '' ? undefined : filters.q,
    page: filters.page,
    pageSize: PAGE_SIZE,
  };
  const activeStatus =
    filters.status === 'active' || filters.status === 'inactive' ? filters.status : undefined;

  // Hanya tab aktif yang dimuat; KPI memakai COUNT, bukan seluruh baris.
  const countsPromise = getMasterDataCounts(user.id);
  const activePagePromise: Promise<MasterActivePage> =
    tab === 'proyek'
      ? listProjectMasters(user.id, {
          ...baseQuery,
          status: filters.status === 'all' ? undefined : (filters.status as ProjectMasterStatus),
        }).then((page) => ({ tab: 'proyek' as const, page }))
      : tab === 'material'
        ? listMaterials(user.id, {
            ...baseQuery,
            status: activeStatus,
            category: filters.category === 'all' ? undefined : filters.category,
          }).then((page) => ({ tab: 'material' as const, page }))
        : tab === 'subkon'
          ? listSubcontractors(user.id, { ...baseQuery, status: activeStatus }).then((page) => ({
              tab: 'subkon' as const,
              page,
            }))
          : listSuppliers(user.id, {
              ...baseQuery,
              status: activeStatus,
              category: filters.category === 'all' ? undefined : filters.category,
            }).then((page) => ({ tab: 'supplier' as const, page }));

  const [counts, activePage] = await Promise.all([countsPromise, activePagePromise]);
  const normalizedFilters: MasterFilters = { ...filters, page: activePage.page.page };

  return (
    <AppShell user={user}>
      <MasterDataPage counts={counts} filters={normalizedFilters} activePage={activePage} />
    </AppShell>
  );
}
