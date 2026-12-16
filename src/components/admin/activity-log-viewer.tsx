'use client';

import { format, parseISO, subDays } from 'date-fns';
import {
  Activity,
  CalendarDays,
  Filter,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Alert, EmptyState } from '@/components/ui/alert';
import { Badge, RoleBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { KpiCard } from '@/components/ui/kpi-card';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage } from '@/lib/api';
import type { AdminActivityLogPageDTO } from '@/lib/dto';
import { formatDateTimeWib } from '@/lib/format';
import {
  ACTION_CLASS,
  ACTION_LABELS,
  ENTITY_LABELS,
  ROLE_LABELS,
  type Role,
  roleLabel,
} from '@/lib/roles';

interface FilterState {
  projectId: string;
  userId: string;
  role: string;
  action: string;
  dateFrom: string;
  dateTo: string;
  page: number;
}

const PAGE_SIZE = 25;

/** Tanggal hari ini menurut kalender WIB (Asia/Jakarta), format YYYY-MM-DD. */
function todayWib(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((item) => item.type === type)?.value ?? '';

  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Menggeser tanggal kalender `YYYY-MM-DD` dengan aman (tanpa pergeseran zona). */
function shiftDate(value: string, days: number): string {
  return format(subDays(parseISO(value), days), 'yyyy-MM-dd');
}

export function ActivityLogViewer({
  initialData,
}: {
  initialData: AdminActivityLogPageDTO;
}) {
  const { toast } = useToast();
  const [data, setData] = useState<AdminActivityLogPageDTO>(initialData);
  const [filters, setFilters] = useState<FilterState>({
    projectId: '',
    userId: '',
    role: '',
    action: '',
    dateFrom: '',
    dateTo: '',
    page: 1,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const skipInitialFetch = useRef(true);

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }

    let cancelled = false;
    const params = new URLSearchParams();
    params.set('page', String(filters.page));
    params.set('pageSize', String(PAGE_SIZE));
    if (filters.projectId) params.set('projectId', filters.projectId);
    if (filters.userId) params.set('userId', filters.userId);
    if (filters.role) params.set('role', filters.role);
    if (filters.action) params.set('action', filters.action);
    if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
    if (filters.dateTo) params.set('dateTo', filters.dateTo);

    setLoading(true);
    setError(null);

    apiRequest<AdminActivityLogPageDTO>(
      `/api/admin/activity-logs?${params.toString()}`,
    )
      .then((result) => {
        if (!cancelled) {
          setData(result);
        }
      })
      .catch((requestError) => {
        if (!cancelled) {
          const message = errorMessage(requestError);
          setError(message);
          toast('danger', message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [filters]);

  const updateFilter = (
    key: Exclude<keyof FilterState, 'page'>,
    value: string,
  ) => {
    setFilters((current) => ({
      ...current,
      [key]: value,
      page: 1,
    }));
  };

  const resetFilters = () => {
    setFilters({
      projectId: '',
      userId: '',
      role: '',
      action: '',
      dateFrom: '',
      dateTo: '',
      page: 1,
    });
  };

  const applyDatePreset = (preset: 'today' | 'yesterday' | 'last7') => {
    const today = todayWib();
    const range =
      preset === 'today'
        ? { dateFrom: today, dateTo: '' }
        : preset === 'yesterday'
          ? { dateFrom: shiftDate(today, 1), dateTo: '' }
          : { dateFrom: shiftDate(today, 6), dateTo: today };

    setFilters((current) => ({
      ...current,
      ...range,
      page: 1,
    }));
  };

  const goToPage = (page: number) => {
    setFilters((current) => ({
      ...current,
      page: Math.min(Math.max(page, 1), data.pagination.totalPages),
    }));
  };

  const hasActiveFilter = Boolean(
    filters.projectId ||
      filters.userId ||
      filters.role ||
      filters.action ||
      filters.dateFrom ||
      filters.dateTo,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Activity Log
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Jejak audit terpusat seluruh mutasi data lintas proyek dan lintas
            pengguna. Hanya ADMIN yang dapat mengakses halaman ini.
          </p>
        </div>
        <Badge tone="indigo">
          <Activity aria-hidden className="size-3.5" />
          Audit Trail Sistem
        </Badge>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard
          label="Total Aktivitas Terfilter"
          value={data.pagination.total.toLocaleString('id-ID')}
          hint={`Halaman ${data.pagination.page} dari ${data.pagination.totalPages}`}
          icon={<Activity className="size-4" />}
        />
        <KpiCard
          label="Proyek Terdaftar"
          value={data.filters.projects.length.toLocaleString('id-ID')}
          hint="Pilihan filter proyek"
          tone="info"
          icon={<Filter className="size-4" />}
        />
        <KpiCard
          label="Akun Pengguna"
          value={data.filters.users.length.toLocaleString('id-ID')}
          hint="Pilihan filter pelaku"
          tone="positive"
          icon={<Search className="size-4" />}
        />
      </div>

      <Card>
        <CardHeader
          title="Filter & Pencarian"
          description="Saring berdasarkan tanggal (WIB), proyek, akun pelaku, role, atau jenis aksi. Perubahan filter langsung memuat ulang data."
          action={
            <Badge tone="info">
              <CalendarDays aria-hidden className="size-3.5" />
              Zona Waktu WIB (Asia/Jakarta)
            </Badge>
          }
        />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Filter Cepat
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => applyDatePreset('today')}
            >
              Hari Ini
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => applyDatePreset('yesterday')}
            >
              Kemarin
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => applyDatePreset('last7')}
            >
              7 Hari Terakhir
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={resetFilters}
              disabled={!hasActiveFilter}
              leadingIcon={<RotateCcw aria-hidden className="size-4" />}
            >
              Reset Filter
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Field
              label="Tanggal / Dari Tanggal"
              hint="Jika hanya kolom ini yang diisi, filter berlaku untuk satu tanggal tersebut (WIB)."
            >
              <Input
                type="date"
                value={filters.dateFrom}
                max={filters.dateTo || undefined}
                onChange={(event) =>
                  updateFilter('dateFrom', event.target.value)
                }
              />
            </Field>
            <Field
              label="Sampai Tanggal (Opsional)"
              hint="Kosongkan untuk pencarian satu tanggal spesifik."
            >
              <Input
                type="date"
                value={filters.dateTo}
                min={filters.dateFrom || undefined}
                onChange={(event) => updateFilter('dateTo', event.target.value)}
              />
            </Field>
            <Field label="Proyek">
              <Select
                value={filters.projectId}
                onChange={(event) =>
                  updateFilter('projectId', event.target.value)
                }
              >
                <option value="">Semua Proyek</option>
                {data.filters.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.code} — {project.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="User / Akun">
              <Select
                value={filters.userId}
                onChange={(event) =>
                  updateFilter('userId', event.target.value)
                }
              >
                <option value="">Semua Pengguna</option>
                {data.filters.users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} (@{user.username})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Role">
              <Select
                value={filters.role}
                onChange={(event) => updateFilter('role', event.target.value)}
              >
                <option value="">Semua Role</option>
                {(Object.keys(ROLE_LABELS) as Role[]).map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Jenis Aksi">
              <Select
                value={filters.action}
                onChange={(event) =>
                  updateFilter('action', event.target.value)
                }
              >
                <option value="">Semua Aksi</option>
                <option value="CREATE">Tambah (CREATE)</option>
                <option value="UPDATE">Ubah (UPDATE)</option>
                <option value="DELETE">Hapus (DELETE)</option>
              </Select>
            </Field>
          </div>
        </CardBody>
      </Card>

      {error ? (
        <Alert tone="danger" title="Gagal memuat Activity Log">
          {error}
        </Alert>
      ) : null}

      <Card>
        <CardHeader
          title="Riwayat Aktivitas"
          description={`Menampilkan ${data.logs.length} dari ${data.pagination.total.toLocaleString('id-ID')} aktivitas, diurutkan dari yang terbaru.`}
          action={
            loading ? (
              <Badge tone="info" dot>
                Memuat…
              </Badge>
            ) : (
              <Badge tone="neutral">
                Halaman {data.pagination.page}/{data.pagination.totalPages}
              </Badge>
            )
          }
        />
        <CardBody className="p-0">
          {data.logs.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="Belum ada aktivitas"
                description="Belum ada catatan perubahan yang sesuai dengan filter yang dipilih."
              />
            </div>
          ) : (
            <div className="matrix-scroll max-h-[640px]">
              <table className="w-full min-w-[1100px] border-collapse text-sm">
                <thead>
                  <tr className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-left text-xs uppercase tracking-wide text-slate-700">
                    <th className="px-3 py-2.5 font-semibold">Waktu</th>
                    <th className="px-2 py-2.5 font-semibold">
                      Nama &amp; Username Pelaku
                    </th>
                    <th className="px-2 py-2.5 font-semibold">Role</th>
                    <th className="px-2 py-2.5 font-semibold">Nama Proyek</th>
                    <th className="px-2 py-2.5 font-semibold">
                      Aksi yang Dilakukan
                    </th>
                    <th className="px-3 py-2.5 font-semibold">
                      Detail Perubahan
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.logs.map((log) => (
                    <tr
                      key={log.id}
                      className="border-b border-slate-100 align-top last:border-0 odd:bg-white even:bg-slate-50/60 hover:bg-indigo-50/40"
                    >
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                        {formatDateTimeWib(log.createdAt)}
                      </td>
                      <td className="px-2 py-2.5">
                        <span className="block font-medium text-slate-900">
                          {log.userName}
                        </span>
                        <span className="block text-xs text-slate-600">
                          @{log.userUsername}
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <RoleBadge
                          role={log.userRole}
                          title={roleLabel(log.userRole)}
                        />
                      </td>
                      <td className="px-2 py-2.5">
                        {log.projectName ? (
                          <>
                            <span className="block font-medium text-slate-900">
                              {log.projectName}
                            </span>
                            <span className="block font-mono text-xs text-slate-600">
                              {log.projectCode}
                            </span>
                          </>
                        ) : (
                          <span className="text-slate-400">
                            — (tingkat sistem)
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${
                            ACTION_CLASS[log.action] ?? ACTION_CLASS.UPDATE
                          }`}
                        >
                          {ACTION_LABELS[log.action] ?? log.action}
                        </span>
                        <span className="mt-1 block text-xs font-medium text-slate-700">
                          {ENTITY_LABELS[log.entityName] ?? log.entityName}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="block font-mono text-xs text-slate-500">
                          ID: {log.entityId}
                        </span>
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs font-semibold text-indigo-700 hover:underline">
                            Lihat nilai sebelum &amp; sesudah
                          </summary>
                          <pre className="mt-1 max-h-56 max-w-lg overflow-auto rounded bg-slate-50 p-2 text-xs leading-relaxed text-slate-700">
                            {JSON.stringify(
                              {
                                sebelum: log.oldValue,
                                sesudah: log.newValue,
                              },
                              null,
                              2,
                            )}
                          </pre>
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 text-sm">
          <p className="text-xs text-slate-600">
            Halaman {data.pagination.page} dari {data.pagination.totalPages} •{' '}
            {data.pagination.total.toLocaleString('id-ID')} aktivitas
          </p>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={loading || data.pagination.page <= 1}
              onClick={() => goToPage(data.pagination.page - 1)}
            >
              Sebelumnya
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={
                loading || data.pagination.page >= data.pagination.totalPages
              }
              onClick={() => goToPage(data.pagination.page + 1)}
            >
              Berikutnya
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
