'use client';

import {
  ArrowLeft,
  ClipboardList,
  FileCheck2,
  FileClock,
  FileX2,
  ListChecks,
  Plus,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';

import { EmptyState } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/field';
import { KpiCard } from '@/components/ui/kpi-card';
import { formatDateTimeWib, formatDecimal } from '@/lib/format';
import type { BudgetFpbDetailDTO, BudgetFpbListDTO } from '@/lib/dto';
import { MATERIAL_REQUEST_STATUS_OPTIONS } from '@/lib/operasional';
import {
  BUDGET_FPB_KIND_META,
  BudgetFpbKindBadge,
  BudgetFpbRoleBadge,
  BudgetFpbStatusBadge,
} from './budget-fpb-badges';
import {
  BudgetFpbDetailDialog,
  CreateBudgetFpbDialog,
  type BudgetFpbProjectOption,
} from './budget-fpb-dialogs';
import { MaterialRequestPagination } from '../material-request-pagination';

export interface BudgetFpbFilters {
  q: string;
  status: string;
  page: number;
}

function buildUrl(
  pathname: string,
  filters: BudgetFpbFilters,
  next: Partial<BudgetFpbFilters>,
): string {
  const merged = { ...filters, ...next };
  const params = new URLSearchParams();

  if (merged.q.trim()) params.set('q', merged.q.trim());
  if (merged.status && merged.status !== 'all') params.set('status', merged.status);
  if (merged.page && merged.page > 1) params.set('page', String(merged.page));

  const search = params.toString();

  return search ? `${pathname}?${search}` : pathname;
}

export function BudgetFpbPage({
  kind,
  data,
  filters,
  projects,
  viewerRole,
  viewerId,
}: {
  kind: 'ADDENDUM' | 'OVERBUDGET';
  data: BudgetFpbListDTO;
  filters: BudgetFpbFilters;
  projects: BudgetFpbProjectOption[];
  viewerRole: string;
  viewerId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.q);
  const [syncedQuery, setSyncedQuery] = useState(filters.q);
  const [dialog, setDialog] = useState<
    | { kind: 'create' }
    | { kind: 'detail'; id: string }
    | { kind: 'edit'; detail: BudgetFpbDetailDTO }
    | null
  >(null);

  if (filters.q !== syncedQuery) {
    setSyncedQuery(filters.q);
    setSearch(filters.q);
  }

  const meta = BUDGET_FPB_KIND_META[kind];
  const isAdmin = viewerRole === 'ADMIN';
  const summaryHref =
    kind === 'ADDENDUM'
      ? '/operasional/fpb/addendum/material'
      : '/operasional/fpb/overbudget/material';
  const { page, counts } = data;

  function navigate(next: Partial<BudgetFpbFilters>, mode: 'push' | 'replace' = 'replace') {
    const url = buildUrl(pathname, filters, next);

    startTransition(() => {
      if (mode === 'push') router.push(url);
      else router.replace(url);
    });
  }

  useEffect(() => {
    if (search === filters.q) return;

    const timer = setTimeout(() => {
      startTransition(() => {
        router.replace(
          buildUrl(pathname, filters, { q: search, page: 1 }),
        );
      });
    }, 300);

    return () => clearTimeout(timer);
  }, [search, filters, pathname, router]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">
            Divisi Operasional Kantor
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            {meta.label}
          </h1>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">
            {meta.description} Material diambil dari seluruh Master Material tanpa batas
            budget. Nomor formulir kertas wajib diisi manual dan unik per proyek.
          </p>
          <div className="mt-2">
            <BudgetFpbKindBadge kind={kind} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/operasional/fpb">
            <Button
              variant="outline"
              type="button"
              leadingIcon={<ArrowLeft aria-hidden className="size-4" />}
            >
              Kembali
            </Button>
          </Link>
          <Link href={summaryHref}>
            <Button
              variant="outline"
              type="button"
              leadingIcon={<ListChecks aria-hidden className="size-4" />}
            >
              Material {meta.shortLabel}
            </Button>
          </Link>
          {isAdmin ? (
            <Button
              type="button"
              onClick={() => setDialog({ kind: 'create' })}
              leadingIcon={<Plus aria-hidden className="size-4" />}
            >
              Buat FPB
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total FPB"
          value={counts.total}
          hint={meta.shortLabel}
          tone="info"
          icon={<ClipboardList className="size-4" />}
        />
        <KpiCard
          label="Draft"
          value={counts.draft}
          hint="Belum diajukan"
          tone="default"
          icon={<FileClock className="size-4" />}
        />
        <KpiCard
          label="Diajukan"
          value={counts.diajukan}
          hint="Menunggu keputusan"
          tone="warning"
          icon={<FileCheck2 className="size-4" />}
        />
        <KpiCard
          label="Disetujui"
          value={counts.disetujui}
          hint={`${counts.ditolak} ditolak • ${counts.dibatalkan} dibatalkan`}
          tone="positive"
          icon={<FileX2 className="size-4" />}
        />
      </div>

      <Card>
        <CardHeader
          title={`Daftar FPB ${meta.shortLabel}`}
          description="Maksimal 10 baris per halaman. Pencarian mencakup nomor, catatan, kode, dan nama proyek."
        />
        <CardBody className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[220px] flex-1">
              <Input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari nomor formulir, proyek, atau catatan…"
                aria-label="Cari FPB"
              />
            </div>
            <div className="w-full sm:w-56">
              <Select
                value={filters.status}
                onChange={(event) => navigate({ status: event.target.value, page: 1 })}
                aria-label="Filter status"
              >
                <option value="all">Semua status</option>
                {MATERIAL_REQUEST_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {page.items.length === 0 ? (
            <EmptyState
              title={`Belum ada FPB ${meta.shortLabel}`}
              description={
                isAdmin
                  ? 'Buat FPB pertama dari tombol Buat FPB.'
                  : 'FPB yang diajukan pada proyek Anda akan tampil di sini.'
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse text-sm">
                <caption className="sr-only">
                  Daftar FPB {meta.shortLabel} beserta proyek, volume, status, dan tahap
                  approval
                </caption>
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                    <th scope="col" className="px-2 py-2.5 font-semibold">Nomor Formulir</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Proyek</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Tanggal</th>
                    <th scope="col" className="px-2 py-2.5 text-right font-semibold">Item</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Volume</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Status</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Tahap Approval</th>
                    <th scope="col" className="px-2 py-2.5 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((item) => (
                    <tr
                      key={item.id}
                      className="border-b border-slate-100 odd:bg-white even:bg-slate-50/60 last:border-0"
                    >
                      <td className="px-2 py-2.5">
                        <p className="font-mono text-xs font-semibold text-slate-900">
                          {item.formNumber ?? item.requestNumber}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">{item.requestNumber}</p>
                        <p
                          className="line-clamp-1 text-xs text-slate-600"
                          title={item.notes || undefined}
                        >
                          {item.notes || 'Tanpa catatan'}
                        </p>
                      </td>
                      <td className="px-2 py-2.5">
                        <p className="font-medium text-slate-900">{item.project.code}</p>
                        <p className="text-xs text-slate-600">{item.project.name}</p>
                      </td>
                      <td className="px-2 py-2.5 text-xs text-slate-600">
                        {formatDateTimeWib(item.createdAt)}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-slate-700">
                        {item.itemCount}
                      </td>
                      <td className="px-2 py-2.5 text-slate-700">
                        {item.qtyByUom.length === 0
                          ? '—'
                          : item.qtyByUom
                              .map((row) => `${formatDecimal(row.qty)} ${row.uom}`)
                              .join(' · ')}
                      </td>
                      <td className="px-2 py-2.5">
                        <BudgetFpbStatusBadge status={item.status} />
                      </td>
                      <td className="px-2 py-2.5">
                        {item.currentApproval ? (
                          <div className="flex flex-wrap items-center gap-1">
                            <BudgetFpbRoleBadge role={item.currentApproval.role} />
                            <span className="text-xs text-slate-600">menunggu</span>
                            {item.currentApproval.role === viewerRole ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                <span aria-hidden className="size-1.5 rounded-full bg-white" />
                                Perlu keputusan Anda
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-600">—</span>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          type="button"
                          onClick={() => setDialog({ kind: 'detail', id: item.id })}
                        >
                          Lihat
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <MaterialRequestPagination
            page={page.page}
            pageSize={page.pageSize}
            total={page.total}
            totalPages={page.totalPages}
            disabled={isPending}
            onPageChange={(value) => navigate({ page: value }, 'push')}
          />
        </CardBody>
      </Card>

      {dialog?.kind === 'create' || dialog?.kind === 'edit' ? (
        <CreateBudgetFpbDialog
          open
          kind={kind}
          projects={projects}
          editing={dialog.kind === 'edit' ? dialog.detail : null}
          onClose={() => setDialog(null)}
          onCreated={() => router.refresh()}
        />
      ) : null}

      <BudgetFpbDetailDialog
        open={dialog?.kind === 'detail'}
        requestId={dialog?.kind === 'detail' ? dialog.id : null}
        viewerRole={viewerRole}
        viewerId={viewerId}
        onClose={() => setDialog(null)}
        onChanged={() => router.refresh()}
        onEdit={(detail) => setDialog({ kind: 'edit', detail })}
      />
    </div>
  );
}
