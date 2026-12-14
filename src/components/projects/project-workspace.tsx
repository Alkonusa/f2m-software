'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import type { AuthUser } from '@/server/auth';
import type {
  ActivityLogDTO,
  AssignableUserDTO,
  CashFlowDTO,
  PeriodSnapshotSummaryDTO,
  ProcurementMatrixDTO,
  ProjectDetailDTO,
} from '@/lib/dto';
import { formatCurrency } from '@/lib/format';
import {
  PROJECT_STATUS_CLASS,
  PROJECT_STATUS_LABELS,
  roleLabel,
  type Role,
} from '@/lib/roles';
import { CashFlowTab } from './cash-flow-tab';
import { ClosingTab } from './closing-tab';
import { MasterTab } from './master-tab';
import { ProcurementTab } from './procurement-tab';

export type NoticeTone = 'success' | 'danger' | 'info';

export interface NotifyFn {
  (tone: NoticeTone, message: string): void;
}

type TabKey = 'master' | 'procurement' | 'cashflow' | 'closing';

const TABS: Array<{ key: TabKey; label: string; caption: string }> = [
  { key: 'master', label: 'Master Kontrak & Lead-Time', caption: 'Kontrak, lead-time, anggota' },
  { key: 'procurement', label: 'Schedule MOS & Pengadaan', caption: 'Divisi A–E, Split PO, milestone' },
  { key: 'cashflow', label: 'Matriks Cash Flow & Progres', caption: 'Cash in, cash out, likuiditas' },
  { key: 'closing', label: 'Tutup Periode & Audit', caption: 'Snapshot periode, riwayat' },
];

export function ProjectWorkspace({
  user,
  project,
  procurement,
  cashFlow,
  snapshots,
  activity,
  users,
  effectiveRole,
  initialTab = 'master',
}: {
  user: AuthUser;
  project: ProjectDetailDTO;
  procurement: ProcurementMatrixDTO;
  cashFlow: CashFlowDTO;
  snapshots: PeriodSnapshotSummaryDTO[];
  activity: ActivityLogDTO[];
  users: AssignableUserDTO[] | null;
  effectiveRole: Role;
  initialTab?: TabKey;
}) {
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [notice, setNotice] = useState<{ tone: NoticeTone; message: string } | null>(null);

  const notify: NotifyFn = (tone, message) => setNotice({ tone, message });

  useEffect(() => {
    if (!notice) {
      return;
    }

    const timer = setTimeout(() => setNotice(null), 6000);

    return () => clearTimeout(timer);
  }, [notice]);

  const closing = Number(cashFlow.totals.closingCashBalance);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href="/"
            className="text-[11px] font-medium text-indigo-600 transition hover:text-indigo-700"
          >
            ← Portfolio Eksekutif
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">{project.name}</h1>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
                PROJECT_STATUS_CLASS[project.status] ?? PROJECT_STATUS_CLASS.PERENCANAAN
              }`}
            >
              {PROJECT_STATUS_LABELS[project.status] ?? project.status}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            <span className="font-mono">{project.code}</span>
            {project.location ? ` • ${project.location}` : ''}
            {project.ownerName ? ` • ${project.ownerName}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/projects/${project.id}/export`}
            download
            title="Unduh laporan Excel (.xlsx): Ringkasan & Kontrak, Schedule MOS & Pengadaan, Matriks Cash Flow"
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
          >
            Export Excel (.xlsx)
          </a>
          <Badge tone="neutral" title="Peran efektif Anda pada proyek ini">
            Peran: {roleLabel(effectiveRole)}
          </Badge>
          <Badge tone={cashFlow.reconciliation.isBalanced ? 'success' : 'danger'}>
            {cashFlow.reconciliation.isBalanced
              ? 'CQ = 0'
              : `CQ ≠ 0 (${cashFlow.reconciliation.unbalancedCount})`}
          </Badge>
          {cashFlow.hasDeficitAlert ? <Badge tone="warning">Defisit</Badge> : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Nilai Kontrak
          </p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-slate-900">
            {formatCurrency(project.contractValue)}
          </p>
          <p className="text-[11px] text-slate-500">
            {project.contractCount} kontrak • {project.divisionCount} divisi
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Anggaran PB / PO
          </p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-slate-900">
            {formatCurrency(cashFlow.procurement.totalPbBudgetValue)}
          </p>
          <p className="text-[11px] text-slate-500">
            PO {formatCurrency(cashFlow.procurement.totalPoValue)} • {cashFlow.procurement.poCount}{' '}
            item
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Total Cash In
          </p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-emerald-700">
            {formatCurrency(cashFlow.totals.totalCashIn)}
          </p>
          <p className="text-[11px] text-slate-500">
            Progres {cashFlow.progress.isComplete ? '100%' : 'belum selesai'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Saldo Kas Akhir
          </p>
          <p
            className={`mt-1 text-sm font-semibold tabular-nums ${
              closing < 0 ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {formatCurrency(cashFlow.totals.closingCashBalance)}
          </p>
          <p className="text-[11px] text-slate-500">
            Cash Out {formatCurrency(cashFlow.totals.totalCashOut)}
          </p>
        </div>
      </div>

      {notice ? (
        <Alert
          tone={notice.tone === 'success' ? 'success' : notice.tone === 'danger' ? 'danger' : 'info'}
        >
          {notice.message}
        </Alert>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 px-2 pt-2">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`shrink-0 rounded-t-lg px-3.5 py-2 text-left transition ${
                tab === item.key
                  ? 'border-b-2 border-indigo-600 bg-indigo-50/60 text-indigo-700'
                  : 'border-b-2 border-transparent text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span className="block text-xs font-semibold">{item.label}</span>
              <span className="block text-[10px] text-slate-500">{item.caption}</span>
            </button>
          ))}
        </div>

        <div className="p-4">
          {tab === 'master' ? (
            <MasterTab
              project={project}
              users={users}
              globalRole={user.role}
              effectiveRole={effectiveRole}
              notify={notify}
            />
          ) : null}

          {tab === 'procurement' ? (
            <ProcurementTab
              project={project}
              procurement={procurement}
              effectiveRole={effectiveRole}
              notify={notify}
            />
          ) : null}

          {tab === 'cashflow' ? (
            <CashFlowTab
              project={project}
              cashFlow={cashFlow}
              effectiveRole={effectiveRole}
              notify={notify}
            />
          ) : null}

          {tab === 'closing' ? (
            <ClosingTab
              project={project}
              snapshots={snapshots}
              activity={activity}
              effectiveRole={effectiveRole}
              notify={notify}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
