'use client';

import Decimal from 'decimal.js';
import { ChevronDown, ChevronUp, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import type { CashFlowDTO, CashFlowItemDTO, CashFlowMonthDTO } from '@/lib/dto';
import { formatCurrency, periodKey, periodLabel } from '@/lib/format';

export interface ProjectCashFlowChartPoint {
  label: string;
  periodYear: number;
  periodMonth: number;
  cashInPlan: number;
  cashInRealized: number;
  cashOutPlan: number;
  cashOutRealized: number;
  cumulativeBalance: number;
  isDeficit: boolean;
}

interface SnapshotMonthShape {
  periodYear?: number;
  periodMonth?: number;
  totalCashIn?: string;
  totalCashOut?: string;
  cumulativeCashBalance?: string;
  isCumulativeDeficit?: boolean;
}

interface SnapshotItemPeriodShape {
  periodYear?: number;
  periodMonth?: number;
  amount?: string;
  isPaid?: boolean;
}

interface SnapshotItemShape {
  periods?: SnapshotItemPeriodShape[];
}

export interface SnapshotChartPayloadShape {
  periodYear?: number;
  periodMonth?: number;
  months?: SnapshotMonthShape[];
  items?: SnapshotItemShape[];
  closedPeriods?: Array<{ periodYear?: number; periodMonth?: number }>;
  hasDeficitAlert?: boolean;
}

interface TooltipEntry {
  dataKey?: string | number;
  name?: string | number;
  value?: number | string;
  color?: string;
}

function CompactTooltip({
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

/** Singkatan Rupiah pada sumbu Y (miliar/juta), sama seperti grafik dashboard. */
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

function monthIndex(periodYear: number, periodMonth: number): number {
  return periodYear * 12 + periodMonth;
}

function readMoney(value: string | undefined | null): Decimal {
  if (value === undefined || value === null || value === '') {
    return new Decimal(0);
  }

  return new Decimal(value);
}

function paidCashOutByPeriod(items: readonly CashFlowItemDTO[]): Map<string, Decimal> {
  const map = new Map<string, Decimal>();

  for (const item of items) {
    for (const period of item.periods) {
      if (!period.isPaid) {
        continue;
      }

      const key = periodKey(period.periodYear, period.periodMonth);
      map.set(key, (map.get(key) ?? new Decimal(0)).plus(period.amount));
    }
  }

  return map;
}

interface ChartPeriod {
  periodYear: number;
  periodMonth: number;
}

function closedIndexFromPeriods(periods: readonly ChartPeriod[]): number {
  return periods.reduce(
    (max, period) => Math.max(max, monthIndex(period.periodYear, period.periodMonth)),
    0,
  );
}

/**
 * Menyusun data grafik dari matriks Cash Flow live yang juga dipakai tabel
 * (sumber data tunggal: `cashFlowService`, `CQ = 0`).
 *
 * - Cash In "Rencana" berasal dari termin kontrak/addendum.
 * - Cash In "Tercatat" mengikuti bulan yang sudah ditutup periode (arsip
 *   historis); model data belum menyimpan status pembayaran per termin masuk.
 * - Cash Out "Realisasi" berasal dari jadwal PO yang ditandai `isPaid`.
 */
export function buildProjectCashFlowChartData(
  cashFlow: Pick<CashFlowDTO, 'months' | 'items' | 'closedPeriods'>,
): ProjectCashFlowChartPoint[] {
  const paidByPeriod = paidCashOutByPeriod(cashFlow.items);
  const lastClosedIndex = closedIndexFromPeriods(cashFlow.closedPeriods);

  return cashFlow.months.map((month: CashFlowMonthDTO) => {
    const index = monthIndex(month.periodYear, month.periodMonth);
    const key = periodKey(month.periodYear, month.periodMonth);
    const realizedCashIn = lastClosedIndex > 0 && index <= lastClosedIndex;

    return {
      label: periodLabel(month.periodYear, month.periodMonth),
      periodYear: month.periodYear,
      periodMonth: month.periodMonth,
      cashInPlan: readMoney(month.totalCashIn).toNumber(),
      cashInRealized: realizedCashIn ? readMoney(month.totalCashIn).toNumber() : 0,
      cashOutPlan: readMoney(month.totalCashOut).toNumber(),
      cashOutRealized: (paidByPeriod.get(key) ?? new Decimal(0)).toNumber(),
      cumulativeBalance: readMoney(month.cumulativeCashBalance).toNumber(),
      isDeficit: month.isCumulativeDeficit,
    };
  });
}

/**
 * Menyusun data grafik dari payload Snapshot yang terkunci. Snapshot baru
 * menyimpan `items` dan `closedPeriods` sehingga realisasi dapat ditampilkan
 * persis seperti saat periode ditutup. Snapshot lama tanpa kedua field tetap
 * dapat digambarkan memakai nilai rencana & saldo kumulatif yang dibekukan.
 */
export function buildSnapshotCashFlowChartData(
  payload: unknown,
): ProjectCashFlowChartPoint[] {
  if (payload === null || typeof payload !== 'object') {
    return [];
  }

  const snapshot = payload as SnapshotChartPayloadShape;
  const months = Array.isArray(snapshot.months) ? snapshot.months : [];
  const paidByPeriod = paidCashOutByPeriod(
    Array.isArray(snapshot.items) ? (snapshot.items as CashFlowItemDTO[]) : [],
  );
  const lastClosedIndex = closedIndexFromPeriods(
    (Array.isArray(snapshot.closedPeriods) ? snapshot.closedPeriods : []).filter(
      (period): period is ChartPeriod =>
        typeof period.periodYear === 'number' && typeof period.periodMonth === 'number',
    ),
  );

  return months
    .filter(
      (month): month is SnapshotMonthShape & { periodYear: number; periodMonth: number } =>
        typeof month.periodYear === 'number' && typeof month.periodMonth === 'number',
    )
    .map((month) => {
      const index = monthIndex(month.periodYear, month.periodMonth);
      const key = periodKey(month.periodYear, month.periodMonth);
      const realizedCashIn = lastClosedIndex > 0 && index <= lastClosedIndex;

      return {
        label: periodLabel(month.periodYear, month.periodMonth),
        periodYear: month.periodYear,
        periodMonth: month.periodMonth,
        cashInPlan: readMoney(month.totalCashIn).toNumber(),
        cashInRealized: realizedCashIn ? readMoney(month.totalCashIn).toNumber() : 0,
        cashOutPlan: readMoney(month.totalCashOut).toNumber(),
        cashOutRealized: (paidByPeriod.get(key) ?? new Decimal(0)).toNumber(),
        cumulativeBalance: readMoney(month.cumulativeCashBalance).toNumber(),
        isDeficit: month.isCumulativeDeficit === true,
      };
    });
}

/** Grafik batang Cash In/Cash Out (rencana & realisasi) + garis saldo kumulatif. */
export function ProjectCashFlowChart({
  data,
  ariaLabel = 'Grafik Cash Flow proyek',
  emptyMessage = 'Belum ada data arus kas proyek untuk digambarkan.',
}: {
  data: ProjectCashFlowChartPoint[];
  ariaLabel?: string;
  emptyMessage?: string;
}) {
  if (data.length === 0) {
    return (
      <div
        className="flex h-72 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-xs text-slate-500"
        role="status"
      >
        {emptyMessage}
      </div>
    );
  }

  const hasDeficit = data.some((point) => point.isDeficit);

  return (
    <div
      className="h-80 w-full"
      role="img"
      aria-label={`${ariaLabel}: ${data.length} bulan, ${hasDeficit ? 'terdapat saldo kas kumulatif negatif' : 'saldo kas kumulatif tidak negatif'}.`}
      data-testid="project-cash-flow-chart"
      data-deficit={hasDeficit ? 'true' : 'false'}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="projectSaldoGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6366f1" stopOpacity={0.3} />
              <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
            </linearGradient>
          </defs>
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
          <Tooltip content={<CompactTooltip />} />
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} iconType="circle" iconSize={8} />
          <ReferenceLine y={0} stroke="#e11d48" strokeDasharray="4 4" />
          <Bar
            dataKey="cashInPlan"
            name="Cash In – Rencana"
            fill="#10b981"
            radius={[3, 3, 0, 0]}
            barSize={9}
          />
          <Bar
            dataKey="cashInRealized"
            name="Cash In – Tercatat"
            fill="#6ee7b7"
            radius={[3, 3, 0, 0]}
            barSize={9}
          />
          <Bar
            dataKey="cashOutPlan"
            name="Cash Out – Rencana"
            fill="#fb7185"
            radius={[3, 3, 0, 0]}
            barSize={9}
          />
          <Bar
            dataKey="cashOutRealized"
            name="Cash Out – Realisasi"
            fill="#be123c"
            radius={[3, 3, 0, 0]}
            barSize={9}
          />
          <Line
            type="monotone"
            dataKey="cumulativeBalance"
            name="Saldo Kas Kumulatif"
            stroke="#4f46e5"
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 4 }}
          />
          <Line
            type="monotone"
            dataKey={(point: ProjectCashFlowChartPoint) =>
              point.isDeficit ? point.cumulativeBalance : null
            }
            name="Titik Defisit"
            stroke="#e11d48"
            strokeWidth={0}
            dot={{ r: 3, fill: '#e11d48' }}
            activeDot={{ r: 5 }}
            connectNulls={false}
            legendType="circle"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Grafik Progres Rencana vs Realisasi (Approved)
// ---------------------------------------------------------------------------

export interface ProjectProgressChartPoint {
  label: string;
  periodYear: number;
  periodMonth: number;
  /** Rata-rata progres rencana tertimbang nilai kontrak (0–100). */
  planProgress: number | null;
  /** Hanya bulan yang sudah di-approve Keuangan (0–100). */
  realizedProgress: number | null;
  hasApproved: boolean;
}

interface ProgressMonthShape {
  periodYear?: number;
  periodMonth?: number;
  cumulativeProgress?: string | null;
  isApproved?: boolean;
}

interface ProgressContractShape {
  contractValue?: string;
  months?: ProgressMonthShape[];
}

interface SnapshotProgressPayloadShape {
  months?: Array<{ periodYear?: number; periodMonth?: number }>;
  contracts?: ProgressContractShape[];
}

function weightedProgress(
  periodYear: number,
  periodMonth: number,
  contracts: readonly ProgressContractShape[],
  onlyApproved: boolean,
): number | null {
  let weightedTotal = new Decimal(0);
  let weightTotal = new Decimal(0);

  for (const contract of contracts) {
    const month = contract.months?.find(
      (candidate) =>
        candidate.periodYear === periodYear && candidate.periodMonth === periodMonth,
    );

    if (
      !month ||
      month.cumulativeProgress === null ||
      month.cumulativeProgress === undefined ||
      (onlyApproved && month.isApproved !== true)
    ) {
      continue;
    }

    const weight = readMoney(contract.contractValue ?? '0');

    if (weight.lte(0)) {
      continue;
    }

    weightedTotal = weightedTotal.plus(weight.mul(month.cumulativeProgress));
    weightTotal = weightTotal.plus(weight);
  }

  if (weightTotal.lte(0)) {
    return null;
  }

  return weightedTotal.div(weightTotal).toNumber();
}

function hasApprovedInPeriod(
  periodYear: number,
  periodMonth: number,
  contracts: readonly ProgressContractShape[],
): boolean {
  return contracts.some((contract) =>
    (contract.months ?? []).some(
      (month) =>
        month.periodYear === periodYear &&
        month.periodMonth === periodMonth &&
        month.isApproved === true,
    ),
  );
}

/**
 * Kurva-S progres proyek: seri rencana memakai seluruh bulan berisi target,
 * seri realisasi hanya memuat bulan yang sudah di-approve Keuangan.
 */
export function buildProjectProgressChartData(
  cashFlow: Pick<CashFlowDTO, 'months' | 'contracts'>,
): ProjectProgressChartPoint[] {
  return cashFlow.months.map((month) => ({
    label: periodLabel(month.periodYear, month.periodMonth),
    periodYear: month.periodYear,
    periodMonth: month.periodMonth,
    planProgress: weightedProgress(
      month.periodYear,
      month.periodMonth,
      cashFlow.contracts,
      false,
    ),
    realizedProgress: weightedProgress(
      month.periodYear,
      month.periodMonth,
      cashFlow.contracts,
      true,
    ),
    hasApproved: hasApprovedInPeriod(month.periodYear, month.periodMonth, cashFlow.contracts),
  }));
}

/** Kurva-S progres dari payload Snapshot yang dibekukan saat tutup periode. */
export function buildSnapshotProgressChartData(payload: unknown): ProjectProgressChartPoint[] {
  if (payload === null || typeof payload !== 'object') {
    return [];
  }

  const snapshot = payload as SnapshotProgressPayloadShape;
  const months = Array.isArray(snapshot.months) ? snapshot.months : [];
  const contracts = Array.isArray(snapshot.contracts) ? snapshot.contracts : [];

  return months
    .filter(
      (month): month is { periodYear: number; periodMonth: number } =>
        typeof month.periodYear === 'number' && typeof month.periodMonth === 'number',
    )
    .map((month) => ({
      label: periodLabel(month.periodYear, month.periodMonth),
      periodYear: month.periodYear,
      periodMonth: month.periodMonth,
      planProgress: weightedProgress(month.periodYear, month.periodMonth, contracts, false),
      realizedProgress: weightedProgress(month.periodYear, month.periodMonth, contracts, true),
      hasApproved: hasApprovedInPeriod(month.periodYear, month.periodMonth, contracts),
    }));
}

function percentTick(value: number): string {
  return `${value}%`;
}

function PercentTooltip({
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
              {entry.value === null || entry.value === undefined
                ? '—'
                : `${Number(entry.value).toFixed(2).replace(/\.00$/u, '')}%`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Grafik garis kurva-S Progres Rencana vs Realisasi (Approved). */
export function ProjectProgressChart({
  data,
  ariaLabel = 'Grafik progres proyek',
  emptyMessage = 'Belum ada data progres rencana untuk digambarkan.',
}: {
  data: ProjectProgressChartPoint[];
  ariaLabel?: string;
  emptyMessage?: string;
}) {
  if (data.length === 0) {
    return (
      <div
        className="flex h-72 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-xs text-slate-500"
        role="status"
      >
        {emptyMessage}
      </div>
    );
  }

  const approvedCount = data.filter((point) => point.hasApproved).length;

  return (
    <div
      className="h-80 w-full"
      role="img"
      aria-label={`${ariaLabel}: ${data.length} bulan, ${approvedCount} bulan realisasi approved.`}
      data-testid="project-progress-chart"
      data-approved-months={approvedCount}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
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
            domain={[0, 100]}
            tickFormatter={percentTick}
            tick={{ fontSize: 10, fill: '#64748b' }}
            tickLine={false}
            axisLine={false}
            width={46}
          />
          <Tooltip content={<PercentTooltip />} />
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} iconType="circle" iconSize={8} />
          <Line
            type="monotone"
            dataKey="planProgress"
            name="Rencana Progres (%)"
            stroke="#6366f1"
            strokeWidth={2.5}
            dot={{ r: 2.5 }}
            activeDot={{ r: 4 }}
            connectNulls={false}
          />
          <Line
            type="monotone"
            dataKey="realizedProgress"
            name="Realisasi Progres (Approved)"
            stroke="#10b981"
            strokeWidth={2.5}
            dot={{ r: 3, fill: '#10b981' }}
            activeDot={{ r: 4.5 }}
            connectNulls={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Kartu kurva-S progres yang dapat dibuka/tutup, dipakai Live & Snapshot. */
export function ProjectProgressChartCard({
  data,
  modeLabel,
  title = 'Grafik Progres Rencana vs Realisasi',
  description = 'Kurva-S progres kumulatif rencana dan realisasi yang sudah di-approve Keuangan.',
  defaultOpen = true,
  ariaLabel = 'Grafik progres proyek',
}: {
  data: ProjectProgressChartPoint[];
  modeLabel: string;
  title?: string;
  description?: string;
  defaultOpen?: boolean;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const approvedCount = data.filter((point) => point.hasApproved).length;

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {title}
            <Badge tone={modeLabel === 'Snapshot' ? 'violet' : 'success'} dot>
              {modeLabel}
            </Badge>
            <Badge tone={approvedCount > 0 ? 'success' : 'neutral'}>
              {approvedCount} bulan approved
            </Badge>
          </span>
        }
        description={description}
        action={
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setOpen((current) => !current)}
            aria-expanded={open}
            aria-controls="project-progress-chart-panel"
            leadingIcon={
              open ? (
                <ChevronUp aria-hidden className="size-4" />
              ) : (
                <ChevronDown aria-hidden className="size-4" />
              )
            }
          >
            {open ? 'Sembunyikan Grafik' : 'Tampilkan Grafik'}
          </Button>
        }
      />
      <CardBody id="project-progress-chart-panel" hidden={!open}>
        {open ? <ProjectProgressChart data={data} ariaLabel={ariaLabel} /> : null}
      </CardBody>
    </Card>
  );
}

/**
 * Kartu grafik proyek yang dapat dibuka/tutup. Dipakai di bagian atas tab
 * Matriks Cash Flow agar staf dapat menyembunyikan grafik saat menginput tabel,
 * serta pada modal Snapshot untuk menampilkan kondisi historis yang terkunci.
 */
export function ProjectCashFlowChartCard({
  data,
  modeLabel,
  hasDeficitAlert,
  title = 'Grafik Cash Flow Proyek',
  description = 'Cash In vs Cash Out (rencana & realisasi) serta saldo kas kumulatif bulanan proyek.',
  defaultOpen = true,
  ariaLabel = 'Grafik Cash Flow proyek',
}: {
  data: ProjectCashFlowChartPoint[];
  modeLabel: string;
  hasDeficitAlert?: boolean;
  title?: string;
  description?: string;
  defaultOpen?: boolean;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const deficit = hasDeficitAlert ?? data.some((point) => point.isDeficit);
  const summary = useMemo(() => (data.length === 0 ? 'Belum ada bulan' : `${data.length} bulan`), [
    data.length,
  ]);

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {title}
            <Badge tone={modeLabel === 'Snapshot' ? 'violet' : 'success'} dot>
              {modeLabel}
            </Badge>
            {deficit ? (
              <Badge tone="danger">
                <TriangleAlert aria-hidden className="size-3.5" />
                Defisit kas
              </Badge>
            ) : null}
          </span>
        }
        description={description}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{summary}</Badge>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setOpen((current) => !current)}
              aria-expanded={open}
              aria-controls="project-cash-flow-chart-panel"
              leadingIcon={
                open ? (
                  <ChevronUp aria-hidden className="size-4" />
                ) : (
                  <ChevronDown aria-hidden className="size-4" />
                )
              }
            >
              {open ? 'Sembunyikan Grafik' : 'Tampilkan Grafik'}
            </Button>
          </div>
        }
      />
      <CardBody id="project-cash-flow-chart-panel" hidden={!open}>
        {open ? (
          <>
            {deficit ? (
              <Alert tone="warning" title="Proyeksi defisit kas" className="mb-3">
                Terdapat bulan dengan saldo kas kumulatif negatif. Periksa jadwal pembayaran PO dan
                percepat penerimaan termin atau DP.
              </Alert>
            ) : null}
            <ProjectCashFlowChart data={data} ariaLabel={ariaLabel} />
          </>
        ) : null}
      </CardBody>
    </Card>
  );
}
