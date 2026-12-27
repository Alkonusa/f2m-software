'use client';

import { useEffect, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Badge, RoleBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PrintButton } from '@/components/print/print-button';
import { Field, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTimeWib, formatDecimal } from '@/lib/format';
import type { MaterialRequestDTO } from '@/lib/dto';
import {
  MaterialRequestPoolBadge,
  MaterialRequestStatusBadge,
  MaterialRequestTypeBadge,
} from './material-request-badges';

type RequestAction = 'submit' | 'approve' | 'reject' | 'clarify' | 'answer' | 'cancel' | 'resetDraft';

const ACTION_SUCCESS_MESSAGE: Record<RequestAction, string> = {
  submit: 'FPB berhasil diajukan untuk persetujuan.',
  approve: 'Tahap approval FPB berhasil disetujui.',
  reject: 'FPB ditolak.',
  clarify: 'Klarifikasi diminta ke pengaju.',
  answer: 'Jawaban klarifikasi terkirim.',
  cancel: 'FPB dibatalkan.',
  resetDraft: 'FPB dikembalikan ke draft oleh ADMIN.',
};

const APPROVAL_STATUS_LABELS: Record<string, string> = {
  MENUNGGU: 'Menunggu',
  DISETUJUI: 'Disetujui',
  DITOLAK: 'Ditolak',
  KLARIFIKASI: 'Klarifikasi',
  DIBATALKAN: 'Dibatalkan',
};

const APPROVAL_STATUS_TONES: Record<
  string,
  'neutral' | 'success' | 'danger' | 'warning'
> = {
  MENUNGGU: 'neutral',
  DISETUJUI: 'success',
  DITOLAK: 'danger',
  KLARIFIKASI: 'warning',
  DIBATALKAN: 'neutral',
};

/**
 * Detail FPB sekaligus pusat aksi workflow.
 * ADMIN mengelola dokumen; approver aktif (QS/PIC/Direksi) memutuskan tahapnya.
 */
