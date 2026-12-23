'use client';

import { ClipboardList, FileCheck2, FileClock, FileX2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { EmptyState } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/field';
import { KpiCard } from '@/components/ui/kpi-card';
import { useToast } from '@/components/ui/toast';
import { formatDateTimeWib, formatDecimal } from '@/lib/format';
import type {
  MaterialRequestDTO,
  MaterialRequestListDTO,
} from '@/lib/dto';
import {
  MATERIAL_REQUEST_STATUS_OPTIONS,
  MATERIAL_REQUEST_TYPE_OPTIONS,
  type MaterialRequestFilters,
} from '@/lib/operasional';
import {
  MaterialRequestPoolBadge,
  MaterialRequestStatusBadge,
  MaterialRequestTypeBadge,
} from './material-request-badges';
import { MaterialRequestDetailDialog } from './material-request-detail-dialog';
import {
  MaterialRequestDialog,
  type MaterialRequestProjectOption,
} from './material-request-dialog';
import { MaterialRequestPagination } from './material-request-pagination';
import { useMaterialRequestQuery } from './material-request-query';

type DialogState =
  | { kind: 'create' }
  | { kind: 'edit'; request: MaterialRequestDTO }
  | { kind: 'detail'; id: string };

/** Badge merah jumlah approval FPB yang menunggu keputusan pengguna. */
function ApprovalBadge({ count }: { count: number }) {
  if (count <= 0) {
    return null;
  }

  return (
    <span
      aria-hidden
      className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-4 text-white"
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

export function MaterialRequestPage({
  data,
  filters,
  projects,
  viewerRole,
  viewerId,
  actorName,
  pendingApprovals,
}: {
  data: MaterialRequestListDTO;
  filters: MaterialRequestFilters;
  projects: MaterialRequestProjectOption[];
  viewerRole: string;
  viewerId: string;
  actorName: string;
  pendingApprovals: { addendum: number; overbudget: number };
}) {
  const router = useRouter();
  const { toast } = useToast();
  const query = useMaterialRequestQuery(filters);
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const isAdmin = viewerRole === 'ADMIN';
  const { page, counts } = data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">
            Divisi Operasional Kantor
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Form Permintaan Barang
          </h1>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">
            Permintaan material lapangan: material utama dari Estimation Budget, material bantu
            dari Master Material, dan kebutuhan Non Project. Nomor formulir kertas wajib
            diisi manual (unik per proyek); persetujuan berjenjang sesuai pool budget (KT oleh
            QS, Overbudget oleh PIC, keputusan akhir Direksi).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/operasional/fpb/addendum">
            <Button
              variant="outline"
              aria-label={`FPB Addendum${
                pendingApprovals.addendum > 0
                  ? `, ${pendingApprovals.addendum} approval menunggu`
                  : ''
              }`}
            >
              FPB Addendum
              <ApprovalBadge count={pendingApprovals.addendum} />
            </Button>
          </Link>
          <Link href="/operasional/fpb/overbudget">
            <Button
              variant="outline"
              aria-label={`FPB Overbudget${
                pendingApprovals.overbudget > 0
                  ? `, ${pendingApprovals.overbudget} approval menunggu`
                  : ''
              }`}
            >
              FPB Overbudget
              <ApprovalBadge count={pendingApprovals.overbudget} />
            </Button>
          </Link>
          {isAdmin ? (
            <Button
              onClick={() => setDialog({ kind: 'create' })}
              leadingIcon={<Plus aria-hidden className="size-4" />}
            >
              Buat FPB
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Total FPB"
          value={counts.total}
          hint="Seluruh dokumen"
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
          icon={<FileClock className="size-4" />}
        />
        <KpiCard
          label="Disetujui"
          value={counts.disetujui}
          hint="Lolos persetujuan"
          tone="positive"
          icon={<FileCheck2 className="size-4" />}
        />
        <KpiCard
          label="Ditolak"
          value={counts.ditolak}
          hint={`${counts.dibatalkan} dibatalkan`}
          tone="negative"
          icon={<FileX2 className="size-4" />}
        />
      </div>

      <Card>
        <CardHeader
          title="Daftar FPB"
          description="10 baris per halaman. Pencarian dan filter diproses di server; klik Lihat untuk detail dan aksi."
        />
        <CardBody className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Cari FPB"
              placeholder="Cari nomor formulir, catatan, proyek, pemohon, material…"
              value={query.search}
              onChange={(event) => query.setSearch(event.target.value)}
              className="max-w-xs"
            />
            <Select
              aria-label="Filter jenis FPB"
              value={filters.type}
              onChange={(event) => query.setType(event.target.value)}
              className="max-w-[11rem]"
            >
              <option value="all">Semua Jenis</option>
              {MATERIAL_REQUEST_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter status FPB"
              value={filters.status}
              onChange={(event) => query.setStatus(event.target.value)}
              className="max-w-[11rem]"
            >
              <option value="all">Semua Status</option>
              {MATERIAL_REQUEST_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter proyek FPB"
              value={filters.projectId}
              onChange={(event) => query.setProjectId(event.target.value)}
              className="max-w-[16rem]"
            >
              <option value="all">Semua Proyek</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} — {project.name}
                </option>
              ))}
            </Select>
            <span className="text-xs text-slate-600">{page.total} FPB</span>
            {query.isPending ? (
              <span role="status" className="text-xs font-semibold text-indigo-700">
                Memuat…
              </span>
            ) : null}
          </div>

          {page.total === 0 && !filters.q && filters.type === 'all' && filters.status === 'all' && filters.projectId === 'all' ? (
            <EmptyState
              title="Belum ada FPB"
              description={
                isAdmin
                  ? 'Buat permintaan pertama dari tombol Buat FPB.'
                  : 'Belum ada dokumen yang perlu ditinjau.'
              }
              action={
                isAdmin ? (
                  <Button
                    size="sm"
                    onClick={() => setDialog({ kind: 'create' })}
                    leadingIcon={<Plus aria-hidden className="size-4" />}
                  >
                    Buat FPB
                  </Button>
                ) : undefined
              }
            />
          ) : page.items.length === 0 ? (
            <EmptyState
              title="Tidak ada FPB yang cocok"
              description="Ubah kata kunci atau filter yang dipilih."
            />
          ) : (
            <>
              <div className="overflow-x-auto" aria-busy={query.isPending}>
                <table className="w-full min-w-[1120px] border-collapse text-sm">
                  <caption className="sr-only">
                    Daftar Form Permintaan Barang beserta jenis, pool budget, proyek,
                    catatan, status, dan volume material
                  </caption>
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                      <th scope="col" className="px-2 py-2.5 font-semibold">Nomor Formulir</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Jenis</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Proyek</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Catatan</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Pemohon</th>
                      <th scope="col" className="px-2 py-2.5 text-right font-semibold">Item</th>
                      <th scope="col" className="px-2 py-2.5 text-right font-semibold">Volume</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Status</th>
                      <th scope="col" className="px-2 py-2.5 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.items.map((row) => (
                      <tr
                        key={row.id}
                        className="border-b border-slate-100 last:border-0 odd:bg-white even:bg-slate-50/60"
                      >
                        <td className="px-2 py-2.5">
                          <p className="font-mono text-xs font-semibold text-slate-900">
                            {row.formNumber ?? row.requestNumber}
                          </p>
                          <p className="text-xs text-slate-500">{row.requestNumber}</p>
                          <p className="text-xs text-slate-600">
                            {formatDateTimeWib(row.createdAt)}
                          </p>
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            <MaterialRequestTypeBadge type={row.type} />
                            <MaterialRequestPoolBadge pool={row.budgetPool} />
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-slate-700">
                          {row.project ? (
                            <>
                              <p className="font-medium text-slate-900">{row.project.name}</p>
                              <p className="text-xs text-slate-600">{row.project.code}</p>
                            </>
                          ) : (
                            <span className="text-slate-500">Non Project</span>
                          )}
                        </td>
                        <td className="max-w-[240px] px-2 py-2.5 text-slate-700">
                          {row.notes ? (
                            <span className="line-clamp-2" title={row.notes}>
                              {row.notes}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-slate-700">{row.requestedBy.name}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-slate-700">
                          {row.itemCount}
                        </td>
                        <td className="px-2 py-2.5 text-right text-xs text-slate-700">
                          {row.qtyByUom.length === 0
                            ? '—'
                            : row.qtyByUom
                                .map((qty) => `${formatDecimal(qty.qty)} ${qty.uom}`)
                                .join(' · ')}
                          {row.overItemCount > 0 ? (
                            <p className="mt-0.5 font-semibold text-amber-700">
                              {row.overItemCount} baris over
                            </p>
                          ) : null}
                        </td>
                        <td className="px-2 py-2.5">
                          <MaterialRequestStatusBadge status={row.status} />
                        </td>
                        <td className="px-2 py-2.5 text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setDialog({ kind: 'detail', id: row.id })}
                          >
                            Lihat
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <MaterialRequestPagination
                page={page.page}
                pageSize={page.pageSize}
                total={page.total}
                totalPages={page.totalPages}
                onPageChange={query.goToPage}
                disabled={query.isPending}
              />
            </>
          )}
        </CardBody>
      </Card>

      {dialog?.kind === 'create' || dialog?.kind === 'edit' ? (
        <MaterialRequestDialog
          key={dialog.kind === 'edit' ? `edit-${dialog.request.id}` : 'create'}
          open
          mode={dialog.kind === 'edit' ? 'edit' : 'create'}
          initial={dialog.kind === 'edit' ? dialog.request : null}
          projects={projects}
          actorName={actorName}
          onClose={() => setDialog(null)}
          onSaved={(message) => {
            toast('success', message);
            router.refresh();
          }}
        />
      ) : null}

      {dialog?.kind === 'detail' ? (
        <MaterialRequestDetailDialog
          key={dialog.id}
          open
          requestId={dialog.id}
          viewerRole={viewerRole}
          viewerId={viewerId}
          onClose={() => setDialog(null)}
          onEdit={(request) => setDialog({ kind: 'edit', request })}
          onChanged={() => router.refresh()}
        />
      ) : null}
    </div>
  );
}
