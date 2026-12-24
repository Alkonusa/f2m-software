'use client';

import { ArrowRight, TriangleAlert } from 'lucide-react';
import Link from 'next/link';

import { EmptyState } from '@/components/ui/alert';
import { Badge, ProjectStatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { formatCurrency } from '@/lib/format';
import type { PortfolioProjectSummaryDTO } from '@/server/services';

export function PortfolioProjectList({
  role,
  projects,
  projectCount,
}: {
  role: string;
  projects: PortfolioProjectSummaryDTO[];
  projectCount: number;
}) {
  const isAdmin = role === 'ADMIN';

  return (
    <Card>
      <CardHeader
        title="Daftar Proyek"
        description="Klik Buka Workspace untuk melihat kontrak, pengadaan, cash flow, dan tutup periode."
        action={<Badge tone="neutral">{projectCount} proyek</Badge>}
      />
      {projects.length === 0 ? (
        <CardBody>
          <EmptyState
            title="Belum ada proyek"
            description={
              isAdmin
                ? 'Tambahkan proyek melalui Master Data → Proyek. Proyek baru otomatis muncul di daftar ini.'
                : 'Anda belum ditugaskan pada proyek mana pun. Hubungi administrator.'
          }
            action={
              isAdmin ? (
                <Link href="/master?tab=proyek">
                  <Button variant="outline">Buka Master Proyek</Button>
                </Link>
              ) : undefined
            }
          />
        </CardBody>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1320px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 text-left text-xs uppercase tracking-wide text-slate-700">
                <th className="px-4 py-3 font-bold">Proyek</th>
                <th className="px-3 py-3 text-right font-bold">Nilai Kontrak</th>
                <th className="px-3 py-3 text-right font-bold">Anggaran PB</th>
                <th className="px-3 py-3 text-right font-bold">Komitmen PO</th>
                <th className="px-3 py-3 text-right font-bold">Cash In</th>
                <th className="px-3 py-3 text-right font-bold">Cash Out</th>
                <th className="px-3 py-3 text-right font-bold">Saldo Proyeksi</th>
                <th className="px-3 py-3 font-bold">Kesehatan</th>
                <th className="px-4 py-3 text-right font-bold">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((project) => (
                <tr
                  key={project.projectId}
                  className="border-b border-slate-100 transition last:border-0 odd:bg-white even:bg-slate-50/60 hover:bg-indigo-50/40"
                >
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-sm font-semibold text-slate-900">{project.name}</span>
                      <span className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span className="font-mono font-medium">{project.code}</span>
                        <ProjectStatusBadge status={project.status} />
                        <span>
                          {project.budgetItemCount} item PB • {project.poCount} PO
                        </span>
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-900">
                    {formatCurrency(project.contractValue)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                    {formatCurrency(project.totalPbBudgetValue)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                    {formatCurrency(project.totalPoValue)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-emerald-700">
                    {formatCurrency(project.totalCashIn)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-rose-700">
                    {formatCurrency(project.totalCashOut)}
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-semibold tabular-nums ${
                      Number(project.closingCashBalance) < 0 ? 'text-rose-700' : 'text-slate-900'
                    }`}
                  >
                    <div>{formatCurrency(project.closingCashBalance)}</div>
                    <div className="text-xs font-normal text-slate-500">
                      Realisasi {formatCurrency(project.closingCashBalanceRealized)}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={project.isBalancedCq ? 'success' : 'danger'} dot>
                        {project.isBalancedCq ? 'CQ = 0' : 'CQ ≠ 0'}
                      </Badge>
                      {project.hasDeficitAlert ? (
                        <Badge tone="warning">
                          <TriangleAlert aria-hidden className="size-3.5" />
                          Defisit
                        </Badge>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/projects/${project.projectId}`}>
                      <Button
                        variant="outline"
                        size="sm"
                        leadingIcon={<ArrowRight aria-hidden className="size-4" />}
                      >
                        Buka Workspace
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
  );
}