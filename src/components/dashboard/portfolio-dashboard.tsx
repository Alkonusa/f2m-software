'use client';

import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  ClipboardList,
  TrendingUp,
  TriangleAlert,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { HelperBanner } from '@/components/ui/helper-banner';
import { KpiCard } from '@/components/ui/kpi-card';
import type { PortfolioSummaryDTO } from '@/server/services';
import { formatCurrency, periodLabel } from '@/lib/format';
import { isReadOnlyRole } from '@/lib/roles';
import { PortfolioCashFlowChart } from './portfolio-cash-flow-chart';
import { PortfolioCashFlowMatrix } from './portfolio-cash-flow-matrix';

export function PortfolioDashboard({
  role,
  portfolio,
}: {
  role: string;
  portfolio: PortfolioSummaryDTO;
}) {
  const { totals } = portfolio;
  const firstMonth = portfolio.months[0];
  const lastMonth = portfolio.months[portfolio.months.length - 1];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Portfolio Executive Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Ringkasan gabungan {totals.projectCount} proyek
            {isReadOnlyRole(role) ? ' (akses baca / read-only)' : ''}
            {firstMonth && lastMonth
              ? ` • periode ${periodLabel(firstMonth.periodYear, firstMonth.periodMonth, 'long')} – ${periodLabel(lastMonth.periodYear, lastMonth.periodMonth, 'long')}`
              : ''}
          </p>
        </div>
        <Link href="/daftar_proyek">
          <Button variant="outline" leadingIcon={<ArrowRight aria-hidden className="size-4" />}>
            Buka Daftar Proyek
          </Button>
        </Link>
      </div>

      <HelperBanner
        tone="neutral"
        title="Mulai dari sini"
        description="Angka pada kartu di bawah adalah gabungan seluruh proyek yang dapat Anda akses. Buka workspace proyek untuk melihat rincian kontrak, pengadaan, dan cash flow."
        steps={[
          'Periksa status rekonsiliasi.',
          'Lihat daftar proyek di menu Daftar Proyek.',
          'Tekan Buka Workspace untuk melihat rincian bulanan.',
        ]}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Nilai Kontrak"
          value={formatCurrency(totals.contractValue)}
          hint={`${totals.projectCount} proyek terdaftar`}
          icon={<Building2 className="size-4" />}
        />
        <KpiCard
          label="Total Anggaran PB"
          value={formatCurrency(totals.totalPbBudgetValue)}
          hint="Pagu anggaran material seluruh proyek"
          tone="info"
          icon={<ClipboardList className="size-4" />}
        />
        <KpiCard
          label="Total Komitmen PO"
          value={formatCurrency(totals.totalPoValue)}
          hint="Termasuk PO forecast & multi-PO"
          tone="info"
          icon={<BadgeCheck className="size-4" />}
        />
        <KpiCard
          label="Status Rekonsiliasi"
          value={totals.unbalancedProjectCount === 0 ? 'CQ = 0' : `${totals.unbalancedProjectCount} proyek`}
          hint={
            totals.deficitProjectCount === 0
              ? 'Seluruh item PO seimbang'
              : `${totals.deficitProjectCount} proyek berpotensi defisit`
          }
          tone={totals.unbalancedProjectCount === 0 ? 'positive' : 'warning'}
          icon={<TrendingUp className="size-4" />}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          label="Cash In"
          value={formatCurrency(totals.totalCashIn)}
          hint={`Realisasi ${formatCurrency(totals.totalCashInRealized)}`}
          tone="positive"
          icon={<ArrowDownLeft className="size-4" />}
        />
        <KpiCard
          label="Cash Out"
          value={formatCurrency(totals.totalCashOut)}
          hint={`Rencana ${formatCurrency(totals.totalCashOutPlanned)} • Realisasi ${formatCurrency(totals.totalCashOutRealized)}`}
          tone="warning"
          icon={<ArrowUpRight className="size-4" />}
        />
        <KpiCard
          label="Saldo Kas Akhir"
          value={formatCurrency(totals.closingCashBalance)}
          hint={`Proyeksi • Realisasi ${formatCurrency(totals.closingCashBalanceRealized)}`}
          tone={Number(totals.closingCashBalance) < 0 ? 'negative' : 'info'}
          icon={<Wallet className="size-4" />}
        />
      </div>

      {Number(totals.undatedCashOut) > 0 ? (
        <p className="text-xs text-amber-700">
          Catatan: {formatCurrency(totals.undatedCashOut)} kewajiban termin PO belum memiliki tanggal
          efektif sehingga belum masuk kurva saldo.
        </p>
      ) : null}

      {totals.deficitProjectCount > 0 ? (
        <Alert tone="warning" title="Perhatian likuiditas">
          <span className="inline-flex items-start gap-1.5">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {totals.deficitProjectCount} proyek memiliki bulan dengan saldo kas kumulatif negatif.
            Buka workspace proyek untuk melihat periode defisit pertama.
          </span>
        </Alert>
      ) : null}

      <Card>
        <CardHeader
          title="Proyeksi Arus Kas Portofolio"
          description="Empat seri Cash In/Cash Out (rencana & realisasi) beserta saldo kumulatifnya, gabungan seluruh proyek yang dapat Anda akses."
          action={
            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-700">
              <span className="flex items-center gap-1.5">
                <span aria-hidden className="size-2.5 rounded-full bg-emerald-500" /> Cash In
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden className="size-2.5 rounded-full bg-rose-400" /> Cash Out
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden className="size-2.5 rounded-full bg-indigo-600" /> Saldo Proyeksi
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden className="size-2.5 rounded-full bg-slate-500" /> Saldo Realisasi
              </span>
            </div>
          }
        />
        <CardBody className="pt-4">
          <PortfolioCashFlowChart months={portfolio.months} />
        </CardBody>
      </Card>

      <PortfolioCashFlowMatrix months={portfolio.months} totals={totals} />
    </div>
  );
}