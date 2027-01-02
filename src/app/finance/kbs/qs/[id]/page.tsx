import { ArrowLeft, CheckCircle2, ClipboardCheck, MessageSquareText, XCircle } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Textarea } from '@/components/ui/field';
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
import { kbsRoleForProject, resolveKbsAccess } from '@/server/kbs/access';
import { getSubmission } from '@/server/kbs/service';

import { qsDecideAction } from '../../actions';
import { SubmitButton } from '../../SubmitButton';
import { HistoryList, Messages, StatusBadge, formatTanggalKbs } from '../../ui';

export const instant = false;

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ msg?: string; error?: string }>;
}

export default async function QsDetailPage({ params, searchParams }: Props) {
  const user = await requireAuth();
  const { id } = await params;
  const { msg, error } = await searchParams;

  let s;
  let loadError: string | null = null;
  try {
    s = await getSubmission(user, id);
  } catch (err) {
    if (isAppError(err)) loadError = err.message;
    else throw err;
  }
  if (!s) {
    return (
      <AppShell user={user}>
        <div className="space-y-5">
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <Link
              href="/finance/kbs/qs"
              className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:text-indigo-900"
            >
              <ArrowLeft aria-hidden className="size-4" />
              Antrean QS
            </Link>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Pemeriksaan QS</h1>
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
  const approved = approvedItems(s.items);
  const subs = subtotalsBySource(s.items);
  const labelOf = (key: string | null) => (key ? LABEL_BY_SOURCE[key] ?? '-' : '-');
  const canDecide = s.status === 'DIAJUKAN_QS' && (role === 'QS' || role === 'SUPERADMIN');

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <div className="mb-1 flex items-center gap-2 text-sm text-slate-600">
            <Link
              href="/finance/kbs/qs"
              className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:text-indigo-900"
            >
              <ArrowLeft aria-hidden className="size-4" />
              Antrean QS
            </Link>
          </div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900">
            <ClipboardCheck aria-hidden className="size-6 text-indigo-600" />
            Pemeriksaan QS — {s.number ?? '(Draft)'}
            <StatusBadge status={s.status} />
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {s.project.name} • {formatTanggalKbs(s.date)}
          </p>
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
                Tanggal Pengajuan
              </p>
              <p className="mt-1 font-semibold text-slate-900">{formatTanggalKbs(s.date)}</p>
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Total Disetujui Keuangan
              </p>
              <p className="num mt-1 text-lg font-semibold text-emerald-700">
                {formatRupiah(approvedTotal(s.items))}
              </p>
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Rincian Disetujui Keuangan"
            description="QS bersifat read-only: hanya baris yang disetujui Keuangan yang diteruskan."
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
                  {approved.length === 0 ? (
                    <tr className="border-t border-slate-100">
                      <td colSpan={3} className="px-4 py-6 text-center text-sm text-slate-600">
                        Tidak ada baris yang disetujui Keuangan.
                      </td>
                    </tr>
                  ) : (
                    approved.map((it) => (
                      <tr key={it.id} className="border-t border-slate-100">
                        <td className="px-4 py-3 font-medium text-slate-900">{it.keterangan}</td>
                        <td className="px-4 py-3 text-slate-700">
                          {labelOf(it.sumberTransfer)}
                        </td>
                        <td className="num whitespace-nowrap px-4 py-3 text-right text-slate-700">
                          {formatRupiah(it.nominal)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="grid gap-2 rounded-lg bg-slate-50 p-4 sm:grid-cols-2">
              {TRANSFER_SOURCES.map((src) => (
                <div
                  key={src}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="text-slate-600">{src}</span>
                  <span className="num font-medium text-slate-900">{formatRupiah(subs[src])}</span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>

        {canDecide ? (
          <Card>
            <CardHeader
              title="Keputusan QS"
              description="Berikan catatan bila perlu, lalu setujui atau tidak setujui pengajuan."
              action={<MessageSquareText aria-hidden className="size-5 text-indigo-600" />}
            />
            <CardBody>
              <form action={qsDecideAction} className="space-y-4">
                <input type="hidden" name="submissionId" value={s.id} />
                <Field
                  label="Catatan QS (opsional)"
                  htmlFor="qsNote"
                  hint="Maksimal 500 karakter. Koreksi rinci tetap melalui WA di luar sistem."
                >
                  <Textarea
                    id="qsNote"
                    name="qsNote"
                    rows={3}
                    maxLength={500}
                    placeholder="Catatan singkat — koreksi rinci tetap via WA"
                  />
                </Field>
                <div className="flex flex-wrap justify-end gap-2">
                  <SubmitButton
                    name="keputusan"
                    value="TIDAK_DISETUJUI_QS"
                    variant="danger"
                    pendingLabel="Menyimpan…"
                    leadingIcon={<XCircle aria-hidden className="size-4" />}
                  >
                    Tidak Setujui
                  </SubmitButton>
                  <SubmitButton
                    name="keputusan"
                    value="DISETUJUI_QS"
                    variant="success"
                    pendingLabel="Menyimpan…"
                    leadingIcon={<CheckCircle2 aria-hidden className="size-4" />}
                  >
                    Setujui
                  </SubmitButton>
                </div>
              </form>
            </CardBody>
          </Card>
        ) : s.status === 'DIAJUKAN_QS' ? (
          <Alert tone="info" title="Menunggu Keputusan QS">
            Keputusan hanya dapat diberikan oleh akun QS yang berwenang pada proyek ini.
          </Alert>
        ) : null}

        <HistoryList items={s.history ?? []} />
      </div>
    </AppShell>
  );
}
