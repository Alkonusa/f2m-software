import { ArrowLeft, Calculator, CheckCircle2, CircleDollarSign, FileText, Send } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Select } from '@/components/ui/field';
import {
  LABEL_BY_SOURCE,
  TRANSFER_SOURCES,
  approvedItems,
  approvedTotal,
  formatRupiah,
  rejectedItems,
  subtotalsBySource,
  totalOf,
} from '@/core/engine/kbs/alur-kas';
import { requireAuth } from '@/server/auth';
import { isAppError } from '@/server/errors';
import { kbsRoleForProject, resolveKbsAccess } from '@/server/kbs/access';
import { getSubmission } from '@/server/kbs/service';

import { approveDireksiAction, forwardToQsAction, saveFinanceReviewAction } from '../../actions';
import { SubmitButton } from '../../SubmitButton';
import { DecisionBadge, HistoryList, Messages, StatusBadge, formatTanggalKbs } from '../../ui';

export const instant = false;

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ msg?: string; error?: string }>;
}

export default async function KbsDetailPage({ params, searchParams }: Props) {
  const user = await requireAuth();
  const { id } = await params;
  const { msg, error } = await searchParams;

  let s;
  let loadError: string | null = null;
  try {
    s = await getSubmission(user, id);
  } catch (err) {
    if (isAppError(err)) {
      loadError = err.message;
      s = null;
    } else {
      throw err;
    }
  }
  if (!s) {
    return (
      <AppShell user={user}>
        <div className="space-y-5">
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <Link
              href="/finance/kbs"
              className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:text-indigo-900"
            >
              <ArrowLeft aria-hidden className="size-4" />
              Kas Proyek Mingguan
            </Link>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Detail Pengajuan</h1>
          {loadError ? (
            <Alert tone="danger" title="Gagal memuat pengajuan">
              {loadError}
            </Alert>
          ) : null}
        </div>
      </AppShell>
    );
  }

  const access = await resolveKbsAccess(user);
  const role = kbsRoleForProject(access, s.projectId);
  const isFinanceRole = role === 'KEUANGAN' || role === 'SUPERADMIN';
  const isFinanceMode = s.status === 'MENUNGGU_KEUANGAN' && isFinanceRole;
  const approved = approvedItems(s.items);
  const showPanel = s.status === 'MENUNGGU_KEUANGAN' && isFinanceRole && approved.length > 0;
  const subs = subtotalsBySource(s.items);
  const labelOf = (key: string | null) => (key ? LABEL_BY_SOURCE[key] ?? '-' : '-');
  const canApproveDireksi = s.status === 'DISETUJUI_QS' && (role === 'DIREKSI' || role === 'SUPERADMIN');

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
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
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900">
              <FileText aria-hidden className="size-6 text-indigo-600" />
              Detail Pengajuan {s.number ?? '(Draft)'}
              <StatusBadge status={s.status} />
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {s.project.name} • {formatTanggalKbs(s.date)}
            </p>
          </div>
        </div>

        <Messages msg={msg} error={error} />

        <div className="grid gap-3 sm:grid-cols-3">
          <Card>
            <CardBody>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Proyek
              </p>
              <p className="mt-1 font-semibold text-slate-900">{s.project.name}</p>
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Total Pengajuan
              </p>
              <p className="num mt-1 text-lg font-semibold text-slate-900">
                {formatRupiah(totalOf(s.items))}
              </p>
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Total Disetujui
              </p>
              <p className="num mt-1 text-lg font-semibold text-emerald-700">
                {formatRupiah(approvedTotal(s.items))}
              </p>
            </CardBody>
          </Card>
        </div>

        {s.qsNote ? (
          <Alert tone="info" title="Catatan QS">
            {s.qsNote}
          </Alert>
        ) : null}

        {s.status === 'MENUNGGU_KEUANGAN' && !isFinanceRole ? (
          <Alert tone="info" title="Menunggu Pemeriksaan Keuangan">
            Pengajuan ini sedang menunggu pemeriksaan oleh akun Keuangan.
          </Alert>
        ) : null}

        {s.status === 'DIAJUKAN_QS' ? (
          <Alert tone="info" title="Sudah diajukan ke QS">
            Data terkunci untuk Keuangan.{' '}
            <Link href={`/finance/kbs/qs/${s.id}`} className="font-semibold underline">
              Buka Pemeriksaan QS
            </Link>
          </Alert>
        ) : null}

        {isFinanceMode ? (
          <Card>
            <CardHeader
              title="Pemeriksaan Keuangan"
              description="Tentukan keputusan dan sumber transfer untuk setiap baris pengeluaran."
            />
            <CardBody>
              <form action={saveFinanceReviewAction} className="space-y-4">
                <input type="hidden" name="submissionId" value={s.id} />
                <div className="space-y-3">
                  {s.items.map((it, idx) => (
                    <div
                      key={it.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/60 p-4"
                    >
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <p className="font-semibold text-slate-900">{it.keterangan}</p>
                          <p className="text-sm text-slate-600">
                            Nominal: <span className="num font-medium">{formatRupiah(it.nominal)}</span>
                          </p>
                        </div>
                      </div>

                      <input type="hidden" name="itemId" value={it.id} />
                      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_260px] sm:items-end">
                        <div className="flex flex-wrap items-center gap-2">
                          {(['DISETUJUI', 'DITOLAK', 'BELUM'] as const).map((k) => (
                            <label
                              key={k}
                              className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-indigo-300 has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50 has-[:checked]:text-indigo-900"
                            >
                              <input
                                type="radio"
                                name={`keputusan-${idx}`}
                                value={k}
                                className="accent-indigo-600"
                                defaultChecked={
                                  (k === 'BELUM' && !it.keputusan) || it.keputusan === k
                                }
                              />
                              {k === 'BELUM'
                                ? 'Belum Dicek'
                                : k === 'DISETUJUI'
                                  ? 'Setujui'
                                  : 'Tolak'}
                            </label>
                          ))}
                        </div>
                        <Field label="Keterangan Transfer" htmlFor={`sumber-${idx}`}>
                          <Select
                            id={`sumber-${idx}`}
                            name="sumber"
                            defaultValue={
                              it.sumberTransfer ? (LABEL_BY_SOURCE[it.sumberTransfer] ?? '') : ''
                            }
                            aria-label={`Keterangan transfer ${it.keterangan}`}
                          >
                            <option value="">— pilih bila disetujui —</option>
                            {TRANSFER_SOURCES.map((src) => (
                              <option key={src} value={src}>
                                {src}
                              </option>
                            ))}
                          </Select>
                        </Field>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end">
                  <SubmitButton pendingLabel="Menyimpan…" leadingIcon={<CheckCircle2 aria-hidden className="size-4" />}>
                    Simpan Hasil Pengecekan
                  </SubmitButton>
                </div>
              </form>
            </CardBody>
          </Card>
        ) : (
          <Card>
            <CardHeader
              title="Rincian Pengeluaran"
              description="Daftar baris pengajuan beserta keputusan Keuangan."
            />
            <CardBody>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[680px] border-collapse text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Keterangan</th>
                      <th className="px-4 py-3 text-right">Nominal</th>
                      <th className="px-4 py-3">Status Baris</th>
                      <th className="px-4 py-3">Keterangan Transfer</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.items.map((it) => (
                      <tr
                        key={it.id}
                        className={
                          it.keputusan === 'DITOLAK'
                            ? 'border-t border-slate-100 bg-rose-50/50'
                            : 'border-t border-slate-100'
                        }
                      >
                        <td className="px-4 py-3 font-medium text-slate-900">{it.keterangan}</td>
                        <td className="num whitespace-nowrap px-4 py-3 text-right text-slate-700">
                          {formatRupiah(it.nominal)}
                        </td>
                        <td className="px-4 py-3">
                          <DecisionBadge keputusan={it.keputusan} />
                        </td>
                        <td className="px-4 py-3 text-slate-700">{labelOf(it.sumberTransfer)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>
        )}

        {showPanel ? (
          <Card>
            <CardHeader
              title="Hasil Pengecekan Keuangan"
              description="Baris yang disetujui beserta total per sumber transfer."
              action={<Calculator aria-hidden className="size-5 text-indigo-600" />}
            />
            <CardBody className="space-y-4">
              {approved.length === 0 ? (
                <p className="text-sm text-slate-600">Tidak ada baris yang disetujui.</p>
              ) : (
                <>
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
                        {approved.map((it) => (
                          <tr key={it.id} className="border-t border-slate-100">
                            <td className="px-4 py-3 text-slate-900">{it.keterangan}</td>
                            <td className="px-4 py-3 text-slate-700">
                              {labelOf(it.sumberTransfer)}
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
                      <div
                        key={src}
                        className="flex items-center justify-between gap-3 border-b border-slate-200/70 py-1 text-sm last:border-b-0 sm:border-b-0"
                      >
                        <span className="text-slate-600">{src}</span>
                        <span className="num font-medium text-slate-900">
                          {formatRupiah(subs[src])}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col gap-3 rounded-lg border border-indigo-200 bg-indigo-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-semibold text-indigo-900">
                        Total yang akan diajukan ke QS
                      </p>
                      <p className="num text-xl font-semibold text-indigo-950">
                        {formatRupiah(approvedTotal(s.items))}
                      </p>
                      {rejectedItems(s.items).length ? (
                        <p className="mt-1 text-xs text-indigo-800">
                          {rejectedItems(s.items).length} baris ditolak dan gugur.
                        </p>
                      ) : null}
                    </div>
                    <form action={forwardToQsAction}>
                      <input type="hidden" name="submissionId" value={s.id} />
                      <SubmitButton
                        pendingLabel="Mengajukan…"
                        leadingIcon={<Send aria-hidden className="size-4" />}
                      >
                        Ajukan ke QS
                      </SubmitButton>
                    </form>
                  </div>
                </>
              )}
            </CardBody>
          </Card>
        ) : null}

        {canApproveDireksi ? (
          <Card>
            <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-100 text-emerald-700">
                  <CircleDollarSign aria-hidden className="size-5" />
                </span>
                <div>
                  <p className="font-semibold text-slate-900">Persetujuan Direksi</p>
                  <p className="text-sm text-slate-600">
                    Setujui pengajuan ini agar masuk ke rekap dan dapat diekspor.
                  </p>
                </div>
              </div>
              <form action={approveDireksiAction}>
                <input type="hidden" name="submissionId" value={s.id} />
                <input type="hidden" name="next" value={`/finance/kbs/daftar/${s.id}`} />
                <SubmitButton
                  variant="success"
                  pendingLabel="Menyetujui…"
                  leadingIcon={<CheckCircle2 aria-hidden className="size-4" />}
                >
                  Setujui Pengajuan
                </SubmitButton>
              </form>
            </CardBody>
          </Card>
        ) : null}

        <HistoryList items={s.history ?? []} />
      </div>
    </AppShell>
  );
}
