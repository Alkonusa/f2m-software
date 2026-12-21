import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { OPERASIONAL_ROLES } from '@/lib/roles';
import { requireAuth } from '@/server/auth';
import {
  listBudgetFpbs,
  listProjects,
  summarizeBudgetFpbMaterialTotals,
} from '@/server/services';

import { BudgetFpbPage, type BudgetFpbFilters } from './budget-fpb-page';
import { BudgetFpbSummaryPage } from './budget-fpb-summary';

const PAGE_SIZE = 10;

const STATUS_VALUES = [
  'DRAFT',
  'DIAJUKAN',
  'PERLU_KLARIFIKASI',
  'DISETUJUI',
  'DITOLAK',
  'DIBATALKAN',
] as const;

type StatusValue = (typeof STATUS_VALUES)[number];

function normalizeStatus(value: string | undefined): StatusValue | 'all' {
  return value && (STATUS_VALUES as readonly string[]).includes(value)
    ? (value as StatusValue)
    : 'all';
}

function normalizePage(value: string | undefined): number {
  const parsed = Number.parseInt(value ?? '1', 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function AccessDenied() {
  return (
    <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
      <Alert tone="danger" title="Akses ditolak">
        Halaman Operasional hanya dapat diakses oleh ADMIN, DIREKSI, QS, dan PIC Proyek.
      </Alert>
      <Link href="/">
        <Button type="button" variant="outline">
          Kembali ke Portfolio Dashboard
        </Button>
      </Link>
    </div>
  );
}

export async function BudgetFpbScreen({
  kind,
  searchParams,
}: {
  kind: 'ADDENDUM' | 'OVERBUDGET';
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const user = await requireAuth();

  if (!OPERASIONAL_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <AccessDenied />
      </AppShell>
    );
  }

  const params = await searchParams;
  const filters: BudgetFpbFilters = {
    q: (params.q ?? '').slice(0, 150),
    status: normalizeStatus(params.status),
    page: normalizePage(params.page),
  };

  const [data, projects] = await Promise.all([
    listBudgetFpbs(user.id, {
      kind,
      q: filters.q || undefined,
      status: filters.status === 'all' ? undefined : (filters.status as StatusValue),
      page: filters.page,
      pageSize: PAGE_SIZE,
    }),
    listProjects(user.id),
  ]);

  return (
    <AppShell user={user}>
      <BudgetFpbPage
        kind={kind}
        data={data}
        filters={filters}
        projects={projects.map((project) => ({
          id: project.id,
          code: project.code,
          name: project.name,
        }))}
        viewerRole={user.role}
        viewerId={user.id}
      />
    </AppShell>
  );
}

export async function BudgetFpbSummaryScreen({
  kind,
}: {
  kind: 'ADDENDUM' | 'OVERBUDGET';
}) {
  const user = await requireAuth();

  if (!OPERASIONAL_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <AccessDenied />
      </AppShell>
    );
  }

  const summary = await summarizeBudgetFpbMaterialTotals(user.id, { kind });

  return (
    <AppShell user={user}>
      <BudgetFpbSummaryPage kind={kind} summary={summary} />
    </AppShell>
  );
}
