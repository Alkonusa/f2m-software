'use client';

import { useMemo, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { BarChart3, Filter, Search } from 'lucide-react';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { KpiCard } from '@/components/ui/kpi-card';
import type { ReportBudgetFpbPageDTO, ReportBudgetFpbRowDTO } from '@/server/services/reportService';

type Props = {
  initialData: ReportBudgetFpbPageDTO;
};

const STATUS_LABEL: Record<string, string> = {
  SEMUA: 'Semua Status',
  AMAN: 'Aman',
  MENDEKATI: 'Mendekati Batas',
  OVER: 'Over Budget',
};

const STATUS_TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = {
  AMAN: 'success',
  MENDEKATI: 'warning',
  OVER: 'danger',
};

const KIND_LABEL: Record<string, string> = {
  KONTRAK: 'Kontrak',
  ADDENDUM: 'Addendum',
  OVERBUDGET: 'Overbudget',
};

const PROJECT_STATUS_LABEL: Record<string, string> = {
  PERENCANAAN: 'Perencanaan',
  AKTIF: 'Aktif',
  DITUNDA: 'Ditunda',
  SELESAI: 'Selesai',
  ARSIP: 'Arsip',
};

function fmtQty(value: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 4 }).format(n);
}

function fmtMoney(value: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);
}

