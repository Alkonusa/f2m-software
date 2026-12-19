'use client';

import Decimal from 'decimal.js';
import { Plus, Trash2, Wallet } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { Alert, EmptyState } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { buildBillingKpi } from '@/core/engine/billingKpi';
import { apiRequest, errorMessage } from '@/lib/api';
import type { CashFlowDTO, ContractBillingDTO, ProjectDetailDTO } from '@/lib/dto';
import { formatCurrency, formatDate, periodKey, periodLabel } from '@/lib/format';
import type { Role } from '@/lib/roles';
import {
  BillingPaymentDialog,
  BillingSubmitDialog,
  type BillingSubmitPayload,
} from './billing-dialogs';
import type { NotifyFn } from './project-workspace';

const cellClass =
  'border-b border-slate-200 px-2.5 py-2 text-right text-sm tabular-nums whitespace-nowrap';
const headCellClass =
  'matrix-head sticky top-0 z-20 min-w-[112px] border-b border-r border-slate-200 bg-slate-100 px-2.5 py-2 text-right text-xs font-bold text-slate-700';

interface TooltipEntry {
  dataKey?: string | number;
  name?: string | number;
  value?: number | string;
  color?: string;
}

const SERIES = [
  { key: 'rencanaTagihan', name: 'Rencana Tagihan', color: '#10b981' },
  { key: 'siapTagih', name: 'Siap Tagih', color: '#6ee7b7' },
  { key: 'diajukan', name: 'Diajukan', color: '#f59e0b' },
  { key: 'cair', name: 'Cair', color: '#4f46e5' },
] as const;

const MATRIX_ROWS = [
  { key: 'rencanaTagihan', label: 'Rencana Tagihan', hint: 'MonthlyProgressPlan', valueClass: 'font-medium text-emerald-700' },
  { key: 'siapTagih', label: 'Realisasi Siap Tagih', hint: 'MonthlyProgressRealization', valueClass: 'font-medium text-teal-700' },
  { key: 'diajukan', label: 'Pengajuan Tagihan (DIAJUKAN)', hint: 'ContractBilling.submittedDate', valueClass: 'font-medium text-amber-700' },
  { key: 'cair', label: 'Pembayaran / Cash In Aktual (LUNAS)', hint: 'ContractBilling.paidDate', valueClass: 'font-medium text-indigo-700' },
  { key: 'unbilledWork', label: 'Unbilled Work (Kumulatif)', hint: 'Siap Tagih − Diajukan', valueClass: 'text-slate-800' },
  { key: 'outstandingTagihan', label: 'Outstanding Tagihan (Kumulatif)', hint: 'Diajukan − Cair', valueClass: 'text-slate-800' },
] as const;

function axisTick(value: number): string {
  const absolute = Math.abs(value);

  if (absolute >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(1)} M`;
  }

  if (absolute >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(0)} jt`;
  }

  return String(value);
}

function BillingTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
}) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-slate-700">{label}</p>
      <ul className="space-y-0.5">
        {payload.map((entry) => (
          <li key={String(entry.dataKey)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-500">
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="font-semibold tabular-nums text-slate-800">
              {formatCurrency(Number(entry.value ?? 0))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BillingKpiCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  tone: 'emerald' | 'amber' | 'indigo' | 'slate';
}) {
  const toneClass = {
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    amber: 'border-amber-200 bg-amber-50 text-amber-900',
    indigo: 'border-indigo-200 bg-indigo-50 text-indigo-900',
    slate: 'border-slate-200 bg-slate-50 text-slate-900',
  }[tone];

  return (
    <div className={`rounded-lg border px-3 py-2 ${toneClass}`}>
      <p className="text-xs font-semibold uppercase tracking-wide opacity-80">{label}</p>
      <p className="num mt-0.5 text-lg font-semibold">{value}</p>
      <p className="mt-0.5 text-xs opacity-80">{hint}</p>
    </div>
  );
}

function BillingStatusBadge({ billing }: { billing: ContractBillingDTO }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge
        tone={
          billing.status === 'LUNAS'
            ? 'success'
            : billing.status === 'DIAJUKAN'
              ? 'warning'
              : 'neutral'
        }
      >
        {billing.status}
      </Badge>
      {billing.isOverdue ? <Badge tone="danger">Jatuh tempo</Badge> : null}
    </span>
  );
}

/**
 * Tab ke-5: Penagihan & Cash In.
 *
 * Baris rencana/siap tagih berasal dari DTO `cashFlow`; baris diajukan/cair
 * berasal dari `ContractBilling` (submittedDate/paidDate). Belum ada model
 * billing? matriks tetap aman dengan nilai 0.
 */
export function BillingTab({
  project,
  cashFlow,
  billings,
  effectiveRole,
  notify,
}: {
  project: ProjectDetailDTO;
  cashFlow: CashFlowDTO;
  billings: ContractBillingDTO[];
  effectiveRole: Role;
  notify: NotifyFn;
}) {
  const router = useRouter();
  const canManage = effectiveRole === 'ADMIN' || effectiveRole === 'KEUANGAN';
  const isAdmin = effectiveRole === 'ADMIN';
  const [submitOpen, setSubmitOpen] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState<ContractBillingDTO | null>(null);
  const [dialogLoading, setDialogLoading] = useState(false);
  const [dialogError, setDialogError] = useState<unknown>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);

  const kpi = useMemo(
    () =>
      buildBillingKpi({
        months: cashFlow.months,
        contracts: cashFlow.contracts.map((contract) => ({
          contractId: contract.contractId,
          months: contract.months,
        })),
        billings: billings.map((billing) => ({
          id: billing.id,
          contractId: billing.contractId,
          status: billing.status,
          submittedDate: billing.submittedDate,
          dueDate: billing.dueDate,
          paidDate: billing.paidDate,
          amountNetto: billing.amountNetto,
          billedProgressPct: billing.billedProgressPct,
        })),
      }),
    [cashFlow, billings],
  );

  const chartData = useMemo(
    () =>
      kpi.matrix.map((point) => ({
        ...point,
        label: periodLabel(point.periodYear, point.periodMonth),
      })),
    [kpi.matrix],
  );

  const periodOptions = useMemo(
    () =>
      cashFlow.months.map((month) => ({
        key: periodKey(month.periodYear, month.periodMonth),
        year: month.periodYear,
        month: month.periodMonth,
        label: periodLabel(month.periodYear, month.periodMonth),
      })),
    [cashFlow.months],
  );

  const contractOptions = useMemo(
    () =>
      project.contracts.map((contract) => {
        const cashInContract = cashFlow.contracts.find(
          (entry) => entry.contractId === contract.id,
        );
        const realizationDeltaByPeriod: Record<string, string | null> = {};

        for (const month of cashInContract?.months ?? []) {
          realizationDeltaByPeriod[periodKey(month.periodYear, month.periodMonth)] =
            month.realizedDeltaProgress;
        }

        const billedByPeriod: Record<string, string> = {};

        for (const billing of billings) {
          if (
            billing.contractId !== contract.id ||
            billing.billedProgressPct === null
          ) {
            continue;
          }

          const key = periodKey(billing.periodYear, billing.periodMonth);
          billedByPeriod[key] = new Decimal(billedByPeriod[key] ?? 0)
            .plus(billing.billedProgressPct)
            .toFixed(2);
        }

        return {
          id: contract.id,
          name: contract.name,
          billingTopDays: contract.billingTopDays,
          contractValue: contract.contractValue,
          dpPercentage: contract.dpPercentage,
          retentionPercentage: contract.retentionPercentage,
          realizationDeltaByPeriod,
          billedByPeriod,
        };
      }),
    [project.contracts, cashFlow.contracts, billings],
  );

  const submitBilling = async (payload: BillingSubmitPayload) => {
    if (dialogLoading) return;
    setDialogLoading(true);
    setDialogError(null);

    try {
      await apiRequest(`/api/projects/${project.id}/billings`, {
        method: 'POST',
        body: JSON.stringify({ action: 'create-billing', payload }),
      });
      notify('success', 'Tagihan berhasil diajukan.');
      setSubmitOpen(false);
      router.refresh();
    } catch (error) {
      setDialogError(error);
      notify('danger', errorMessage(error));
    } finally {
      setDialogLoading(false);
    }
  };

  const markPaid = async (paidDate: string) => {
    if (!paymentTarget || dialogLoading) return;
    setDialogLoading(true);
    setDialogError(null);

    try {
      await apiRequest(`/api/projects/${project.id}/billings`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'mark-billing-paid',
          payload: { billingId: paymentTarget.id, paidDate },
        }),
      });
      notify('success', `Tagihan ${paymentTarget.invoiceNumber} ditandai lunas.`);
      setPaymentTarget(null);
      router.refresh();
    } catch (error) {
      setDialogError(error);
      notify('danger', errorMessage(error));
    } finally {
      setDialogLoading(false);
    }
  };

  const deleteBilling = async (billing: ContractBillingDTO) => {
    if (
      !window.confirm(
        `Hapus tagihan ${billing.invoiceNumber} (${formatCurrency(billing.amountNetto)})?`,
      )
    ) {
      return;
    }

    if (pendingAction) return;
    setPendingAction(`delete-${billing.id}`);

    try {
      await apiRequest(`/api/projects/${project.id}/billings`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'delete-billing',
          payload: { billingId: billing.id },
        }),
      });
      notify('success', `Tagihan ${billing.invoiceNumber} dihapus.`);
      router.refresh();
    } catch (error) {
      notify('danger', errorMessage(error));
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <BillingKpiCard
          label="Belum Ditagih (Unbilled)"
          value={formatCurrency(kpi.unbilledAmount.toFixed(2))}
          hint={`Siap tagih ${formatCurrency(kpi.totalRealizedCashIn.toFixed(2))}`}
          tone="emerald"
        />
        <BillingKpiCard
          label="Billing Rate"
          value={`${kpi.billingRate.mul(100).toFixed(2)}%`}
          hint={`Diajukan ${formatCurrency(kpi.totalSubmitted.toFixed(2))}`}
          tone="amber"
        />
        <BillingKpiCard
          label="Collection Rate"
          value={`${kpi.collectionRate.mul(100).toFixed(2)}%`}
          hint={`Cair ${formatCurrency(kpi.totalPaid.toFixed(2))}`}
          tone="indigo"
        />
        <BillingKpiCard
          label="Rata-rata Hari Cair (DSO)"
          value={`${kpi.avgDsoDays.toFixed(1)} hari`}
          hint={
            kpi.overdueCount > 0
              ? `${kpi.overdueCount} tagihan jatuh tempo (${formatCurrency(kpi.overdueAmount.toFixed(2))})`
              : 'Tidak ada tagihan jatuh tempo'
          }
          tone={kpi.overdueCount > 0 ? 'amber' : 'slate'}
        />
      </div>

      <Card>
        <CardHeader
          title="Grafik Perbandingan Penagihan"
          description="Rencana Tagihan vs Siap Tagih vs Diajukan vs Cair per bulan."
          action={<Badge tone="neutral">{chartData.length} bulan</Badge>}
        />
        <CardBody>
          <div
            className="h-72 w-full"
            role="img"
            aria-label={`Grafik perbandingan 4 seri penagihan: ${chartData.length} bulan.`}
            data-testid="billing-comparison-chart"
          >
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={{ stroke: '#e2e8f0' }}
                  interval="preserveStartEnd"
                  minTickGap={16}
                />
                <YAxis
                  tickFormatter={axisTick}
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  width={62}
                />
                <Tooltip content={<BillingTooltip />} />
                <Legend
                  wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
                  iconType="circle"
                  iconSize={8}
                />
                {SERIES.map((series) => (
                  <Bar
                    key={series.key}
                    dataKey={series.key}
                    name={series.name}
                    fill={series.color}
                    radius={[3, 3, 0, 0]}
                    barSize={9}
                  />
                ))}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Matriks Cash In & Penagihan Bulanan"
          description="Jeda waktu antara progres, pengajuan invoice, dan pembayaran/cair terlihat per kolom periode."
          action={<Badge tone="neutral">{kpi.matrix.length} bulan</Badge>}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {SERIES.map((series) => (
              <span key={series.key} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: series.color }}
                />
                {series.name}
              </span>
            ))}
          </div>
          <span className="font-medium text-slate-600">
            Unbilled & Outstanding dihitung kumulatif
          </span>
        </div>
        <CardBody className="p-0">
          <div className="matrix-scroll max-h-[560px]">
            <table className="w-full min-w-[1180px] border-collapse text-sm">
              <caption className="sr-only">
                Matriks Cash In dan penagihan bulanan: rencana tagihan, siap tagih,
                diajukan, cair, unbilled work, dan outstanding tagihan
              </caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="matrix-head sticky left-0 top-0 z-30 min-w-[300px] border-b border-r border-slate-300 bg-slate-100 px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-slate-700"
                  >
                    Komponen / Periode
                  </th>
                  {kpi.matrix.map((point) => (
                    <th
                      key={`${point.periodYear}-${point.periodMonth}`}
                      scope="col"
                      className={headCellClass}
                    >
                      <span className="block">
                        {periodLabel(point.periodYear, point.periodMonth)}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MATRIX_ROWS.map((row) => (
                  <tr key={row.key} className="bg-white hover:bg-slate-50">
                    <td className="sticky-col border-b border-slate-200 bg-white px-3 py-2.5">
                      <span className="block text-sm font-semibold text-slate-900">
                        {row.label}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-600">{row.hint}</span>
                    </td>
                    {kpi.matrix.map((point) => {
                      const value = point[row.key];

                      return (
                        <td
                          key={`${point.periodYear}-${point.periodMonth}`}
                          className={`${cellClass} ${row.valueClass}`}
                        >
                          {value === 0 ? '—' : formatCurrency(value)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Daftar Pengajuan & Pembayaran Tagihan"
          description="Tagihan parsial didukung; status DIAJUKAN dapat diubah menjadi LUNAS saat uang cair."
          action={
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setDialogError(null);
                setSubmitOpen(true);
              }}
              disabled={!canManage || project.contracts.length === 0}
              leadingIcon={<Plus aria-hidden className="size-4" />}
            >
              Ajukan Tagihan
            </Button>
          }
        />
        <CardBody className="space-y-3">
          {billings.length === 0 ? (
            <EmptyState
              title="Belum ada tagihan"
              description="Ajukan tagihan pertama dari kontrak yang sudah memiliki kontrak aktif."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-600">
                    <th className="px-3 py-2 font-semibold">Invoice / BAPP</th>
                    <th className="px-2 py-2 font-semibold">Kontrak</th>
                    <th className="px-2 py-2 font-semibold">Periode</th>
                    <th className="px-2 py-2 font-semibold">Diajukan</th>
                    <th className="px-2 py-2 font-semibold">Jatuh Tempo</th>
                    <th className="px-2 py-2 font-semibold">Cair</th>
                    <th className="px-2 py-2 text-right font-semibold">Nominal</th>
                    <th className="px-2 py-2 text-right font-semibold">% Ditagih</th>
                    <th className="px-2 py-2 font-semibold">Status</th>
                    <th className="px-3 py-2 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {billings.map((billing) => (
                    <tr
                      key={billing.id}
                      className="border-b border-slate-100 odd:bg-white even:bg-slate-50/60"
                    >
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {billing.invoiceNumber}
                      </td>
                      <td className="px-2 py-2 text-slate-700">{billing.contractName}</td>
                      <td className="px-2 py-2 text-slate-700">
                        {periodLabel(billing.periodYear, billing.periodMonth)}
                      </td>
                      <td className="px-2 py-2 text-slate-700">
                        {formatDate(billing.submittedDate)}
                      </td>
                      <td className="px-2 py-2 text-slate-700">
                        {formatDate(billing.dueDate)}
                      </td>
                      <td className="px-2 py-2 text-slate-700">
                        {billing.paidDate ? formatDate(billing.paidDate) : '—'}
                      </td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums text-slate-900">
                        {formatCurrency(billing.amountNetto)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-700">
                        {billing.billedProgressPct === null
                          ? '—'
                          : `${Number(billing.billedProgressPct)}%`}
                      </td>
                      <td className="px-2 py-2">
                        <BillingStatusBadge billing={billing} />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1.5">
                          {billing.status === 'DIAJUKAN' && canManage ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              loading={pendingAction === `paid-${billing.id}`}
                              onClick={() => {
                                setDialogError(null);
                                setPaymentTarget(billing);
                              }}
                              leadingIcon={<Wallet aria-hidden className="size-3.5" />}
                            >
                              Catat Pembayaran
                            </Button>
                          ) : null}
                          {isAdmin ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              loading={pendingAction === `delete-${billing.id}`}
                              onClick={() => void deleteBilling(billing)}
                              leadingIcon={<Trash2 aria-hidden className="size-3.5" />}
                            >
                              Hapus
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {submitOpen ? (
        <BillingSubmitDialog
          open={submitOpen}
          onClose={() => setSubmitOpen(false)}
          contracts={contractOptions}
          periods={periodOptions}
          canOverride={isAdmin}
          onSubmit={submitBilling}
          loading={dialogLoading}
          error={dialogError}
        />
      ) : null}

      {paymentTarget ? (
        <BillingPaymentDialog
          open
          onClose={() => setPaymentTarget(null)}
          billing={paymentTarget}
          onSubmit={markPaid}
          loading={dialogLoading}
          error={dialogError}
        />
      ) : null}
    </div>
  );
}
