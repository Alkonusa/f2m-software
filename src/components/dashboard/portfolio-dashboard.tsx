'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Alert, EmptyState } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { KpiCard } from '@/components/ui/kpi-card';
import type { PortfolioSummaryDTO } from '@/server/services';
import { formatCurrency, periodLabel } from '@/lib/format';
import { PROJECT_STATUS_CLASS, PROJECT_STATUS_LABELS, isReadOnlyRole } from '@/lib/roles';
import { NewProjectDialog } from './new-project-dialog';
import { PortfolioCashFlowChart } from './portfolio-cash-flow-chart';

export function PortfolioDashboard({
  role,
  portfolio,
}: {
  role: string;
  portfolio: PortfolioSummaryDTO;
}) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const { totals } = portfolio;
  const isAdmin = role === 'ADMIN';
  const closingNegative = Number(totals.closingCashBalance) < 0;
  const firstMonth = portfolio.months[0];
  const lastMonth = portfolio.months[portfolio.months.length - 1];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Portfolio Executive Dashboard
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Ringkasan gabungan {totals.projectCount} proyek
            {isReadOnlyRole(role) ? ' (akses baca / read-only)' : ''}
            {firstMonth && lastMonth
              ? ` • periode ${periodLabel(firstMonth.periodYear, firstMonth.periodMonth, 'long')} – ${periodLabel(lastMonth.periodYear, lastMonth.periodMonth, 'long')}`
              : ''}
          </p>
        </div>
        {isAdmin ? (
          <Button onClick={() => setDialogOpen(true)} leadingIcon={<span aria-hidden>＋</span>}>
            Tambah Proyek Baru
          </Button>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Total Nilai Kontrak"
          value={formatCurrency(totals.contractValue)}
          hint={`${totals.projectCount} proyek terdaftar`}
        />
        <KpiCard
          label="Total Anggaran PB"
          value={formatCurrency(totals.totalPbBudgetValue)}
          hint="Pagu anggaran material seluruh proyek"
        />
        <KpiCard
          label="Total Komitmen PO"
          value={formatCurrency(totals.totalPoValue)}
          hint="Termasuk PO forecast & Split PO"
          tone="info"
        />
        <KpiCard
          label="Saldo Kas Akhir"
          value={formatCurrency(totals.closingCashBalance)}
          hint={`Cash In ${formatCurrency(totals.totalCashIn)}`}
          tone={closingNegative ? 'negative' : 'positive'}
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
        />
      </div>

      {totals.deficitProjectCount > 0 ? (
        <Alert tone="warning" title="Perhatian likuiditas">
          {totals.deficitProjectCount} proyek memiliki bulan dengan saldo kas kumulatif negatif.
          Buka workspace proyek untuk melihat periode defisit pertama.
        </Alert>
      ) : null}

      <Card>
        <CardHeader
          title="Proyeksi Arus Kas Portofolio"
          description="Gabungan Cash In dan Cash Out bulanan seluruh proyek yang dapat Anda akses."
          action={
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span className="flex items-center gap-1">
                <span aria-hidden className="size-2 rounded-full bg-emerald-500" /> Cash In
              </span>
              <span className="flex items-center gap-1">
                <span aria-hidden className="size-2 rounded-full bg-rose-400" /> Cash Out
              </span>
              <span className="flex items-center gap-1">
                <span aria-hidden className="size-2 rounded-full bg-indigo-600" /> Saldo
              </span>
            </div>
          }
        />
        <CardBody className="pt-4">
          <PortfolioCashFlowChart months={portfolio.months} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Daftar Proyek"
          description="Klik proyek untuk membuka workspace detail (kontrak, pengadaan, cash flow, dan tutup periode)."
          action={<Badge tone="neutral">{totals.projectCount} proyek</Badge>}
        />
        {portfolio.projects.length === 0 ? (
          <CardBody>
            <EmptyState
              title="Belum ada proyek"
              description={
                isAdmin
                  ? 'Mulai dengan membuat proyek baru. Lima divisi standar A–E akan dibuat otomatis.'
                  : 'Anda belum ditugaskan pada proyek mana pun. Hubungi administrator.'
              }
              action={
                isAdmin ? (
                  <Button onClick={() => setDialogOpen(true)}>Tambah Proyek Baru</Button>
                ) : undefined
              }
            />
          </CardBody>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2.5 font-semibold">Proyek</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Nilai Kontrak</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Anggaran PB</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Komitmen PO</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Cash In</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Saldo Kas</th>
                  <th className="px-3 py-2.5 font-semibold">Kesehatan</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {portfolio.projects.map((project) => (
                  <tr
                    key={project.projectId}
                    className="border-b border-slate-100 transition last:border-0 hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-900">{project.name}</span>
                        <span className="flex items-center gap-2 text-[11px] text-slate-500">
                          <span className="font-mono">{project.code}</span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
                              PROJECT_STATUS_CLASS[project.status] ?? PROJECT_STATUS_CLASS.PERENCANAAN
                            }`}
                          >
                            {PROJECT_STATUS_LABELS[project.status] ?? project.status}
                          </span>
                          <span>
                            {project.budgetItemCount} item PB • {project.poCount} PO
                          </span>
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                      {formatCurrency(project.contractValue)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                      {formatCurrency(project.totalPbBudgetValue)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                      {formatCurrency(project.totalPoValue)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-emerald-700">
                      {formatCurrency(project.totalCashIn)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-semibold tabular-nums ${
                        Number(project.closingCashBalance) < 0 ? 'text-rose-600' : 'text-slate-900'
                      }`}
                    >
                      {formatCurrency(project.closingCashBalance)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        <Badge tone={project.isBalancedCq ? 'success' : 'danger'}>
                          {project.isBalancedCq ? 'CQ = 0' : 'CQ ≠ 0'}
                        </Badge>
                        {project.hasDeficitAlert ? <Badge tone="warning">Defisit</Badge> : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/projects/${project.projectId}`}>
                        <Button variant="outline" size="sm">
                          Buka
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {isAdmin ? (
        <NewProjectDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
      ) : null}
    </div>
  );
}
