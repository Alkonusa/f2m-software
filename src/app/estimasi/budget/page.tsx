import type { Metadata } from 'next';
import Link from 'next/link';
import { Calculator, Layers, Package, Wallet } from 'lucide-react';

import { AppShell } from '@/components/layout/app-shell';
import { Alert, EmptyState } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { KpiCard } from '@/components/ui/kpi-card';
import { formatRupiah } from '@/core/engine';
import { ESTIMATION_ROLES, PROJECT_STATUS_LABELS } from '@/lib/roles';
import { requireAuth } from '@/server/auth';
import { listEstimationProjects } from '@/server/services';

export const metadata: Metadata = {
  title: 'Estimasi Budget',
  description: 'Daftar proyek beserta total estimasi budget material dan tarikan.',
};

export const instant = false;

const APPROVAL_LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  DIAJUKAN: 'Diajukan ke Direksi',
  DISETUJUI: 'Disetujui Direksi',
  DITOLAK: 'Ditolak Direksi',
};

const APPROVAL_TONES: Record<string, 'neutral' | 'info' | 'success' | 'danger'> = {
  DRAFT: 'neutral',
  DIAJUKAN: 'info',
  DISETUJUI: 'success',
  DITOLAK: 'danger',
};

export default async function EstimationBudgetListPage() {
  const user = await requireAuth();

  if (!ESTIMATION_ROLES.includes(user.role)) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
          <Alert tone="danger" title="Akses ditolak">
            Halaman Estimasi Budget hanya dapat diakses oleh ADMIN, Direksi, Estimator, dan QS.
          </Alert>
          <Link href="/">
            <Button type="button" variant="outline">
              Kembali ke Portfolio Dashboard
            </Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  const data = await listEstimationProjects(user.id);

  return (
    <AppShell user={user}>
      <div className="space-y-5">
        <header className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
            Modul Estimasi
          </p>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Budget Proyek
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-slate-600">
            Estimasi material dan tarikan per pekerjaan. Modul ini berdiri sendiri dan belum
            terhubung ke PO maupun Cash Flow F2M.
          </p>
        </header>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Total Estimasi"
            value={formatRupiah(data.totals.totalEstimasi)}
            hint="Gabungan seluruh proyek"
            tone="info"
            icon={<Wallet className="size-4" />}
          />
          <KpiCard
            label="Proyek"
            value={data.totals.projectCount}
            hint="Proyek yang terdaftar"
            tone="default"
            icon={<Calculator className="size-4" />}
          />
          <KpiCard
            label="Kode Budget"
            value={data.totals.headerCount}
            hint="Header pekerjaan"
            tone="default"
            icon={<Layers className="size-4" />}
          />
          <KpiCard
            label="Item Material"
            value={data.totals.itemCount}
            hint="Baris rincian material"
            tone="positive"
            icon={<Package className="size-4" />}
          />
        </div>

        {data.projects.length === 0 ? (
          <EmptyState
            title="Belum ada proyek"
            description="Tambahkan proyek terlebih dahulu melalui Master Data → Proyek."
            action={
              <Link href="/master?tab=proyek">
                <Button type="button" variant="outline">
                  Buka Master Proyek
                </Button>
              </Link>
            }
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] border-collapse text-sm">
                <caption className="sr-only">
                  Daftar proyek beserta ringkasan Kode Budget, item material, dan total estimasi
                </caption>
                <thead className="bg-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2.5">Proyek</th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2.5">Lokasi</th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2.5">Status</th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2.5">Approval</th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2.5 text-right">
                      Kode Budget
                    </th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2.5 text-right">
                      Item
                    </th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2.5 text-right">
                      Total Estimasi
                    </th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2.5 text-center">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.projects.map((row) => (
                    <tr key={row.project.id} className="odd:bg-white even:bg-slate-50/60">
                      <td className="border-b border-slate-200 px-3 py-2.5">
                        <p className="font-semibold text-slate-900">{row.project.name}</p>
                        <p className="text-xs text-slate-500">{row.project.code}</p>
                      </td>
                      <td className="border-b border-slate-200 px-3 py-2.5 text-slate-700">
                        {row.project.location ?? '—'}
                      </td>
                      <td className="border-b border-slate-200 px-3 py-2.5 text-slate-700">
                        {PROJECT_STATUS_LABELS[row.project.status] ?? row.project.status}
                      </td>
                      <td className="border-b border-slate-200 px-3 py-2.5 text-slate-700">
                        <Badge tone={APPROVAL_TONES[row.approvalStatus] ?? 'neutral'}>
                          {APPROVAL_LABELS[row.approvalStatus] ?? row.approvalStatus}
                        </Badge>
                      </td>
                      <td className="border-b border-slate-200 px-3 py-2.5 text-right tabular-nums text-slate-700">
                        {row.headerCount}
                      </td>
                      <td className="border-b border-slate-200 px-3 py-2.5 text-right tabular-nums text-slate-700">
                        {row.itemCount}
                      </td>
                      <td className="border-b border-slate-200 px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                        {formatRupiah(row.totalEstimasi)}
                      </td>
                      <td className="border-b border-slate-200 px-3 py-2.5 text-center">
                        <Link href={`/estimasi/budget/${row.project.id}`}>
                          <Button type="button" size="sm" variant="outline">
                            Buka Estimasi
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
