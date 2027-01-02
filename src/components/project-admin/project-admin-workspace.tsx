'use client';

import { Download, Plus, Save, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import type { KbsCard } from '@/core/engine/projectAdmin';
import { apiRequest, errorMessage } from '@/lib/api';
import type {
  ProjectAdminDashboardDTO,
  ProjectAdminProjectOptionDTO,
  ProjectAdminRealizationItemDTO,
} from '@/lib/dto';
import { formatCurrency, formatDate, formatDateTimeWib } from '@/lib/format';
import { ROLE_LABELS, type Role } from '@/lib/roles';

interface RowInput {
  date: string;
  accountCode: string;
  description: string;
  submittedAmount: string;
}

function emptyRow(): RowInput {
  return { date: '', accountCode: '', description: '', submittedAmount: '' };
}

function StatusBadge({ status }: { status: ProjectAdminRealizationItemDTO['status'] }) {
  const tone = status === 'DISETUJUI' ? 'success' : status === 'DITOLAK' ? 'danger' : 'warning';
  const label =
    status === 'DISETUJUI' ? 'Disetujui' : status === 'DITOLAK' ? 'Ditolak' : 'Diajukan';
  return <Badge tone={tone}>{label}</Badge>;
}

function NewRealizationForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [rows, setRows] = useState<RowInput[]>([emptyRow()]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const updateRow = (index: number, key: keyof RowInput, value: string) => {
    setRows((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)),
    );
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      await apiRequest('/api/admin-proyek', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create-realization',
          projectId,
          periodStart,
          periodEnd,
          items: rows.map((row) => ({
            date: row.date === '' ? undefined : row.date,
            accountCode: row.accountCode.trim(),
            description: row.description.trim(),
            submittedAmount: row.submittedAmount.trim(),
          })),
        }),
      });
      toast('success', 'Realisasi kas proyek berhasil disimpan.');
      setPeriodStart('');
      setPeriodEnd('');
      setRows([emptyRow()]);
      router.refresh();
    } catch (caught) {
      setError(caught);
      toast('danger', errorMessage(caught));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Input Realisasi Kas Proyek"
        description="Isi periode mulai–selesai dan baris realisasi. Nominal akan dikoreksi oleh Keuangan."
      />
      <CardBody>
        <form onSubmit={submit} className="space-y-4">
          {error ? (
            <Alert tone="danger" title="Gagal menyimpan realisasi">
              {errorMessage(error)}
            </Alert>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Periode Mulai" required>
              <Input
                type="date"
                value={periodStart}
                onChange={(event) => setPeriodStart(event.target.value)}
                required
              />
            </Field>
            <Field label="Periode Selesai" required>
              <Input
                type="date"
                value={periodEnd}
                onChange={(event) => setPeriodEnd(event.target.value)}
                required
              />
            </Field>
          </div>

          <div className="space-y-3">
            {rows.map((row, index) => (
              <div
                key={index}
                className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[150px_140px_1fr_160px_auto]"
              >
                <Field label="Tanggal (opsional)">
                  <Input
                    type="date"
                    value={row.date}
                    onChange={(event) => updateRow(index, 'date', event.target.value)}
                  />
                </Field>
                <Field label="Kode Akun" required>
                  <Input
                    value={row.accountCode}
                    onChange={(event) => updateRow(index, 'accountCode', event.target.value)}
                    required
                  />
                </Field>
                <Field label="Uraian" required>
                  <Input
                    value={row.description}
                    onChange={(event) => updateRow(index, 'description', event.target.value)}
                    required
                  />
                </Field>
                <Field label="Nominal Diajukan" required>
                  <Input
                    inputMode="decimal"
                    value={row.submittedAmount}
                    onChange={(event) => updateRow(index, 'submittedAmount', event.target.value)}
                    placeholder="0"
                    required
                  />
                </Field>
                <div className="flex items-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={rows.length === 1 || loading}
                    onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
                    aria-label="Hapus baris"
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => setRows((current) => [...current, emptyRow()])}
              leadingIcon={<Plus aria-hidden className="size-4" />}
            >
              Tambah Baris
            </Button>
            <Button
              type="submit"
              loading={loading}
              leadingIcon={<Save aria-hidden className="size-4" />}
            >
              Simpan Realisasi
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

function ReviewItemForm({
  projectId,
  item,
  onDone,
}: {
  projectId: string;
  item: ProjectAdminRealizationItemDTO;
  onDone: () => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [approvedAmount, setApprovedAmount] = useState(item.approvedAmount ?? item.submittedAmount);
  const [notes, setNotes] = useState(item.notes ?? '');
  const [status, setStatus] = useState<'DISETUJUI' | 'DITOLAK'>(
    item.status === 'DITOLAK' ? 'DITOLAK' : 'DISETUJUI',
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      await apiRequest('/api/admin-proyek', {
        method: 'POST',
        body: JSON.stringify({
          action: 'review-item',
          projectId,
          itemId: item.id,
          approvedAmount: approvedAmount.trim(),
          notes: notes.trim(),
          status,
        }),
      });
      toast('success', 'Koreksi realisasi tersimpan.');
      onDone();
      router.refresh();
    } catch (caught) {
      setError(caught);
      toast('danger', errorMessage(caught));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
      {error ? <Alert tone="danger">{errorMessage(error)}</Alert> : null}
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Nominal Disetujui" required>
          <Input
            inputMode="decimal"
            value={approvedAmount}
            onChange={(event) => setApprovedAmount(event.target.value)}
            required
          />
        </Field>
        <Field label="Status" required>
          <Select value={status} onChange={(event) => setStatus(event.target.value as 'DISETUJUI' | 'DITOLAK')}>
            <option value="DISETUJUI">Disetujui</option>
            <option value="DITOLAK">Ditolak</option>
          </Select>
        </Field>
        <Field label="Catatan">
          <Textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={1}
            placeholder="Catatan koreksi"
          />
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={loading}>
          Batal
        </Button>
        <Button type="submit" size="sm" loading={loading}>
          Simpan Koreksi
        </Button>
      </div>
    </form>
  );
}

function ReviewSection({ projectId, dashboard }: { projectId: string; dashboard: ProjectAdminDashboardDTO }) {
  const router = useRouter();
  const { toast } = useToast();
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const removeRealization = async (realizationId: string) => {
    if (deletingId) return;
    setDeletingId(realizationId);
    try {
      await apiRequest('/api/admin-proyek', {
        method: 'POST',
        body: JSON.stringify({
          action: 'delete-realization',
          projectId,
          realizationId,
        }),
      });
      toast('success', 'Input realisasi dihapus.');
      router.refresh();
    } catch (caught) {
      toast('danger', errorMessage(caught));
    } finally {
      setDeletingId(null);
    }
  };

  if (dashboard.realizations.length === 0) {
    return (
      <Card>
        <CardHeader title="Daftar Realisasi" />
        <CardBody>
          <p className="text-sm text-slate-600">Belum ada input realisasi untuk proyek ini.</p>
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {dashboard.realizations.map((realization) => {
        const allSubmited = realization.items.every((item) => item.status === 'DIAJUKAN');
        const subtotalSubmitted = realization.items.reduce(
          (total, item) => total + Number(item.submittedAmount),
          0,
        );

        return (
          <Card key={realization.id}>
            <CardHeader
              title={`Periode ${formatDate(realization.periodStart)} s.d. ${formatDate(realization.periodEnd)}`}
              description={`Diinput oleh ${realization.createdByName} pada ${formatDateTimeWib(realization.createdAt)} • Total diajukan ${formatCurrency(subtotalSubmitted)}`}
              action={
                dashboard.canInput && allSubmited ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={deletingId === realization.id}
                    onClick={() => void removeRealization(realization.id)}
                    leadingIcon={<Trash2 aria-hidden className="size-4" />}
                  >
                    Hapus
                  </Button>
                ) : null
              }
            />
            <CardBody className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Tanggal</th>
                    <th className="py-2 pr-3">Kode Akun</th>
                    <th className="py-2 pr-3">Uraian</th>
                    <th className="py-2 pr-3 text-right">Diajukan</th>
                    <th className="py-2 pr-3 text-right">Disetujui</th>
                    <th className="py-2 pr-3">Catatan</th>
                    <th className="py-2 pr-3">Status</th>
                    {dashboard.canReview ? <th className="py-2">Aksi</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {realization.items.map((item) => (
                    <tr key={item.id} className="align-top">
                      <td className="py-2 pr-3">{formatDate(item.effectiveDate)}</td>
                      <td className="py-2 pr-3">{item.accountCode}</td>
                      <td className="py-2 pr-3">{item.description}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {formatCurrency(item.submittedAmount)}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {item.approvedAmount === null ? '—' : formatCurrency(item.approvedAmount)}
                      </td>
                      <td className="py-2 pr-3">{item.notes ?? '—'}</td>
                      <td className="py-2 pr-3">
                        <StatusBadge status={item.status} />
                      </td>
                      {dashboard.canReview ? (
                        <td className="py-2">
                          {reviewingId === item.id ? (
                            <ReviewItemForm
                              projectId={projectId}
                              item={item}
                              onDone={() => setReviewingId(null)}
                            />
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setReviewingId(item.id)}
                            >
                              Koreksi
                            </Button>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardBody>
          </Card>
        );
      })}
    </div>
  );
}

function OpeningBalanceForm({
  projectId,
  current,
}: {
  projectId: string;
  current: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [amount, setAmount] = useState(current ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      await apiRequest('/api/admin-proyek', {
        method: 'POST',
        body: JSON.stringify({
          action: 'set-opening-balance',
          projectId,
          amount: amount.trim(),
        }),
      });
      toast('success', 'Saldo awal proyek tersimpan.');
      router.refresh();
    } catch (caught) {
      setError(caught);
      toast('danger', errorMessage(caught));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Saldo Awal Proyek" description="Diisi manual oleh Keuangan untuk saldo awal pertama." />
      <CardBody>
        <form onSubmit={submit} className="space-y-3">
          {error ? <Alert tone="danger">{errorMessage(error)}</Alert> : null}
          <Field label="Saldo Awal (Rp)" required>
            <Input
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0"
              required
            />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" loading={loading} leadingIcon={<Save aria-hidden className="size-4" />}>
              Simpan Saldo Awal
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

function TransferSection({ projectId, dashboard }: { projectId: string; dashboard: ProjectAdminDashboardDTO }) {
  const router = useRouter();
  const { toast } = useToast();
  const [senderName, setSenderName] = useState('');
  const [savingSender, setSavingSender] = useState(false);
  const [senderError, setSenderError] = useState<unknown>(null);
  const [senderId, setSenderId] = useState(dashboard.senders[0]?.id ?? '');
  const [transferDate, setTransferDate] = useState('');
  const [netAmount, setNetAmount] = useState('');
  const [savingTransfer, setSavingTransfer] = useState(false);
  const [transferError, setTransferError] = useState<unknown>(null);

  const saveSender = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingSender) return;
    setSavingSender(true);
    setSenderError(null);
    try {
      await apiRequest('/api/admin-proyek', {
        method: 'POST',
        body: JSON.stringify({ action: 'create-sender', name: senderName.trim() }),
      });
      toast('success', 'Pengirim berhasil ditambahkan.');
      setSenderName('');
      router.refresh();
    } catch (caught) {
      setSenderError(caught);
      toast('danger', errorMessage(caught));
    } finally {
      setSavingSender(false);
    }
  };

  const saveTransfer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingTransfer) return;
    setSavingTransfer(true);
    setTransferError(null);
    try {
      await apiRequest('/api/admin-proyek', {
        method: 'POST',
        body: JSON.stringify({
          action: 'save-transfer',
          projectId,
          senderId,
          transferDate,
          netAmount: netAmount.trim(),
        }),
      });
      toast('success', 'Transfer ditandai Ditransfer.');
      setTransferDate('');
      setNetAmount('');
      router.refresh();
    } catch (caught) {
      setTransferError(caught);
      toast('danger', errorMessage(caught));
    } finally {
      setSavingTransfer(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="Tambah Pengirim Transfer" />
        <CardBody>
          <form onSubmit={saveSender} className="space-y-3">
            {senderError ? <Alert tone="danger">{errorMessage(senderError)}</Alert> : null}
            <Field label="Nama Pengirim" required>
              <Input
                value={senderName}
                onChange={(event) => setSenderName(event.target.value)}
                placeholder="Transfer by ..."
                required
              />
            </Field>
            <div className="flex justify-end">
              <Button type="submit" loading={savingSender} leadingIcon={<Plus aria-hidden className="size-4" />}>
                Tambah Pengirim
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Tandai Transfer (Ditransfer)"
          description="Tanggal dan nominal setelah potongan yang masuk ke saldo proyek."
        />
        <CardBody>
          <form onSubmit={saveTransfer} className="space-y-3">
            {transferError ? <Alert tone="danger">{errorMessage(transferError)}</Alert> : null}
            <Field label="Pengirim" required>
              <Select value={senderId} onChange={(event) => setSenderId(event.target.value)} required>
                {dashboard.senders.length === 0 ? (
                  <option value="">Belum ada pengirim</option>
                ) : null}
                {dashboard.senders.map((sender) => (
                  <option key={sender.id} value={sender.id}>
                    {sender.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tanggal Transfer" required>
                <Input
                  type="date"
                  value={transferDate}
                  onChange={(event) => setTransferDate(event.target.value)}
                  required
                />
              </Field>
              <Field label="Nominal Setelah Potongan" required>
                <Input
                  inputMode="decimal"
                  value={netAmount}
                  onChange={(event) => setNetAmount(event.target.value)}
                  placeholder="0"
                  required
                />
              </Field>
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={savingTransfer} disabled={!senderId}>
                Simpan Transfer
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}

export function ProjectAdminWorkspace({
  projects,
  selectedProjectId,
  dashboard,
  period,
  role,
}: {
  projects: ProjectAdminProjectOptionDTO[];
  selectedProjectId: string;
  dashboard: ProjectAdminDashboardDTO;
  period: { from: string; to: string };
  role: Role;
}) {
  const router = useRouter();
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);

  const navigate = (params: { projectId?: string; from?: string; to?: string }) => {
    const search = new URLSearchParams();
    const projectId = params.projectId ?? selectedProjectId;
    if (projectId) search.set('projectId', projectId);
    const nextFrom = params.from ?? from;
    const nextTo = params.to ?? to;
    if (nextFrom) search.set('from', nextFrom);
    if (nextTo) search.set('to', nextTo);
    router.push(`/admin-proyek?${search.toString()}`);
  };

  const exportUrl = (() => {
    const search = new URLSearchParams();
    search.set('projectId', selectedProjectId);
    if (period.from) search.set('from', period.from);
    if (period.to) search.set('to', period.to);
    return `/api/admin-proyek/export?${search.toString()}`;
  })();

  const { card } = dashboard;

  return (
    <div className="space-y-5">
      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Proyek" className="min-w-64 flex-1">
              <Select
                value={selectedProjectId}
                onChange={(event) => navigate({ projectId: event.target.value })}
              >
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.code} — {project.name}
                    {project.companyName ? ` (${project.companyName})` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Dari Tanggal">
              <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </Field>
            <Field label="Sampai Tanggal">
              <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </Field>
            <Button type="button" variant="outline" onClick={() => navigate({})}>
              Terapkan Periode
            </Button>
            <Button
              type="button"
              onClick={() => window.location.assign(exportUrl)}
              leadingIcon={<Download aria-hidden className="size-4" />}
            >
              Export Excel BKK
            </Button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs text-slate-600">
            <Badge tone="indigo">Proyek: {dashboard.project.code}</Badge>
            <Badge tone="neutral">Perusahaan: {dashboard.project.companyName ?? '—'}</Badge>
            <Badge tone="neutral">Peran Anda: {ROLE_LABELS[role]}</Badge>
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Saldo Awal', value: card.opening },
          { label: 'Total Transfer (Ditransfer)', value: card.totalTransfer },
          { label: 'Realisasi Disetujui', value: card.totalApprovedRealization },
          { label: 'Sisa Saldo', value: card.remaining },
        ].map((item) => (
          <Card key={item.label}>
            <CardBody>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {item.label}
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                {formatCurrency(item.value)}
              </p>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader
          title="Kartu KBS per Proyek"
          description="Tanggal, keterangan, debet (transfer), kredit (realisasi disetujui), dan saldo berjalan."
        />
        <CardBody className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">Tanggal</th>
                <th className="py-2 pr-3">Keterangan</th>
                <th className="py-2 pr-3 text-right">Debet</th>
                <th className="py-2 pr-3 text-right">Kredit</th>
                <th className="py-2 text-right">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {card.rows.map((row) => (
                <tr key={row.key}>
                  <td className="py-2 pr-3">{row.date ? formatDate(row.date) : '—'}</td>
                  <td className="py-2 pr-3">{row.description}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatCurrency(row.debit)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatCurrency(row.credit)}</td>
                  <td className="py-2 text-right font-semibold tabular-nums">
                    {formatCurrency(row.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      {dashboard.canInput ? <NewRealizationForm projectId={selectedProjectId} /> : null}

      {dashboard.canReview ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <OpeningBalanceForm projectId={selectedProjectId} current={dashboard.openingBalance} />
        </div>
      ) : null}

      {dashboard.canReview ? (
        <TransferSection projectId={selectedProjectId} dashboard={dashboard} />
      ) : null}

      <Card>
        <CardHeader title="Daftar Transfer" description="Transfer yang sudah ditandai Ditransfer oleh Keuangan." />
        <CardBody className="overflow-x-auto">
          {dashboard.transfers.length === 0 ? (
            <p className="text-sm text-slate-600">Belum ada transfer.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Tanggal</th>
                  <th className="py-2 pr-3">Pengirim</th>
                  <th className="py-2 pr-3 text-right">Nominal Setelah Potongan</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dashboard.transfers.map((transfer) => (
                  <tr key={transfer.id}>
                    <td className="py-2 pr-3">{formatDate(transfer.transferDate)}</td>
                    <td className="py-2 pr-3">{transfer.senderName}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {formatCurrency(transfer.netAmount)}
                    </td>
                    <td className="py-2">
                      <Badge tone={transfer.status === 'DITRANSFER' ? 'success' : 'warning'}>
                        {transfer.status === 'DITRANSFER' ? 'Ditransfer' : 'Belum'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>

      <ReviewSection projectId={selectedProjectId} dashboard={dashboard} />
    </div>
  );
}
