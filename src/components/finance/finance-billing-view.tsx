'use client';

import { format } from 'date-fns';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ReceiptText,
  RotateCcw,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { Alert, EmptyState } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { KpiCard } from '@/components/ui/kpi-card';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage } from '@/lib/api';
import type { FinanceBillingPageDTO } from '@/lib/dto';
import { formatCurrency, formatDate } from '@/lib/format';
import { FINANCE_BILLING_STATUS_LABELS } from '@/lib/roles';

interface BillingFilterState {
  projectId: string;
  status: string;
  dateFrom: string;
  dateTo: string;
  q: string;
  page: number;
  pageSize: number;
}

const STATUS_OPTIONS = ['SEMUA', 'DIAJUKAN', 'OVERDUE', 'LUNAS', 'DRAFT'] as const;

const STATUS_TONES: Record<string, 'neutral' | 'success' | 'warning' | 'danger' | 'info'> = {
  DRAFT: 'neutral',
  DIAJUKAN: 'warning',
  OVERDUE: 'danger',
  LUNAS: 'success',
};

function buildParams(filters: BillingFilterState, includePage = true): string {
  const params = new URLSearchParams();

  if (filters.projectId) params.set('projectId', filters.projectId);
  if (filters.status !== 'SEMUA') params.set('status', filters.status);
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  if (filters.q) params.set('q', filters.q);

  if (includePage) {
    params.set('page', String(filters.page));
    params.set('pageSize', String(filters.pageSize));
  }

  return params.toString();
}

function dueLabel(daysUntilDue: number | null, paid: boolean): string {
  if (paid) {
    return 'Lunas';
  }

  if (daysUntilDue === null) {
    return 'Tanpa jatuh tempo';
  }

  if (daysUntilDue < 0) {
    return `Lewat ${Math.abs(daysUntilDue)} hari`;
  }

  if (daysUntilDue === 0) {
    return 'Jatuh tempo hari ini';
  }

  return `${daysUntilDue} hari lagi`;
}

/**
 * Halaman Finance → Semua Tagihan (lintas proyek, read-only).
 *
 * Seluruh nominal diterima sebagai string desimal dari server; komponen ini
 * hanya memformat tampilan. Aksi tulis dilakukan pada workspace proyek.
 */
