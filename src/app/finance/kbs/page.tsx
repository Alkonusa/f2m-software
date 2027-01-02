import Decimal from 'decimal.js';
import { ArrowRight, ClipboardList, FilePlus2, ListChecks, Wallet } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { Alert, EmptyState } from '@/components/ui/alert';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Select } from '@/components/ui/field';
import { KpiCard } from '@/components/ui/kpi-card';
import { STATUS_LABELS, approvedTotal, formatRupiah, totalOf } from '@/core/engine/kbs/alur-kas';
import { requireAuth } from '@/server/auth';
import { isAppError } from '@/server/errors';
import { kbsRoleForProject, resolveKbsAccess } from '@/server/kbs/access';
import { listAccessibleProjects, listSubmissions } from '@/server/kbs/service';

import { approveDireksiAction } from './actions';
import { SubmitButton } from './SubmitButton';
import { Messages, StatusBadge, formatTanggalKbs } from './ui';

export const instant = false;

const LINK_BUTTON =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

interface Props {
  searchParams: Promise<{ status?: string; projectId?: string; msg?: string; error?: string }>;
}

export default async function KbsPage({ searchParams }: Props) {
  const user = await requireAuth();
  const { status, projectId, msg, error } = await searchParams;

  let rows: Awaited<ReturnType<typeof listSubmissions>> = [];
  let loadError: string | null = null;
  try {
    rows = await listSubmissions(user, { status, projectId });
  } catch (err) {
    if (isAppError(err)) {
      loadError = err.message;
    } else {
      throw err;
    }
  }

  const projects = await listAccessibleProjects(user);
  const access = await resolveKbsAccess(user);
  const hasRole = (role: 'ADMIN_PROYEK' | 'QS' | 'DIREKSI') =>
    access.superadmin || [...access.projects.values()].includes(role);
  const statusOptions = Object.keys(STATUS_LABELS);

  const totalDiajukan = rows.reduce((acc, row) => acc.plus(totalOf(row.items)), new Decimal(0));
  const totalDisetujui = rows.reduce(
    (acc, row) => acc.plus(approvedTotal(row.items)),
    new Decimal(0),
  );
  const menungguKeuangan = rows.filter((row) => row.status === 'MENUNGGU_KEUANGAN').length;
  const siapDireksi = rows.filter((row) => row.status === 'DISETUJUI_QS').length;

  return (
    <AppShell user={user}>
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900">
              <Wallet aria-hidden className="size-6 text-indigo-600" />
              Kas Proyek Mingguan
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Daftar pengajuan kas mingguan per proyek dengan alur Draft → Keuangan → QS → Direksi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/finance/kbs/batch"
              className={`${LINK_BUTTON} bg-emerald-600 text-white shadow-sm hover:bg-emerald-700`}
            >
              Batch KBS &amp; Cashflow
            </Link>
            {hasRole('ADMIN_PROYEK') ? (
              <Link
                href="/finance/kbs/baru"
                className={`${LINK_BUTTON} bg-indigo-600 text-white shadow-sm hover:bg-indigo-700`}
              >
                <FilePlus2 aria-hidden className="size-4" />
                Pengajuan Baru
              </Link>
            ) : null}
            {hasRole('QS') ? (
              <Link
                href="/finance/kbs/qs"
                className={`${LINK_BUTTON} border border-slate-300 bg-white text-slate-800 shadow-sm hover:bg-slate-50`}
              >
                <ListChecks aria-hidden className="size-4" />
                Antrean QS
              </Link>
            ) : null}
            {hasRole('DIREKSI') ? (
              <Link
                href="/finance/kbs/rekap"
                className={`${LINK_BUTTON} border border-slate-300 bg-white text-slate-800 shadow-sm hover:bg-slate-50`}
              >
                <ClipboardList aria-hidden className="size-4" />
                Rekap
              </Link>
            ) : null}
          </div>
        </div>

        <Messages msg={msg} error={error} />

        {loadError ? (
          <Alert tone="danger" title="Gagal memuat data">
            {loadError}
          </Alert>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label="Jumlah Pengajuan"
                value={rows.length}
                hint={`${rows.length} pengajuan sesuai filter`}
                icon={<ClipboardList aria-hidden className="size-4" />}
              />
              <KpiCard
                label="Total Diajukan"
                value={formatRupiah(totalDiajukan)}
                tone="info"
                icon={<Wallet aria-hidden className="size-4" />}
              />
              <KpiCard
                label="Total Disetujui"
                value={formatRupiah(totalDisetujui)}
                tone="positive"
                hint={`${menungguKeuangan} menunggu Keuangan`}
                icon={<ListChecks aria-hidden className="size-4" />}
              />
              <KpiCard
                label="Siap ke Direksi"
                value={siapDireksi}
                tone="warning"
                hint="Pengajuan berstatus Disetujui QS"
                icon={<ArrowRight aria-hidden className="size-4" />}
              />
            </div>

            <Card>
              <CardHeader
                title="Daftar Pengajuan"
                description="Urut dari pengajuan terbaru sampai terlama."
              />
              <CardBody className="space-y-4">
                <form method="get" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <Field label="Status" htmlFor="status">
                    <Select id="status" name="status" defaultValue={status ?? ''}>
                      <option value="">Semua status</option>
                      {statusOptions.map((value) => (
                        <option key={value} value={value}>
                          {STATUS_LABELS[value]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Proyek" htmlFor="projectId">
                    <Select id="projectId" name="projectId" defaultValue={projectId ?? ''}>
                      <option value="">Semua proyek</option>
                      {projects.map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <button
                    type="submit"
                    className={`${LINK_BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800`}
                  >
                    Terapkan Filter
                  </button>
                </form>

                {rows.length === 0 ? (
                  <EmptyState
                    title="Tidak ada pengajuan pada filter ini"
                    description="Coba ubah filter status atau proyek, atau buat pengajuan baru."
                  />
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[900px] border-collapse text-sm">
                      <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Nomor</th>
                          <th className="px-4 py-3">Tanggal</th>
                          <th className="px-4 py-3">Proyek</th>
                          <th className="px-4 py-3 text-right">Total</th>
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
                                href={`/finance/kbs/daftar/${row.id}`}
                                className="text-indigo-700 hover:text-indigo-900 hover:underline"
                              >
                                {row.number ?? '(Draft)'}
                              </Link>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                              {formatTanggalKbs(row.date)}
                            </td>
                            <td className="px-4 py-3 text-slate-700">{row.project.name}</td>
                            <td className="num whitespace-nowrap px-4 py-3 text-right text-slate-700">
                              {formatRupiah(totalOf(row.items))}
                            </td>
                            <td className="num whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900">
                              {formatRupiah(approvedTotal(row.items))}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={row.status} />
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <Link
                                  href={`/finance/kbs/daftar/${row.id}`}
                                  className="text-sm font-semibold text-indigo-700 hover:text-indigo-900 hover:underline"
                                >
                                  Detail
                                </Link>
                                {row.status === 'DISETUJUI_QS' &&
                                (access.superadmin ||
                                  kbsRoleForProject(access, row.projectId) === 'DIREKSI') ? (
                                  <form action={approveDireksiAction} className="inline-flex">
                                    <input type="hidden" name="submissionId" value={row.id} />
                                    <input type="hidden" name="next" value="/finance/kbs/daftar" />
                                    <SubmitButton
                                      size="sm"
                                      variant="success"
                                      pendingLabel="Memproses…"
                                    >
                                      Setujui
                                    </SubmitButton>
                                  </form>
                                ) : null}
                              </div>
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
