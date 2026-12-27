'use client';

import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage } from '@/lib/api';
import { formatDate, formatDateTimeWib } from '@/lib/format';
import type {
  NotaBeliCandidateDTO,
  NotaBeliProjectDetailDTO,
  PurchaseInvoiceDTO,
} from '@/server/services/accountingNotaBeliService';

const PAGE_SIZE = 50;

interface InvoiceDraft {
  candidateId: string;
  invoiceId: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  paymentDeadline: string;
}

type Row = NotaBeliCandidateDTO;

function dayOf(value: string): string {
  return value.slice(0, 10);
}

export function NotaBeliWorkspace({
  data,
  canWrite,
}: {
  data: NotaBeliProjectDetailDTO;
  canWrite: boolean;
}) {
  const { toast } = useToast();
  const [rows, setRows] = useState<Row[]>(data.candidates);
  const [poNumber, setPoNumber] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [createdFrom, setCreatedFrom] = useState('');
  const [createdTo, setCreatedTo] = useState('');
  const [transactionFrom, setTransactionFrom] = useState('');
  const [transactionTo, setTransactionTo] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<InvoiceDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [voidCandidateId, setVoidCandidateId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidError, setVoidError] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);

  const filtered = useMemo(() => {
    const keyword = q.trim().toLowerCase();
    return rows.filter((row) => {
      if (poNumber && !row.poNumber.toLowerCase().includes(poNumber.trim().toLowerCase()))
        return false;
      if (
        receiptNumber &&
        !row.receiptNumber.toLowerCase().includes(receiptNumber.trim().toLowerCase())
      )
        return false;
      const createdDay = dayOf(row.createdAt);
      if (createdFrom && createdDay < createdFrom) return false;
      if (createdTo && createdDay > createdTo) return false;
      const transactionDay = dayOf(row.transactionAt);
      if (transactionFrom && transactionDay < transactionFrom) return false;
      if (transactionTo && transactionDay > transactionTo) return false;
      if (
        keyword &&
        !`${row.poNumber} ${row.receiptNumber} ${row.supplierName} ${row.invoiceNumber ?? ''}`
          .toLowerCase()
          .includes(keyword)
      )
        return false;
      return true;
    });
  }, [rows, poNumber, receiptNumber, createdFrom, createdTo, transactionFrom, transactionTo, q]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function resetFilters() {
    setPoNumber('');
    setReceiptNumber('');
    setCreatedFrom('');
    setCreatedTo('');
    setTransactionFrom('');
    setTransactionTo('');
    setQ('');
    setPage(1);
  }

  function openDraft(row: Row) {
    setFormError(null);
    setDraft({
      candidateId: row.id,
      invoiceId: row.invoiceId,
      invoiceNumber: row.invoiceNumber ?? '',
      invoiceDate: row.invoiceDate ?? dayOf(new Date().toISOString()),
      paymentDeadline: row.paymentDeadline ?? '',
    });
  }

  async function saveDraft() {
    if (!draft || saving) return;
    setSaving(true);
    try {
      const invoiceNumber = draft.invoiceNumber.trim();
      if (!invoiceNumber) {
        setFormError('Nomor invoice wajib diisi.');
        return;
      }
      if (!draft.invoiceDate || !draft.paymentDeadline) {
        setFormError('Tanggal invoice dan payment deadline wajib diisi.');
        return;
      }
      if (draft.paymentDeadline < draft.invoiceDate) {
        setFormError('Payment deadline tidak boleh sebelum tanggal invoice.');
        return;
      }
      const duplicate = rows.some(
        (row) =>
          row.id !== draft.candidateId &&
          row.invoiceNumber?.trim().toUpperCase() === invoiceNumber.toUpperCase(),
      );
      if (duplicate) {
        setFormError('Nomor invoice sudah dipakai pada proyek ini.');
        return;
      }
      const payload = {
        invoiceNumber,
        invoiceDate: draft.invoiceDate,
        paymentDeadline: draft.paymentDeadline,
      };
      const response = draft.invoiceId
        ? await apiRequest<{ purchaseInvoice: PurchaseInvoiceDTO }>(
            `/api/accounting/nota-beli/${data.project.id}/${draft.invoiceId}`,
            { method: 'PATCH', body: JSON.stringify(payload) },
          )
        : await apiRequest<{ purchaseInvoice: PurchaseInvoiceDTO }>(
            `/api/accounting/nota-beli/${data.project.id}`,
            { method: 'POST', body: JSON.stringify({ ...payload, receiptIds: [draft.candidateId] }) },
          );
      const saved = response.purchaseInvoice;
      setRows((current) =>
        current.map((row) =>
          row.id === draft.candidateId
            ? {
                ...row,
                invoiceId: saved.id,
                invoiceNumber: saved.invoiceNumber,
                invoiceDate: saved.invoiceDate,
                paymentDeadline: saved.paymentDeadline,
                transactionAt: saved.transactionAt,
              }
            : row,
        ),
      );
      setDraft(null);
      toast(
        'success',
        draft.invoiceId
          ? 'Nota Beli diperbarui.'
          : 'Nota Beli disimpan. TTM terkait kini terkunci dari revisi.',
      );
    } catch (saveError) {
      setFormError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function confirmVoid() {
    if (!voidCandidateId || voiding) return;
    const row = rows.find((candidate) => candidate.id === voidCandidateId);
    if (!row?.invoiceId) return;
    if (!voidReason.trim()) {
      setVoidError('Alasan pembatalan wajib diisi.');
      return;
    }
    setVoiding(true);
    try {
      await apiRequest(`/api/accounting/nota-beli/${data.project.id}/${row.invoiceId}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason: voidReason.trim() }),
      });
      setRows((current) =>
        current.map((candidate) =>
          candidate.id === row.id
            ? {
                ...candidate,
                invoiceId: null,
                invoiceNumber: null,
                invoiceDate: null,
                paymentDeadline: null,
                transactionAt: candidate.receivedDate,
              }
            : candidate,
        ),
      );
      setVoidCandidateId(null);
      setVoidReason('');
      toast('success', 'Nota Beli dibatalkan. TTM bebas ditagihkan ulang.');
    } catch (voidFailure) {
      setVoidError(errorMessage(voidFailure));
    } finally {
      setVoiding(false);
    }
  }

  const voidRow = voidCandidateId ? rows.find((row) => row.id === voidCandidateId) : null;
  const activeRow = draft ? rows.find((row) => row.id === draft.candidateId) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/accounting/nota-beli">
          <Button type="button" variant="outline" size="sm">
            <ArrowLeft className="size-4" /> Daftar Proyek
          </Button>
        </Link>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold text-slate-900">{data.project.name}</h1>
          <p className="text-xs text-slate-500">
            {data.project.code} · Data yang akan dijadikan Nota Beli (TTM)
          </p>
        </div>
      </div>

      <Alert tone="info" title="Nota Beli">
        Baris berasal dari TTM DIPOSTING. Nota Beli tersimpan di database; TTM ber-Nota Beli
        AKTIF terkunci dari revisi sampai notanya diubah atau dibatalkan di sini.
      </Alert>

      <Card>
        <CardHeader title="Filter" description="SRS 3.5: No PO, No Inbound, Created Time, Transaction Time, Search." />
        <CardBody>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Field label="No PO">
              <Input value={poNumber} onChange={(e) => { setPoNumber(e.target.value); setPage(1); }} placeholder="Cari nomor PO" />
            </Field>
            <Field label="No Inbound">
              <Input value={receiptNumber} onChange={(e) => { setReceiptNumber(e.target.value); setPage(1); }} placeholder="Cari nomor TTM" />
            </Field>
            <Field label="Created Time — Dari">
              <Input type="date" value={createdFrom} onChange={(e) => { setCreatedFrom(e.target.value); setPage(1); }} />
            </Field>
            <Field label="Created Time — Sampai">
              <Input type="date" value={createdTo} onChange={(e) => { setCreatedTo(e.target.value); setPage(1); }} />
            </Field>
            <Field label="Transaction Time — Dari">
              <Input type="date" value={transactionFrom} onChange={(e) => { setTransactionFrom(e.target.value); setPage(1); }} />
            </Field>
            <Field label="Transaction Time — Sampai">
              <Input type="date" value={transactionTo} onChange={(e) => { setTransactionTo(e.target.value); setPage(1); }} />
            </Field>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <div className="relative min-w-52 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search PO / TTM / supplier / invoice…" className="pl-9" aria-label="Search" />
            </div>
            <Button type="button" variant="outline" onClick={resetFilters}>
              <RotateCcw className="size-4" /> Reset
            </Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Daftar Nota Beli"
          description={`${filtered.length} data · ${PAGE_SIZE} item/halaman`}
        />
        <CardBody className="overflow-x-auto p-0 sm:p-0">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3 font-semibold">Created Time</th>
                <th className="px-4 py-3 font-semibold">Transaction Time</th>
                <th className="px-4 py-3 font-semibold">PO</th>
                <th className="px-4 py-3 font-semibold">Detail</th>
                <th className="px-4 py-3 font-semibold">Invoice Number</th>
                <th className="px-4 py-3 font-semibold">Invoice Date</th>
                <th className="px-4 py-3 font-semibold">Payment Deadline</th>
                <th className="px-4 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada data yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => (
                  <tr key={row.id} className="align-top hover:bg-slate-50">
                    <td className="px-4 py-3 whitespace-nowrap">{formatDateTimeWib(row.createdAt)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDateTimeWib(row.transactionAt)}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{row.poNumber}</p>
                      <p className="text-xs text-slate-500">{row.receiptNumber}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p>PO: {row.poNumber}</p>
                      <p>Supplier: {row.supplierName}</p>
                      <p>Invoice Ke: {row.invoiceKe}</p>
                      <p>Surat Jalan: {row.suratJalan ?? '—'}</p>
                      <p className="text-xs text-slate-500">{row.itemCount} item TTM</p>
                    </td>
                    <td className="px-4 py-3 font-medium">{row.invoiceNumber ?? '—'}</td>
                    <td className="px-4 py-3">{row.invoiceDate ? formatDate(row.invoiceDate) : '—'}</td>
                    <td className="px-4 py-3">{row.paymentDeadline ? formatDate(row.paymentDeadline) : '—'}</td>
                    <td className="px-4 py-3">
                      {!canWrite ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <div className="flex gap-2">
                          <Button type="button" size="sm" variant={row.invoiceNumber ? 'outline' : 'primary'} onClick={() => openDraft(row)}>
                            {row.invoiceNumber ? <Pencil className="size-3.5" /> : <Plus className="size-3.5" />}
                            {row.invoiceNumber ? 'Edit' : 'Input Invoice'}
                          </Button>
                          {row.invoiceId ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => { setVoidError(null); setVoidReason(''); setVoidCandidateId(row.id); }}
                            >
                              Void
                            </Button>
                          ) : null}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3">
            <span className="text-xs text-slate-500">Halaman {safePage} dari {totalPages}</span>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
                <ChevronLeft className="size-4" /> Sebelumnya
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>
                Berikutnya <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </CardBody>
      </Card>

      <Modal
        open={draft !== null}
        onClose={() => setDraft(null)}
        title="Input Nota Beli"
        description={activeRow ? `${activeRow.poNumber} · ${activeRow.receiptNumber}` : undefined}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setDraft(null)} disabled={saving}>Batal</Button>
            <Button type="button" onClick={saveDraft} disabled={saving}>Simpan</Button>
          </>
        }
      >
        {draft ? (
          <div className="space-y-3">
            {formError ? <Alert tone="danger" title="Periksa input">{formError}</Alert> : null}
            <Field label="Invoice Number (manual)" required>
              <Input value={draft.invoiceNumber} onChange={(e) => setDraft({ ...draft, invoiceNumber: e.target.value })} placeholder="cth. INV-SUP-2026-001" autoFocus />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Invoice Date" required>
                <Input type="date" value={draft.invoiceDate} onChange={(e) => setDraft({ ...draft, invoiceDate: e.target.value })} />
              </Field>
              <Field label="Payment Deadline" required>
                <Input type="date" value={draft.paymentDeadline} onChange={(e) => setDraft({ ...draft, paymentDeadline: e.target.value })} />
              </Field>
            </div>
            <p className="text-xs text-slate-500">
              Tanpa Remark — sesuai SRS 3.5 desain baru.
            </p>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={voidCandidateId !== null}
        onClose={() => setVoidCandidateId(null)}
        title="Batalkan Nota Beli"
        description={voidRow ? `${voidRow.invoiceNumber ?? ''} · ${voidRow.receiptNumber}` : undefined}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setVoidCandidateId(null)} disabled={voiding}>Kembali</Button>
            <Button type="button" variant="danger" onClick={confirmVoid} disabled={voiding}>Batalkan Nota</Button>
          </>
        }
      >
        <div className="space-y-3">
          {voidError ? <Alert tone="danger" title="Gagal membatalkan">{voidError}</Alert> : null}
          <Field label="Alasan pembatalan" required>
            <Textarea value={voidReason} onChange={(e) => setVoidReason(e.target.value)} placeholder="cth. Nomor invoice salah input" autoFocus />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