export function MaterialRequestDetailDialog({
  open,
  requestId,
  viewerId,
  viewerRole,
  onClose,
  onEdit,
  onChanged,
}: {
  open: boolean;
  requestId: string;
  viewerId: string;
  viewerRole: string;
  onClose: () => void;
  onEdit: (request: MaterialRequestDTO) => void;
  onChanged: (message: string) => void;
}) {
  const { toast } = useToast();
  const [detail, setDetail] = useState<MaterialRequestDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [noteMode, setNoteMode] = useState<'reject' | 'clarify' | 'answer' | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    apiRequest<{ materialRequest: MaterialRequestDTO }>(
      `/api/operasional/fpb/${requestId}`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) setDetail(data.materialRequest);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(caught);
          toast('danger', errorMessage(caught));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [requestId, toast]);

  const runAction = async (action: RequestAction, reason?: string) => {
    if (actionLoading) return;

    setActionLoading(action);
    setError(null);

    try {
      const data = await apiRequest<{ materialRequest: MaterialRequestDTO }>(
        `/api/operasional/fpb/${requestId}/action`,
        {
          method: 'POST',
          body: JSON.stringify({ action, reason }),
        },
      );

      setDetail(data.materialRequest);
      setNoteMode(null);
      setNote('');
      toast('success', ACTION_SUCCESS_MESSAGE[action]);
      window.dispatchEvent(new Event('f2m:approvals-changed'));
      onChanged(ACTION_SUCCESS_MESSAGE[action]);
    } catch (caught) {
      setError(caught);
      toast('danger', errorMessage(caught));
    } finally {
      setActionLoading(null);
    }
  };

  const remove = async () => {
    if (!detail || actionLoading) return;
    if (!window.confirm(`Hapus FPB ${detail.formNumber ?? detail.requestNumber}? Tindakan ini permanen.`)) return;

    setActionLoading('delete');
    setError(null);

    try {
      await apiRequest(`/api/operasional/fpb/${detail.id}`, { method: 'DELETE' });
      const message = `FPB ${detail.formNumber ?? detail.requestNumber} berhasil dihapus.`;
      toast('success', message);
      onChanged(message);
      onClose();
    } catch (caught) {
      setError(caught);
      toast('danger', errorMessage(caught));
    } finally {
      setActionLoading(null);
    }
  };

  const isAdmin = viewerRole === 'ADMIN';
  const status = detail?.status ?? 'DRAFT';
  const currentApproval =
    detail?.approvals.find(
      (approval) => approval.status === 'MENUNGGU' || approval.status === 'KLARIFIKASI',
    ) ?? null;
  const canDecide =
    status === 'DIAJUKAN' &&
    currentApproval !== null &&
    currentApproval.approverRole === viewerRole;
  const canAnswer =
    status === 'PERLU_KLARIFIKASI' &&
    (isAdmin || detail?.requestedBy.id === viewerId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={detail ? `Detail FPB ${detail.formNumber ?? detail.requestNumber}` : 'Detail FPB'}
      description="Rincian item, status, dan riwayat keputusan Form Permintaan Barang."
      footer={
        detail ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <PrintButton href={`/print/fpb/${detail.id}`} />
              {isAdmin && status === 'DRAFT' ? (
                <Button
                  type="button"
                  loading={actionLoading === 'submit'}
                  disabled={actionLoading !== null && actionLoading !== 'submit'}
                  onClick={() => void runAction('submit')}
                >
                  Ajukan FPB
                </Button>
              ) : null}

              {canDecide ? (
                <>
                  <Button
                    type="button"
                    variant="success"
                    loading={actionLoading === 'approve'}
                    disabled={actionLoading !== null && actionLoading !== 'approve'}
                    onClick={() => void runAction('approve')}
                  >
                    Setujui
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={actionLoading !== null}
                    onClick={() => setNoteMode('clarify')}
                  >
                    Minta Klarifikasi
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    disabled={actionLoading !== null}
                    onClick={() => setNoteMode('reject')}
                  >
                    Tolak
                  </Button>
                </>
              ) : null}

              {canAnswer ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={actionLoading !== null}
                  onClick={() => setNoteMode('answer')}
                >
                  Jawab Klarifikasi
                </Button>
              ) : null}

              {isAdmin && (status === 'DRAFT' || status === 'DITOLAK') ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={actionLoading !== null}
                  onClick={() => onEdit(detail)}
                >
                  Ubah
                </Button>
              ) : null}

              {isAdmin && status === 'DISETUJUI' ? (
                <Button
                  type="button"
                  variant="outline"
                  loading={actionLoading === 'resetDraft'}
                  disabled={actionLoading !== null && actionLoading !== 'resetDraft'}
                  onClick={() => {
                    const reason = window.prompt('Alasan pengembalian FPB ke draft oleh ADMIN (wajib):');
                    if (reason?.trim()) void runAction('resetDraft', reason.trim());
                  }}
                >
                  Kembalikan ke Draft (Admin)
                </Button>
              ) : null}

              {isAdmin &&
              ['DRAFT', 'DIAJUKAN', 'PERLU_KLARIFIKASI', 'DISETUJUI'].includes(status) ? (
                <Button
                  type="button"
                  variant="outline"
                  loading={actionLoading === 'cancel'}
                  disabled={actionLoading !== null && actionLoading !== 'cancel'}
                  onClick={() => void runAction('cancel')}
                >
                  Batalkan
                </Button>
              ) : null}

              {isAdmin && status === 'DRAFT' ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-rose-700 hover:bg-rose-50"
                  loading={actionLoading === 'delete'}
                  disabled={actionLoading !== null && actionLoading !== 'delete'}
                  onClick={() => void remove()}
                >
                  Hapus
                </Button>
              ) : null}
            </div>

            <Button type="button" variant="outline" onClick={onClose}>
              Tutup
            </Button>
          </div>
        ) : (
          <Button type="button" variant="outline" onClick={onClose}>
            Tutup
          </Button>
        )
      }
    >
      <div className="space-y-4">
        {error ? (
          <Alert tone="danger" title="Operasi FPB gagal">
            {errorMessage(error)}
          </Alert>
        ) : null}

        {loading ? (
          <p role="status" className="text-sm font-semibold text-indigo-700">
            Memuat detail FPB…
          </p>
        ) : null}

        {detail ? (
          <>
            <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Jenis</p>
                <div className="mt-1">
                  <MaterialRequestTypeBadge type={detail.type} />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Status</p>
                <div className="mt-1">
                  <MaterialRequestStatusBadge status={detail.status} />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Pool Budget
                </p>
                <div className="mt-1">
                  {detail.budgetPool ? (
                    <MaterialRequestPoolBadge pool={detail.budgetPool} />
                  ) : (
                    <span className="text-slate-600">Tanpa pool (MB/NP)</span>
                  )}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Proyek</p>
                <p className="mt-1 font-medium text-slate-900">
                  {detail.project ? `${detail.project.code} — ${detail.project.name}` : 'Non Project'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Pemohon</p>
                <p className="mt-1 text-slate-800">{detail.requestedBy.name}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Dibuat</p>
                <p className="mt-1 text-slate-800">{formatDateTimeWib(detail.createdAt)}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Diajukan</p>
                <p className="mt-1 text-slate-800">{formatDateTimeWib(detail.submittedAt)}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Disetujui</p>
                <p className="mt-1 text-slate-800">
                  {detail.approvedAt
                    ? `${formatDateTimeWib(detail.approvedAt)}${detail.approvedBy ? ` • ${detail.approvedBy.name}` : ''}`
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Ditolak</p>
                <p className="mt-1 text-slate-800">
                  {detail.rejectedAt
                    ? `${formatDateTimeWib(detail.rejectedAt)}${detail.rejectedBy ? ` • ${detail.rejectedBy.name}` : ''}`
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Total Volume
                </p>
                <p className="mt-1 font-semibold text-slate-900">
                  {detail.qtyByUom.length === 0
                    ? '—'
                    : detail.qtyByUom
                        .map((row) => `${formatDecimal(row.qty)} ${row.uom}`)
                        .join(' · ')}
                </p>
              </div>
            </div>

            {detail.rejectedReason ? (
              <Alert tone="danger" title="Alasan penolakan">
                {detail.rejectedReason}
              </Alert>
            ) : null}

            {detail.notes ? (
              <Alert tone="info" title="Catatan pemohon">
                {detail.notes}
              </Alert>
            ) : null}

            {detail.approvals.length > 0 ? (
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <h4 className="text-sm font-semibold text-slate-900">Riwayat Approval</h4>
                <p className="mt-0.5 text-xs text-slate-600">
                  Hanya tahap aktif yang dapat diputuskan; Direksi adalah tahap akhir.
                </p>
                <ol className="mt-2 space-y-2">
                  {detail.approvals.map((approval, index) => {
                    const isActive = currentApproval?.id === approval.id;

                    return (
                      <li
                        key={approval.id}
                        className={cn(
                          'rounded-lg border px-3 py-2',
                          isActive
                            ? 'border-indigo-300 bg-indigo-50'
                            : 'border-slate-200 bg-white',
                        )}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="grid size-6 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white">
                            {index + 1}
                          </span>
                          <RoleBadge role={approval.approverRole} />
                          <Badge tone={APPROVAL_STATUS_TONES[approval.status] ?? 'neutral'}>
                            {APPROVAL_STATUS_LABELS[approval.status] ?? approval.status}
                          </Badge>
                          {isActive ? <Badge tone="indigo">Tahap saat ini</Badge> : null}
                        </div>
                        {approval.note ? (
                          <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700">
                            {approval.note}
                          </p>
                        ) : null}
                        {approval.decidedAt ? (
                          <p className="mt-1 text-[11px] text-slate-500">
                            {formatDateTimeWib(approval.decidedAt)}
                            {approval.decidedBy ? ` • ${approval.decidedBy.name}` : ''}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              </div>
            ) : null}

            {noteMode ? (
              <div
                className={cn(
                  'space-y-2 rounded-lg border p-3',
                  noteMode === 'reject'
                    ? 'border-rose-200 bg-rose-50'
                    : noteMode === 'clarify'
                      ? 'border-amber-200 bg-amber-50'
                      : 'border-sky-200 bg-sky-50',
                )}
              >
                <Field
                  label={
                    noteMode === 'reject'
                      ? 'Alasan penolakan'
                      : noteMode === 'clarify'
                        ? 'Pesan klarifikasi'
                        : 'Jawaban klarifikasi'
                  }
                  required
                >
                  <Textarea
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder={
                      noteMode === 'reject'
                        ? 'Jelaskan alasan FPB ditolak…'
                        : noteMode === 'clarify'
                          ? 'Apa yang perlu dijelaskan pengaju?'
                          : 'Jelaskan material, referensi penawaran, atau koreksi qty…'
                    }
                    maxLength={500}
                  />
                </Field>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setNoteMode(null);
                      setNote('');
                    }}
                    disabled={actionLoading !== null}
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    variant={
                      noteMode === 'reject'
                        ? 'danger'
                        : noteMode === 'answer'
                          ? 'secondary'
                          : 'primary'
                    }
                    loading={actionLoading === noteMode}
                    disabled={!note.trim() || actionLoading !== null}
                    onClick={() => void runAction(noteMode, note)}
                  >
                    {noteMode === 'reject'
                      ? 'Kirim Penolakan'
                      : noteMode === 'clarify'
                        ? 'Kirim Klarifikasi'
                        : 'Kirim Jawaban'}
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[820px] border-collapse text-sm">
                <caption className="sr-only">
                  Daftar item material pada FPB {detail.formNumber ?? detail.requestNumber}
                </caption>
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                    <th scope="col" className="px-2 py-2 font-semibold">Sumber / No</th>
                    <th scope="col" className="px-2 py-2 font-semibold">Material</th>
                    <th scope="col" className="px-2 py-2 font-semibold">Spesifikasi / Tarikan</th>
                    <th scope="col" className="px-2 py-2 font-semibold">UOM</th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold">QTY</th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold">
                      Sisa Saat Diajukan
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold">Kelebihan</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.items.map((item) => {
                    const isOver = Number(item.overQty) > 0;

                    return (
                      <tr
                        key={item.id}
                        className={cn(
                          'border-b border-slate-100 last:border-0',
                          isOver ? 'bg-amber-50' : 'bg-white',
                        )}
                      >
                      <td className="px-2 py-2 text-xs text-slate-600">
                        {item.kodeBudget ? (
                          <>
                            <p className="font-semibold text-slate-800">{item.kodeBudget}</p>
                            <p>{item.noEstimasi}</p>
                          </>
                        ) : item.materialMasterId ? (
                          <p className="font-semibold text-slate-800">Master Material</p>
                        ) : (
                          <p className="font-semibold text-slate-800">Non Project</p>
                        )}
                      </td>
                      <td className="px-2 py-2">
                        <p className="font-medium text-slate-900">{item.materialName}</p>
                        {item.namaPekerjaan ? (
                          <p className="text-xs text-slate-600">{item.namaPekerjaan}</p>
                        ) : null}
                      </td>
                      <td className="px-2 py-2 text-xs text-slate-700">
                        <p>{item.specification ?? '—'}</p>
                        {item.deskripsiTarikan ? (
                          <p className="text-slate-500">Tarikan: {item.deskripsiTarikan}</p>
                        ) : null}
                      </td>
                      <td className="px-2 py-2 text-slate-700">{item.uom}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-800">
                        {item.qtyRequested}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-700">
                        {item.remainingQtySnapshot ?? '—'}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {isOver ? (
                          <span className="font-semibold text-amber-700">−{item.overQty}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
