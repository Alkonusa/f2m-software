import Decimal from 'decimal.js';
import { ArrowLeft, ClipboardCheck, ListChecks } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { Alert, EmptyState } from '@/components/ui/alert';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { KpiCard } from '@/components/ui/kpi-card';
import { approvedTotal, formatRupiah } from '@/core/engine/kbs/alur-kas';
import { requireAuth } from '@/server/auth';
import { isAppError } from '@/server/errors';
import { listSubmissions } from '@/server/kbs/service';

import { Messages, StatusBadge, formatTanggalKbs } from '../ui';

export const instant = false;

interface Props {
  searchParams: Promise<{ msg?: string; error?: string }>;
}

export default async function QsPage({ searchParams }: Props) {
  const user = await requireAuth();
  const { msg, error } = await searchParams;

  let rows: Awaited<ReturnType<typeof listSubmissions>> = [];
  let loadError: string | null = null;
  try {
    rows = await listSubmissions(user, { status: 'DIAJUKAN_QS' });
  } catch (err) {
    if (isAppError(err)) loadError = err.message;
    else throw err;
  }

  const totalDisetujui = rows.reduce(
    (acc, row) => acc.plus(approvedTotal(row.items)),
    new Decimal(0),
  );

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
            <ClipboardCheck aria-hidden className="size-6 text-indigo-600" />
            Pemeriksaan QS
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Antrean pengajuan yang sudah diperiksa Keuangan dan menunggu keputusan QS.
          </p>
        </div>

        <Messages msg={msg} error={error} />

        {loadError ? (
          <Alert tone="danger" title="Gagal memuat antrean QS">
            {loadError}
          </Alert>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label="Antrean QS"
                value={rows.length}
                hint="Pengajuan menunggu keputusan"
                tone="info"
                icon={<ListChecks aria-hidden className="size-4" />}
              />
              <KpiCard
                label="Total Disetujui Keuangan"
                value={formatRupiah(totalDisetujui)}
                hint="Akumulasi dari seluruh antrean"
                tone="positive"
                icon={<ListChecks aria-hidden className="size-4" />}
              />
            </div>

            <Card>
              <CardHeader
                title="Antrean Pengajuan"
                description="Pilih pengajuan untuk melihat rincian dan memberikan keputusan."
              />
              <CardBody>
                {rows.length === 0 ? (
                  <EmptyState
                    title="Tidak ada pengajuan di antrean QS"
                    description="Pengajuan akan muncul di sini setelah Keuangan meneruskannya."
                  />
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[760px] border-collapse text-sm">
                      <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Nomor</th>
                          <th className="px-4 py-3">Tanggal</th>
                          <th className="px-4 py-3">Proyek</th>
                          <th className="px-4 py-3 text-right">Total Disetujui</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => (
                          <tr
                            key={row.id}
                            className="border-t border-slate-100 transition-colors hover:bg-slate-50/70"
                          >
                            <td className="px-4 py-3 font-semibold text-slate-900">
                              <Link
                                href={`/finance/kbs/qs/${row.id}`}
                                className="text-indigo-700 hover:text-indigo-900 hover:underline"
                              >
                                {row.number ?? '(Draft)'}
                              </Link>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                              {formatTanggalKbs(row.date)}
                            </td>
                            <td className="px-4 py-3 text-slate-700">{row.project.name}</td>
                            <td className="num whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900">
                              {formatRupiah(approvedTotal(row.items))}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={row.status} />
                            </td>
                            <td className="px-4 py-3">
                              <Link
                                href={`/finance/kbs/qs/${row.id}`}
                                className="font-semibold text-indigo-700 hover:text-indigo-900 hover:underline"
                              >
                                Periksa
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardBody>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
