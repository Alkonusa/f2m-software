'use client';

import { Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { EmptyState } from '@/components/ui/alert';
import { ProjectStatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/field';
import type { MasterPageDTO, MasterProjectDTO } from '@/lib/dto';
import { formatCurrency, periodLabel } from '@/lib/format';
import type { MasterFilters } from '@/lib/master';
import { PROJECT_STATUS_LABELS } from '@/lib/roles';
import { MasterPagination } from './master-pagination';
import { useMasterQuery } from './master-query';
import { NewProjectDialog } from './new-project-dialog';

const STATUS_OPTIONS = Object.entries(PROJECT_STATUS_LABELS);

/**
 * Tab Master Proyek: daftar proyek lintas workspace (seperti Master Material),
 * tombol Tambah Proyek di atas tabel, dan tombol Edit per baris.
 */
export function ProjectTab({
  page,
  filters,
}: {
  page: MasterPageDTO<MasterProjectDTO>;
  filters: MasterFilters;
}) {
  const router = useRouter();
  const query = useMasterQuery('proyek', filters);
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <Card>
      <CardHeader
        title="Master Proyek"
        description="Daftar proyek lintas workspace. Klik Edit untuk membuka identitas proyek, lead-time, dan ringkasan kontrak."
        action={
          <Button
            type="button"
            size="sm"
            onClick={() => setDialogOpen(true)}
            leadingIcon={<Plus aria-hidden className="size-4" />}
          >
            Tambah Proyek
          </Button>
        }
      />
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Cari proyek"
            placeholder="Cari kode, nama, lokasi, owner..."
            value={query.search}
            onChange={(event) => query.setSearch(event.target.value)}
            className="max-w-xs"
          />
          <Select
            aria-label="Filter status proyek"
            value={filters.status}
            onChange={(event) => query.setStatus(event.target.value)}
            className="max-w-[12rem]"
          >
            <option value="all">Semua Status</option>
            {STATUS_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <span className="text-xs text-slate-600">{page.total} proyek</span>
          {query.isPending ? (
            <span role="status" className="text-xs font-semibold text-indigo-700">
              Memuat...
            </span>
          ) : null}
        </div>

        {page.total === 0 ? (
          <EmptyState
            title="Belum ada proyek"
            description={
              filters.q.trim() !== '' || filters.status !== 'all'
                ? 'Tidak ada proyek yang cocok dengan pencarian atau filter.'
                : 'Tambahkan proyek pertama. Proyek baru otomatis muncul di Daftar Proyek pada Portfolio Dashboard.'
            }
            action={
              filters.q.trim() === '' && filters.status === 'all' ? (
                <Button type="button" size="sm" onClick={() => setDialogOpen(true)}>
                  Tambah Proyek
                </Button>
              ) : undefined
            }
          />
        ) : page.items.length === 0 ? (
          <EmptyState title="Tidak ada proyek yang cocok" description="Ubah kata kunci atau filter." />
        ) : (
          <>
            <div className="overflow-x-auto" aria-busy={query.isPending}>
              <table className="w-full min-w-[860px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                    <th className="px-2 py-2.5 font-semibold">Kode</th>
                    <th className="px-2 py-2.5 font-semibold">Proyek</th>
                    <th className="px-2 py-2.5 font-semibold">Lokasi / Owner</th>
                    <th className="px-2 py-2.5 text-right font-semibold">Nilai Kontrak</th>
                    <th className="px-2 py-2.5 font-semibold">Periode Cash Flow</th>
                    <th className="px-2 py-2.5 text-right font-semibold">Anggota</th>
                    <th className="px-2 py-2.5 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-slate-100 last:border-0 odd:bg-white even:bg-slate-50/60"
                    >
                      <td className="px-2 py-2.5 font-mono text-xs font-semibold text-slate-800">
                        {row.code}
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex flex-col gap-1">
                          <span className="font-medium text-slate-900">{row.name}</span>
                          <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                            <ProjectStatusBadge status={row.status} />
                            <span>
                              {row.contractCount} kontrak
                              {row.startDate ? ` • mulai ${row.startDate}` : ''}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-slate-700">
                        <div className="flex flex-col">
                          <span>{row.location ?? '—'}</span>
                          <span className="text-xs text-slate-500">{row.ownerName ?? '—'}</span>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-right font-medium tabular-nums text-slate-900">
                        {formatCurrency(row.contractValue)}
                      </td>
                      <td className="px-2 py-2.5 text-xs text-slate-700">
                        {periodLabel(row.cashFlow.startYear, row.cashFlow.startMonth)} –{' '}
                        {periodLabel(row.cashFlow.endYear, row.cashFlow.endMonth)}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-slate-700">
                        {row.memberCount}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <Link
                          href={`/master/proyek/${row.id}`}
                          className="inline-flex"
                          aria-label={`Edit proyek ${row.name}`}
                        >
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            leadingIcon={<Pencil aria-hidden className="size-4" />}
                          >
                            Edit
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <MasterPagination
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

      <NewProjectDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCreated={() => router.refresh()}
      />
    </Card>
  );
}
