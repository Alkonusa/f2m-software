'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { apiRequest, errorMessage } from '@/lib/api';
import type { PaymentTermDTO, PurchaseOrderDTO } from '@/lib/dto';
import {
  PO_PAYMENT_METHOD_LABELS,
  PO_PAYMENT_TERM_STATUS_LABELS,
} from '@/lib/roles';

type DraftBasis = 'PERCENT' | 'AMOUNT';
type DraftMethod = 'TRANSFER' | 'GIRO' | 'CASH';

interface DraftTerm {
  key: string;
  id?: string;
  label: string;
  basis: DraftBasis;
  value: string;
  plannedDate: string;
  paymentMethod: DraftMethod;
  notes: string;
  status?: string;
}

function sanitizeDecimalInput(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return '';
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(trimmed)) {
    return trimmed.replace(/\./g, '').replace(',', '.');
  }
  if (/^\d+,\d+$/.test(trimmed)) {
    return trimmed.replace(',', '.');
  }
  return trimmed.replace(/,/g, '');
}

function toDraft(term: PaymentTermDTO): DraftTerm {
  const usePercent = term.percentage !== null;

  return {
    key: term.id,
    id: term.id,
    label: term.label,
    basis: usePercent ? 'PERCENT' : 'AMOUNT',
    value: usePercent ? term.percentage ?? '' : term.amount,
    plannedDate: term.plannedDate ?? '',
    paymentMethod:
      term.paymentMethod === 'GIRO'
        ? 'GIRO'
        : term.paymentMethod === 'CASH'
          ? 'CASH'
          : 'TRANSFER',
    notes: term.notes ?? '',
    status: term.status,
  };
}