export function FinanceBillingView({
  initialData,
  userRole,
}: {
  initialData: FinanceBillingPageDTO;
  userRole?: string;
}) {
  const { toast } = useToast();
  const canSeeAllProjects = userRole === 'ADMIN' || userRole === 'DIREKSI';
  const [data, setData] = useState<FinanceBillingPageDTO>(initialData);
  const [filters, setFilters] = useState<BillingFilterState>({
    projectId: '',
    status: 'SEMUA',
    dateFrom: '',
    dateTo: '',
    q: '',
    page: 1,
    pageSize: 25,
  });
  const [searchInput, setSearchInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const skipInitialFetch = useRef(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) =>
        current.q === searchInput ? current : { ...current, q: searchInput, page: 1 },
      );
    }, 350);

    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    apiRequest<FinanceBillingPageDTO>(`/api/finance/tagihan?${buildParams(filters)}`)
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
  }, [filters, toast]);

  const updateFilter = (
    key: 'projectId' | 'status' | 'dateFrom' | 'dateTo',
    value: string,
  ) => {
    setFilters((current) => ({ ...current, [key]: value, page: 1 }));
  };

  const resetFilters = () => {
    setSearchInput('');
    setFilters((current) => ({
      ...current,
      projectId: '',
      status: 'SEMUA',
      dateFrom: '',
      dateTo: '',
      q: '',
      page: 1,
    }));
  };

  const hasActiveFilter = Boolean(
    filters.projectId ||
      filters.dateFrom ||
      filters.dateTo ||
      filters.q ||
      filters.status !== 'SEMUA',
  );

  const exportExcel = async () => {
    if (exporting) {
      return;
    }

    setExporting(true);

    try {
      const response = await fetch(`/api/finance/tagihan/export?${buildParams(filters, false)}`);

      if (!response.ok) {
        let message = 'Gagal mengunduh laporan Excel Semua Tagihan.';
        try {
          const body = (await response.json()) as { error?: { message?: string } };
          message = body.error?.message ?? message;
        } catch {
          // Respons non-JSON: pakai pesan bawaan.
        }
        throw new Error(message);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `F2M_Semua_Tagihan_${format(new Date(), 'yyyyMMdd')}.xlsx`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      toast('success', 'Laporan Excel Semua Tagihan berhasil diunduh.');
    } catch (exportError) {
      toast('danger', errorMessage(exportError));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Semua Tagihan</h1>
          <p className="mt-1 text-sm text-slate-600">
            Pantau tagihan kontrak lintas proyek: status pengajuan, jatuh tempo, dan pembayaran.
            {canSeeAllProjects
              ? ' Anda melihat seluruh proyek.'
              : ' Anda melihat tagihan proyek tempat Anda menjadi anggota.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void exportExcel()}
            loading={exporting}
            leadingIcon={<Download aria-hidden className="size-4" />}
          >
            Export Excel
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Nilai Tagihan"
          value={formatCurrency(data.kpis.totalAmount)}
          hint={`${data.kpis.count} tagihan`}
          icon={<ReceiptText className="size-4" />}
        />
        <KpiCard
          label="Sudah Dibayar"
          value={formatCurrency(data.kpis.paidAmount)}
          hint={`${data.kpis.paidCount} tagihan lunas`}
          tone="positive"
          icon={<CheckCircle2 className="size-4" />}
        />
        <KpiCard
          label="Outstanding"
          value={formatCurrency(data.kpis.outstandingAmount)}
          hint={`${data.kpis.notPaidCount} tagihan belum dibayar`}
          tone="info"
          icon={<Clock className="size-4" />}
        />
        <KpiCard
          label="Overdue"
          value={formatCurrency(data.kpis.overdueAmount)}
          hint={`${data.kpis.overdueCount} tagihan lewat jatuh tempo`}
          tone="negative"
          icon={<AlertTriangle className="size-4" />}
        />
      </div>

      <Card>
        <CardHeader
          title="Filter Tagihan"
          description={`Tanggal acuan: ${data.today} (WIB)`}
          action={
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={resetFilters}
              disabled={!hasActiveFilter}
              leadingIcon={<RotateCcw aria-hidden className="size-4" />}
            >
              Reset Filter
            </Button>
          }
        />
        <CardBody className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Field label="Proyek">
            <Select
              value={filters.projectId}
              onChange={(event) => updateFilter('projectId', event.target.value)}
            >
              <option value="">Semua proyek</option>
              {data.filters.projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} — {project.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select
              value={filters.status}
              onChange={(event) => updateFilter('status', event.target.value)}
            >
              {STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {FINANCE_BILLING_STATUS_LABELS[status] ?? status}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Jatuh Tempo dari">
            <Input
              type="date"
              value={filters.dateFrom}
              onChange={(event) => updateFilter('dateFrom', event.target.value)}
            />
          </Field>
          <Field label="Jatuh Tempo sampai">
            <Input
              type="date"
              value={filters.dateTo}
              onChange={(event) => updateFilter('dateTo', event.target.value)}
            />
          </Field>
          <Field label="Pencarian">
            <Input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="No. invoice, kontrak, proyek"
            />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Daftar Tagihan"
          description={`${data.pagination.total} tagihan sesuai filter`}
          action={
            loading ? (
              <Badge tone="info" dot>
                Memuat…
              </Badge>
            ) : (
              <Badge tone="neutral">{data.rows.length} baris ini</Badge>
            )
          }
        />
        <CardBody className="space-y-3">
          {error ? (
            <Alert tone="danger" title="Gagal memuat tagihan">
              {error}
            </Alert>
          ) : null}

          {data.rows.length === 0 ? (
            <EmptyState
              title="Belum ada tagihan yang cocok"
              description="Tidak ada tagihan kontrak yang sesuai dengan filter yang dipilih."
            />
          ) : (
            <div className="max-h-[640px] overflow-auto">
              <table className="w-full min-w-[1160px] border-collapse text-sm">
                <thead>
                  <tr className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-left text-xs uppercase tracking-wide text-slate-700">
                    <th className="px-3 py-2.5 font-semibold">No. Invoice</th>
                    <th className="px-2 py-2.5 font-semibold">Proyek</th>
                    <th className="px-2 py-2.5 font-semibold">Kontrak</th>
                    <th className="px-2 py-2.5 font-semibold">Periode</th>
                    <th className="px-2 py-2.5 font-semibold">Ajukan</th>
                    <th className="px-2 py-2.5 font-semibold">Jatuh Tempo</th>
                    <th className="px-2 py-2.5 font-semibold">Bayar</th>
                    <th className="px-2 py-2.5 text-right font-semibold">Nominal</th>
                    <th className="px-2 py-2.5 text-right font-semibold">Progres</th>
                    <th className="px-2 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-slate-100 align-top last:border-0 odd:bg-white even:bg-slate-50/60 hover:bg-indigo-50/40"
                    >
                      <td className="px-3 py-2.5">
                        <span className="block font-semibold text-slate-900">
                          {row.invoiceNumber}
                        </span>
                        {row.notes ? (
                          <span className="block text-xs text-slate-600">{row.notes}</span>
                        ) : null}
                      </td>
                      <td className="px-2 py-2.5">
                        <Link
                          href={`/projects/${row.projectId}`}
                          className="font-medium text-indigo-700 underline-offset-2 hover:underline"
                        >
                          {row.projectCode} — {row.projectName}
                        </Link>
                        <span className="block text-xs text-slate-600">{row.projectStatus}</span>
                      </td>
                      <td className="px-2 py-2.5 text-slate-900">{row.contractName}</td>
                      <td className="px-2 py-2.5 text-slate-700">
                        {row.periodMonth}/{row.periodYear}
                      </td>
                      <td className="px-2 py-2.5 text-slate-700">
                        {formatDate(row.submittedDate)}
                      </td>
                      <td className="px-2 py-2.5">
                        <span className="block text-slate-900">{formatDate(row.dueDate)}</span>
                        <span
                          className={
                            row.isOverdue
                              ? 'block text-xs font-semibold text-rose-700'
                              : 'block text-xs text-slate-600'
                          }
                        >
                          {dueLabel(row.daysUntilDue, row.displayStatus === 'LUNAS')}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-slate-700">
                        {row.paidDate ? formatDate(row.paidDate) : '—'}
                      </td>
                      <td className="num px-2 py-2.5 text-right font-medium text-slate-900">
                        {formatCurrency(row.amountNetto)}
                      </td>
                      <td className="num px-2 py-2.5 text-right text-slate-700">
                        {row.billedProgressPct ?? '—'}
                      </td>
                      <td className="px-2 py-2.5">
                        <Badge tone={STATUS_TONES[row.displayStatus] ?? 'neutral'}>
                          {FINANCE_BILLING_STATUS_LABELS[row.displayStatus] ?? row.displayStatus}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <Link
                          href={`/projects/${row.projectId}?tab=billing`}
                          className="text-xs font-semibold text-indigo-700 underline-offset-2 hover:underline"
                        >
                          Lihat Tagihan
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-sm">
            <p className="text-slate-600">
              Total {data.pagination.total.toLocaleString('id-ID')} tagihan •{' '}
              {data.pagination.pageSize} per halaman
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={data.pagination.page <= 1 || loading}
                onClick={() =>
                  setFilters((current) => ({ ...current, page: current.page - 1 }))
                }
              >
                Sebelumnya
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={data.pagination.page >= data.pagination.totalPages || loading}
                onClick={() =>
                  setFilters((current) => ({ ...current, page: current.page + 1 }))
                }
              >
                Berikutnya
              </Button>
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