function fmtPct(value: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(n)}%`;
}

function statusBadge(row: ReportBudgetFpbRowDTO) {
  return <Badge tone={STATUS_TONE[row.status] ?? 'neutral'}>{STATUS_LABEL[row.status] ?? row.status}</Badge>;
}

export function BudgetFpbReportView({ initialData }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  const [projectId, setProjectId] = useState(initialData.query.projectId ?? '');
  const [projectStatus, setProjectStatus] = useState(initialData.query.projectStatus ?? '');
  const [budgetKind, setBudgetKind] = useState(initialData.query.budgetKind ?? '');
  const [status, setStatus] = useState(initialData.query.status ?? 'SEMUA');
  const [q, setQ] = useState(initialData.query.q ?? '');

  const data = initialData;

  const rows = data.rows;
  const kpis = data.kpis;

  const summaryNote = useMemo(() => {
    const over = rows.filter((r) => r.status === 'OVER').length;
    if (over === 0) return 'Tidak ada item budget yang over terhadap qty FPB aktif.';
    return `${over} item budget memiliki qty FPB aktif melebihi qty budget.`;
  }, [rows]);

  function applyFilters() {
    const params = new URLSearchParams();
    if (projectId) params.set('projectId', projectId);
    if (projectStatus) params.set('projectStatus', projectStatus);
    if (budgetKind) params.set('budgetKind', budgetKind);
    if (status && status !== 'SEMUA') params.set('status', status);
    if (q.trim()) params.set('q', q.trim());
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${pathname}?${qs}` : pathname);
    });
  }

  function resetFilters() {
    setProjectId('');
    setProjectStatus('');
    setBudgetKind('');
    setStatus('SEMUA');
    setQ('');
    startTransition(() => router.push(pathname));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700 ring-1 ring-sky-200">
            <BarChart3 className="h-3.5 w-3.5" />
            Laporan / R1
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Budget vs FPB (Qty)</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Rekap perbandingan qty budget estimasi terhadap permintaan FPB per item material. Qty FPB
            <strong> aktif</strong> = DIAJUKAN + PERLU KLARIFIKASI + DISETUJUI (DRAFT/ditolak/batal tidak dihitung).
          </p>
        </div>
        <div className="text-xs text-slate-500">Dibuat: {new Date(data.generatedAt).toLocaleString('id-ID')}</div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <KpiCard label="Item Budget" value={String(kpis.totalItem)} hint="Baris material estimasi" />
        <KpiCard label="Aman" value={String(kpis.aman)} hint="Sisa qty masih cukup" tone="positive" />
        <KpiCard label="Mendekati" value={String(kpis.mendekati)} hint="Serap >= 90%" tone="warning" />
        <KpiCard label="Over Budget" value={String(kpis.over)} hint="Qty FPB aktif melebihi budget" tone="negative" />
        <KpiCard label="Nilai Budget" value={fmtMoney(kpis.totalNilaiBudget)} hint="Qty budget x harga satuan" />
        <KpiCard label="Nilai FPB Aktif" value={fmtMoney(kpis.totalNilaiFpbAktif)} hint="Qty FPB aktif x harga satuan" />
      </div>

      <Alert tone={kpis.over > 0 ? 'warning' : 'success'} title="Ringkasan">
        {summaryNote} Basis perbandingan: qty per baris budget estimasi (pool KONTRAK/ADDENDUM/OVERBUDGET).
      </Alert>

      <Card>
        <CardHeader
          title="Filter"
          description="Pilih proyek/pool/status untuk mempersempit rekap."
        />
        <CardBody>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
            <Field label="Proyek">
              <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">Semua Proyek</option>
                {data.filters.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} - {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status Proyek">
              <Select value={projectStatus} onChange={(e) => setProjectStatus(e.target.value)}>
                <option value="">Semua</option>
                {['PERENCANAAN', 'AKTIF', 'DITUNDA', 'SELESAI', 'ARSIP'].map((s) => (
                  <option key={s} value={s}>{PROJECT_STATUS_LABEL[s] ?? s}</option>
                ))}
              </Select>
            </Field>
            <Field label="Pool Budget">
              <Select value={budgetKind} onChange={(e) => setBudgetKind(e.target.value)}>
                <option value="">Semua Pool</option>
                {data.filters.budgetKinds.map((k) => (
                  <option key={k} value={k}>{KIND_LABEL[k] ?? k}</option>
                ))}
              </Select>
            </Field>
            <Field label="Status Serap">
              <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                {data.filters.statuses.map((s) => (
                  <option key={s} value={s}>{STATUS_LABEL[s] ?? s}</option>
                ))}
              </Select>
            </Field>
            <Field label="Cari">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Proyek/material/kode budget..." />
              </div>
            </Field>
            <div className="flex items-end gap-2">
              <Button type="button" onClick={applyFilters} disabled={isPending}>
                <Filter className="mr-2 h-4 w-4" />{isPending ? 'Memuat...' : 'Terapkan'}
              </Button>
              <Button type="button" variant="outline" onClick={resetFilters} disabled={isPending}>
                Reset
              </Button>
            </div>
          </div>
        </CardBody>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Rincian Per Item Budget</h2>
            <p className="text-xs text-slate-500">Menampilkan {rows.length} baris. Urut: proyek, kode budget, nomor item.</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[1400px] w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-3">Proyek</th>
                <th className="px-3 py-3">Kode Budget / Pekerjaan</th>
                <th className="px-3 py-3">Pool</th>
                <th className="px-3 py-3">No</th>
                <th className="px-3 py-3">Material</th>
                <th className="px-3 py-3">UOM</th>
                <th className="px-3 py-3 text-right">Qty Budget</th>
                <th className="px-3 py-3 text-right">Qty FPB Aktif</th>
                <th className="px-3 py-3 text-right">Disetujui</th>
                <th className="px-3 py-3 text-right">Menunggu</th>
                <th className="px-3 py-3 text-right">Sisa Qty</th>
                <th className="px-3 py-3 text-right">Over Qty</th>
                <th className="px-3 py-3 text-right">% Serap</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Nilai Budget</th>
                <th className="px-3 py-3 text-right">Nilai FPB Aktif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={16} className="px-4 py-10 text-center text-sm text-slate-500">
                    Tidak ada data untuk filter ini.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className={row.status === 'OVER' ? 'bg-rose-50/40' : row.status === 'MENDEKATI' ? 'bg-amber-50/30' : ''}>
                    <td className="px-3 py-2 align-top">
                      <div className="font-medium text-slate-900">{row.projectCode}</div>
                      <div className="max-w-[220px] truncate text-xs text-slate-500" title={row.projectName}>{row.projectName}</div>
                    </td>
                    <td className="px-3 py-2 align-top">
                      <div className="font-medium text-slate-900">{row.kodeBudget}</div>
                      <div className="max-w-[240px] truncate text-xs text-slate-500" title={row.namaPekerjaan}>{row.namaPekerjaan}</div>
                    </td>
                    <td className="px-3 py-2 align-top">
                      <Badge tone={row.budgetKind === 'OVERBUDGET' ? 'danger' : row.budgetKind === 'ADDENDUM' ? 'warning' : 'neutral'}>
                        {KIND_LABEL[row.budgetKind] ?? row.budgetKind}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 align-top text-slate-600">{row.no}</td>
                    <td className="px-3 py-2 align-top">
                      <div className="font-medium text-slate-900">{row.materialName}</div>
                      {row.specification ? <div className="max-w-[220px] truncate text-xs text-slate-500" title={row.specification}>{row.specification}</div> : null}
                    </td>
                    <td className="px-3 py-2 align-top text-slate-600">{row.uom}</td>
                    <td className="px-3 py-2 align-top text-right font-medium text-slate-900">{fmtQty(row.budgetQty)}</td>
                    <td className="px-3 py-2 align-top text-right font-medium text-slate-900">{fmtQty(row.qtyFpbAktif)}</td>
                    <td className="px-3 py-2 align-top text-right text-slate-700">{fmtQty(row.qtyFpbDisetujui)}</td>
                    <td className="px-3 py-2 align-top text-right text-slate-700">{fmtQty(row.qtyFpbMenunggu)}</td>
                    <td className={`px-3 py-2 align-top text-right font-medium ${Number(row.sisaQty) < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{fmtQty(row.sisaQty)}</td>
                    <td className={`px-3 py-2 align-top text-right ${Number(row.overQty) > 0 ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>{fmtQty(row.overQty)}</td>
                    <td className="px-3 py-2 align-top text-right text-slate-700">{fmtPct(row.serapPct)}</td>
                    <td className="px-3 py-2 align-top">{statusBadge(row)}</td>
                    <td className="px-3 py-2 align-top text-right text-slate-700">{fmtMoney(row.nilaiBudget)}</td>
                    <td className="px-3 py-2 align-top text-right text-slate-700">{fmtMoney(row.nilaiFpbAktif)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <span className="font-medium">Catatan:</span> R1 membandingkan qty per baris budget estimasi vs FPB yang menaut ke baris budget tersebut.
          Item FPB tanpa tautan baris budget (data lama/input bebas) tidak muncul di rekap ini dan perlu laporan terpisah.
        </div>
      </Card>
    </div>
  );
}