function newKey(): string {
  return `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function newDraftTerm(overrides: Partial<DraftTerm> = {}): DraftTerm {
  return {
    key: newKey(),
    label: '',
    basis: 'PERCENT',
    value: '',
    plannedDate: '',
    paymentMethod: 'TRANSFER',
    notes: '',
    ...overrides,
  };
}

/**
 * Editor termin pembayaran fleksibel satu PO (khusus ADMIN/PURCHASING).
 *
 * Status pembayaran/giro (`BELUM_BAYAR`, `GIRO_BEREDAR`, `LUNAS`) tidak diubah
 * dari editor ini; status dikelola KEUANGAN/ADMIN lewat halaman Semua PO.
 */
export function PoPaymentTermsEditor({
  projectId,
  purchaseOrder,
  onSaved,
}: {
  projectId: string;
  purchaseOrder: PurchaseOrderDTO;
  onSaved?: (message: string) => void;
}) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<DraftTerm[]>(() =>
    purchaseOrder.paymentTerms.map(toDraft),
  );
  const [saving, setSaving] = useState(false);
  const [installmentCount, setInstallmentCount] = useState(2);
  const [error, setError] = useState<string | null>(null);

  const busy = saving;

  const dpPercentage = (() => {
    const dp = Number(purchaseOrder.dpPercentage);
    return Number.isFinite(dp) && dp > 0 && dp < 100 ? dp : 0;
  })();

  /** Termin awal: DP + sisa; tanggal bayar diisi manual oleh Purchasing. */
  const activateTerms = () => {
    const remainder = Math.round((100 - dpPercentage) * 100) / 100;

    setError(null);
    setDrafts(
      dpPercentage > 0
        ? [
            newDraftTerm({
              label: 'DP',
              basis: 'PERCENT',
              value: String(dpPercentage),
            }),
            newDraftTerm({
              label: 'Pelunasan',
              basis: 'PERCENT',
              value: String(remainder),
            }),
          ]
        : [
            newDraftTerm({
              label: 'Pelunasan',
              basis: 'PERCENT',
              value: '100',
            }),
          ],
    );
  };

  /**
   * Bagi sisa (setelah DP) menjadi N termin merata. Persentase dibulatkan
   * 2 desimal dan selisihnya diserap termin terakhir. Tanggal bayar diisi
   * manual oleh Purchasing.
   */
  const distributeRemainder = () => {
    const count = installmentCount;
    const remainder = Math.round((100 - dpPercentage) * 100) / 100;
    const base = Math.floor((remainder / count) * 100) / 100;
    const last = Math.round((remainder - base * (count - 1)) * 100) / 100;

    const dpRow =
      dpPercentage > 0
        ? newDraftTerm({
            label: 'DP',
            basis: 'PERCENT',
            value: String(dpPercentage),
          })
        : null;

    const rows = Array.from({ length: count }, (_, index) => {
      const isLast = index === count - 1;

      return newDraftTerm({
        label: count === 1 ? 'Pelunasan' : `Termin ${index + 1}`,
        basis: 'PERCENT',
        value: String(isLast ? last : base),
      });
    });

    setError(null);
    setDrafts(dpRow ? [dpRow, ...rows] : rows);
  };

  const updateDraft = (key: string, patch: Partial<DraftTerm>) => {
    setDrafts((current) =>
      current.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)),
    );
  };

  const removeDraft = (key: string) => {
    setDrafts((current) =>
      current.length <= 1
        ? current
        : current.filter((draft) => draft.key !== key),
    );
  };

  const saveTerms = async () => {
    if (busy) {
      return;
    }

    if (drafts.length === 0) {
      setError('Minimal satu termin pembayaran wajib ada pada setiap PO.');
      return;
    }

    for (let index = 0; index < drafts.length; index += 1) {
      const draft = drafts[index];
      const value = sanitizeDecimalInput(draft.value);

      if (!draft.label.trim()) {
        setError(`Label termin baris ${index + 1} wajib diisi.`);
        return;
      }

      if (!value || Number.isNaN(Number(value)) || Number(value) <= 0) {
        setError(`Nilai termin "${draft.label.trim()}" harus berupa angka lebih besar dari 0.`);
        return;
      }
    }

    const terms = drafts.map((draft, index) => {
      const value = sanitizeDecimalInput(draft.value);

      return {
        ...(draft.id ? { id: draft.id } : {}),
        label: draft.label.trim(),
        sortOrder: index,
        ...(draft.basis === 'PERCENT'
          ? { percentage: value }
          : { amount: value }),
        plannedDate: draft.plannedDate || null,
        paymentMethod: draft.paymentMethod,
        notes: draft.notes.trim() || null,
      };
    });

    setError(null);
    setSaving(true);

    try {
      const result = await apiRequest<{ terms: PaymentTermDTO[] }>(
        `/api/projects/${projectId}/procurement/${purchaseOrder.id}/terms`,
        {
          method: 'PUT',
          body: JSON.stringify({ terms }),
        },
      );

      setDrafts(result.terms.map(toDraft));
      onSaved?.('Termin pembayaran fleksibel berhasil disimpan.');
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">Termin Pembayaran Fleksibel</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
            Tentukan 1 atau lebih termin (DP, Pelunasan, CBD, Termin 1, dst.) beserta
            tanggal rencana bayar. Tanggal inilah yang menjadi Cash Out di matriks arus
            kas. Total nominal direkonsiliasi otomatis agar sama dengan nilai PO (CQ = 0).
          </p>
        </div>
        <Badge tone={drafts.length > 0 ? 'violet' : 'neutral'}>
          {drafts.length > 0 ? `${drafts.length} termin` : 'Belum ada termin'}
        </Badge>
      </div>

      {error ? (
        <Alert tone="danger" title="Gagal menyimpan termin">
          {error}
        </Alert>
      ) : null}

      {drafts.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-center">
          <p className="text-xs text-slate-600">
            PO ini belum memiliki termin pembayaran. Setiap PO wajib memiliki minimal
            satu termin sebagai sumber Cash Out.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-2"
            onClick={activateTerms}
            disabled={busy}
            leadingIcon={<Plus aria-hidden className="size-4" />}
          >
            Tambah Termin Pertama
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {drafts.map((draft, index) => (
            <div
              key={draft.key}
              className="space-y-2 rounded-lg border border-slate-200 bg-white p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Termin {index + 1}
                  </span>
                  {draft.status ? (
                    <Badge
                      tone={
                        draft.status === 'LUNAS'
                          ? 'success'
                          : draft.status === 'GIRO_BEREDAR'
                            ? 'info'
                            : 'neutral'
                      }
                    >
                      {PO_PAYMENT_TERM_STATUS_LABELS[draft.status] ?? draft.status}
                    </Badge>
                  ) : (
                    <Badge tone="neutral">Belum Bayar</Badge>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-rose-700 hover:bg-rose-50"
                  onClick={() => removeDraft(draft.key)}
                  disabled={busy || drafts.length <= 1}
                  title={
                    drafts.length <= 1
                      ? "Minimal satu termin harus tetap ada."
                      : undefined
                  }
                  leadingIcon={<Trash2 aria-hidden className="size-4" />}
                >
                  Hapus Baris
                </Button>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                <Field label="Label Termin" required className="lg:col-span-2">
                  <Input
                    value={draft.label}
                    onChange={(event) =>
                      updateDraft(draft.key, { label: event.target.value })
                    }
                    placeholder="DP / Pelunasan Produksi / On Site"
                    disabled={busy}
                  />
                </Field>
                <Field label="Dasar">
                  <Select
                    value={draft.basis}
                    onChange={(event) =>
                      updateDraft(draft.key, {
                        basis: event.target.value as DraftBasis,
                        value: '',
                      })
                    }
                    disabled={busy}
                  >
                    <option value="PERCENT">Persentase (%)</option>
                    <option value="AMOUNT">Nominal (Rp)</option>
                  </Select>
                </Field>
                <Field label={draft.basis === 'PERCENT' ? 'Persentase (%)' : 'Nominal (Rp)'} required>
                  <Input
                    value={draft.value}
                    onChange={(event) =>
                      updateDraft(draft.key, { value: event.target.value })
                    }
                    inputMode="decimal"
                    placeholder={draft.basis === 'PERCENT' ? '30' : '3000000'}
                    disabled={busy}
                  />
                </Field>
                <Field label="Metode">
                  <Select
                    value={draft.paymentMethod}
                    onChange={(event) =>
                      updateDraft(draft.key, {
                        paymentMethod: event.target.value as DraftMethod,
                      })
                    }
                    disabled={busy}
                  >
                    <option value="TRANSFER">Transfer</option>
                    <option value="GIRO">Giro</option>
                    <option value="CASH">Tunai</option>
                  </Select>
                </Field>
                <Field
                  label="Rencana Bayar"
                  hint="Tanggal ini yang dipakai sebagai Cash Out. Isi agar masuk matriks."
                  className="lg:col-span-2"
                >
                  <Input
                    type="date"
                    value={draft.plannedDate}
                    onChange={(event) =>
                      updateDraft(draft.key, { plannedDate: event.target.value })
                    }
                    disabled={busy}
                  />
                </Field>
                <Field label="Catatan" className="sm:col-span-2 lg:col-span-3">
                  <Input
                    value={draft.notes}
                    onChange={(event) =>
                      updateDraft(draft.key, { notes: event.target.value })
                    }
                    placeholder="Opsional"
                    disabled={busy}
                  />
                </Field>
              </div>
              {draft.status === 'LUNAS' ? (
                <p className="text-xs text-slate-600">
                  Termin sudah <strong>Lunas</strong>. Status, nomor giro, dan tanggal bayar
                  dikelola KEUANGAN/ADMIN melalui halaman Semua PO; termin lunas pada periode
                  tertutup (Snapshot) tidak dapat diubah.
                </p>
              ) : null}
            </div>
          ))}

          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-slate-300 bg-white p-2.5">
            <Field label="Bagi sisa menjadi" className="w-32">
              <Select
                value={String(installmentCount)}
                onChange={(event) => setInstallmentCount(Number(event.target.value))}
                disabled={busy}
              >
                {Array.from({ length: 9 }, (_, index) => index + 2).map((count) => (
                  <option key={count} value={count}>
                    {count} termin
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="button" size="sm" variant="outline" onClick={distributeRemainder} disabled={busy}>
              Bagi Rata
            </Button>
            <p className="min-w-0 flex-1 text-xs text-slate-500">
              Sisa setelah DP dibagi merata. Tanggal bayar setiap baris tetap diisi manual.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setDrafts((current) => [...current, newDraftTerm()])}
              disabled={busy || drafts.length >= 20}
              leadingIcon={<Plus aria-hidden className="size-4" />}
            >
              Tambah Termin
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void saveTerms()}
              loading={saving}
            >
              Simpan Termin
            </Button>
          </div>
          <p className="text-xs text-slate-500">
            Metode yang tersedia: {Object.values(PO_PAYMENT_METHOD_LABELS).join(', ')}. Perubahan
            status pembayaran dilakukan KEUANGAN/ADMIN di menu Finance → Semua PO.
          </p>
        </div>
      )}
    </div>
  );
}
