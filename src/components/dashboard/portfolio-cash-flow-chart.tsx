'use client';

import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type { PortfolioMonthDTO } from '@/server/services';
import { formatCurrency, periodLabel } from '@/lib/format';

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

export function PortfolioCashFlowChart({ months }: { months: PortfolioMonthDTO[] }) {
  const data = months.map((month) => ({
    label: periodLabel(month.periodYear, month.periodMonth),
    cashInRencana: Number(month.totalCashIn),
    cashInRealisasi: Number(month.cashInRealized),
    cashOutRencana: Number(month.cashOutPlanned),
    cashOutRealisasi: Number(month.cashOutRealized),
    saldoProyeksi: Number(month.cumulativeCashBalance),
    saldoRealisasi: Number(month.cumulativeCashBalanceRealized),
  }));

  if (data.length === 0) {
    return (
      <div className="flex h-72 items-center justify-center text-xs text-slate-400">
        Belum ada data arus kas untuk digambarkan.
      </div>
    );
  }

  return (
    <div className="h-72 w-full">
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
            tickFormatter={axisTick}
            tick={{ fontSize: 10, fill: '#64748b' }}
            tickLine={false}
            axisLine={false}
            width={56}
          />
          <Tooltip content={<CompactTooltip />} />
          <Legend
            wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
            iconType="circle"
            iconSize={8}
          />
          <Bar
            dataKey="cashInRencana"
            name="Cash In Rencana"
            fill="#10b981"
            radius={[3, 3, 0, 0]}
            barSize={10}
          />
          <Bar
            dataKey="cashInRealisasi"
            name="Cash In Realisasi"
            fill="#6ee7b7"
            radius={[3, 3, 0, 0]}
            barSize={10}
          />
          <Bar
            dataKey="cashOutRencana"
            name="Cash Out Rencana"
            fill="#fb7185"
            radius={[3, 3, 0, 0]}
            barSize={10}
          />
          <Bar
            dataKey="cashOutRealisasi"
            name="Cash Out Realisasi"
            fill="#be123c"
            radius={[3, 3, 0, 0]}
            barSize={10}
          />
          <Line
            type="monotone"
            dataKey="saldoProyeksi"
            name="Saldo Proyeksi"
            stroke="#4f46e5"
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 4 }}
          />
          <Line
            type="monotone"
            dataKey="saldoRealisasi"
            name="Saldo Realisasi"
            stroke="#64748b"
            strokeWidth={2}
            strokeDasharray="5 3"
            dot={false}
            activeDot={{ r: 4 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
