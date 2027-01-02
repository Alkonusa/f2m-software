import Decimal from 'decimal.js';
import { ArrowLeft, Download, FileSpreadsheet, FileText, Filter } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { Alert, EmptyState } from '@/components/ui/alert';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/field';
import { KpiCard } from '@/components/ui/kpi-card';
import {
  LABEL_BY_SOURCE,
  TRANSFER_SOURCES,
  approvedItems,
  approvedTotal,
  formatRupiah,
  subtotalsBySource,
} from '@/core/engine/kbs/alur-kas';
import { requireAuth } from '@/server/auth';
import { isAppError } from '@/server/errors';
import { getSubmission, listRekap } from '@/server/kbs/service';

import { Messages, formatTanggalKbs } from '../ui';

export const instant = false;

const LINK_BUTTON =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

interface Props {
  searchParams: Promise<{ from?: string; to?: string; detail?: string; msg?: string; error?: string }>;
}

export default async function RekapPage({ searchParams }: Props) {
  const user = await requireAuth();
  const { from, to, detail, msg, error } = await searchParams;

  let rows: Awaited<ReturnType<typeof listRekap>> = [];
  let loadError: string | null = null;
  try {
    rows = await listRekap(user, from, to);
  } catch (err) {
    if (isAppError(err)) loadError = err.message;
    else throw err;
  }

  let selected;
  if (detail) {
    try {
      selected = await getSubmission(user, detail);
    } catch (err) {
      if (!isAppError(err)) throw err;
    }
  }

  const total = rows.reduce((acc, row) => acc.plus(approvedTotal(row.items)), new Decimal(0));
  const exportQuery = new URLSearchParams();
  if (from) exportQuery.set('from', from);
  if (to) exportQuery.set('to', to);
  const exportHref = `/finance/kbs/rekap/export${exportQuery.toString() ? `?${exportQuery.toString()}` : ''}`;

  return (
    <AppShell user={user}>
      <div className="space-y-5">
        <div>
          <div className="mb-1 flex items-center gap-2 text-sm text-slate-600">
            <Link
              href="/finance/kbs"
              className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:text-indigo-900"
            >
              <ArrowLeft aria-hidden className="size-4" />
              Kas Proyek Mingguan
            </Link>
          </div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900">
            <FileSpreadsheet aria-hidden className="size-6 text-indigo-600" />
            Rekap Disetujui Direksi
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Hanya pengajuan berstatus Disetujui Direksi yang masuk rekap. Baris yang ditolak Keuangan
            tidak ikut.
          </p>
        </div>

        <Messages msg={msg} error={error} />

        {loadError ? (
          <Alert tone="danger" title="Gagal memuat rekap">
            {loadError}
          </Alert>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label="Jumlah Pengajuan"
                value={rows.length}
                hint="Pengajuan disetujui Direksi"
                icon={<FileSpreadsheet aria-hidden className="size-4" />}
              />
              <KpiCard
                label="Total Rekap Terfilter"
                value={formatRupiah(total)}
                tone="positive"
                hint="Akumulasi total disetujui"
                icon={<Download aria-hidden className="size-4" />}
              />
            </div>

            <Card>
              <CardHeader
                title="Filter Rekap"
                description="Saring berdasarkan rentang tanggal pengajuan."
                action={<Filter aria-hidden className="size-5 text-indigo-600" />}
              />
              <CardBody className="space-y-4">
                <form method="get" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <Field label="Dari Tanggal Pengajuan" htmlFor="from">
                    <Input id="from" name="from" type="date" defaultValue={from ?? ''} />
                  </Field>
                  <Field label="Sampai Tanggal Pengajuan" htmlFor="to">
                    <Input id="to" name="to" type="date" defaultValue={to ?? ''} />
                  </Field>
                  <button
                    type="submit"
                    className={`${LINK_BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800`}
                  >
                    Terapkan Filter
                  </button>
                </form>

                <div className="flex flex-wrap gap-2">
                  <a
                    href={exportHref}
                    className={`${LINK_BUTTON} bg-indigo-600 text-white shadow-sm hover:bg-indigo-700`}
                  >
                    <Download aria-hidden className="size-4" />
                    Export CSV (.csv)
                  </a>
                  <span
                    className={`${LINK_BUTTON} cursor-not-allowed border border-slate-200 bg-slate-50 text-slate-400`}
                    title="Export Excel belum tersedia"
                  >
                    <FileSpreadsheet aria-hidden className="size-4" />
                    Export Excel (belum tersedia)
                  </span>
                  <span
                    className={`${LINK_BUTTON} cursor-not-allowed border border-slate-200 bg-slate-50 text-slate-400`}
                    title="Export PDF belum tersedia"
                  >
                    <FileText aria-hidden className="size-4" />
                    Export PDF (belum tersedia)
                  </span>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Daftar Rekap"
                description="Klik Detail untuk melihat rincian baris yang disetujui."
              />
              <CardBody>
                {rows.length === 0 ? (
                  <EmptyState
                    title="Tidak ada pengajuan disetujui Direksi"
                    description="Ubah filter tanggal atau pastikan pengajuan sudah disetujui Direksi."
                  />
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[980px] border-collapse text-sm">
                      <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Nomor Pengajuan</th>
                          <th className="px-4 py-3">Tanggal</th>
                          <th className="px-4 py-3">Proyek</th>
                          <th className="px-4 py-3 text-right">Total Disetujui</th>
                          <th className="px-4 py-3">Ringkasan per Sumber</th>
                          <th className="px-4 py-3">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => {
                          const subs = subtotalsBySource(row.items);
                          const params = new URLSearchParams();
                          if (from) params.set('from', from);
                          if (to) params.set('to', to);
                          params.set('detail', row.id);
                          return (
                            <tr
                              key={row.id}
                              className="border-t border-slate-100 transition-colors hover:bg-slate-50/70"
                            >
                              <td className="px-4 py-3 font-semibold text-slate-900">
                                {row.number}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                                {formatTanggalKbs(row.date)}
                              </td>
                              <td className="px-4 py-3 text-slate-700">{row.project.name}</td>
                              <td className="num whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900">
                                {formatRupiah(approvedTotal(row.items))}
                              </td>
                              <td className="px-4 py-3 text-xs leading-relaxed text-slate-600">
                                {TRANSFER_SOURCES.map(
                                  (src) => `${src} ${formatRupiah(subs[src])}`,
                                ).join(' · ')}
                              </td>
                              <td className="px-4 py-3">
                                <Link
                                  href={`/finance/kbs/rekap?${params.toString()}`}
                                  className="font-semibold text-indigo-700 hover:text-indigo-900 hover:underline"
                                >
                                  Detail
                                </Link>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardBody>
            </Card>

            {selected ? (
              <Card>
                <CardHeader
                  title={`Rincian ${selected.number} — ${selected.project.name}`}
                  description={`Tanggal pengajuan ${formatTanggalKbs(selected.date)}`}
                />
                <CardBody className="space-y-4">
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[520px] border-collapse text-sm">
                      <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Keterangan</th>
                          <th className="px-4 py-3">Keterangan Transfer</th>
                          <th className="px-4 py-3 text-right">Nominal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {approvedItems(selected.items).map((it) => (
                          <tr key={it.id} className="border-t border-slate-100">
                            <td className="px-4 py-3 font-medium text-slate-900">{it.keterangan}</td>
                            <td className="px-4 py-3 text-slate-700">
                              {it.sumberTransfer ? (LABEL_BY_SOURCE[it.sumberTransfer] ?? '-') : '-'}
                            </td>
                            <td className="num whitespace-nowrap px-4 py-3 text-right text-slate-700">
                              {formatRupiah(it.nominal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="grid gap-2 rounded-lg bg-slate-50 p-4 sm:grid-cols-2">
                    {TRANSFER_SOURCES.map((src) => (
                      <div key={src} className="flex items-center justify-between gap-3 text-sm">
                        <span className="text-slate-600">{src}</span>
                        <span className="num font-medium text-slate-900">
                          {formatRupiah(subtotalsBySource(selected.items)[src])}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-right text-sm font-semibold text-slate-900">
                    Total pengajuan ini: {formatRupiah(approvedTotal(selected.items))}
                  </p>
                </CardBody>
              </Card>
            ) : null}
          </>
        )}
      </div>
    </AppShell>
  );
}
