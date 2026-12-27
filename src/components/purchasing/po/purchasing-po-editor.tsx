'use client';

import { CheckCircle2, FilePlus2, Plus, Save, Send, Trash2, XCircle } from 'lucide-react';
import { useState } from 'react';

import { SupplierPickerModal } from '@/components/projects/supplier-picker-modal';
import { PrintButton } from '@/components/print/print-button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import {
  calculatePurchasingHeaderTotals,
  calculatePurchasingLine,
  calculatePurchasingTotal,
} from '@/core/engine/purchasingPo';
import { sanitizeDecimalInput } from '@/lib/decimal-input';
import type { PurchasingPoDTO, PurchasingProjectOptionDTO } from '@/lib/dto';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/format';
import {
  newDraftLine,
  type PurchasingPoDraft,
  type PurchasingPoDraftLine,
} from './purchasing-po-draft';
import { PURCHASING_STATUS_LABELS } from './purchasing-po-list';

const CELL_INPUT =
  'h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500';

const STATUS_TONE: Record<PurchasingPoDTO['status'], 'neutral' | 'info' | 'success' | 'danger'> = {
  DRAFT: 'neutral',
  DIAJUKAN: 'info',
  DISETUJUI: 'success',
  DITOLAK: 'danger',
};

export function PurchasingPoEditor({
  draft,
  detail,
  mode,
  role,
  projectOptions,
  saving,
  onChange,
  onLineChange,
  onDeleteLine,
  onAddFromFpb,
  onSave,
  onSubmit,
  onApprove,
  onReject,
  onResetDraft,
  onDelete,
  onCancel,
}: {
  draft: PurchasingPoDraft;
  detail: PurchasingPoDTO | null;
  mode: 'CREATE' | 'UPDATE';
  role: string;
  projectOptions: readonly PurchasingProjectOptionDTO[];
  saving: boolean;
  onChange: (patch: Partial<PurchasingPoDraft>) => void;
  onLineChange: (key: string, patch: Partial<PurchasingPoDraftLine>) => void;
  onDeleteLine: (key: string) => void;
  onAddFromFpb: () => void;
  onSave: () => void;
  onSubmit: () => void;
  onApprove: () => void;
  onReject: (reason: string) => void;
  onResetDraft?: (reason: string) => void;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const [supplierPickerOpen, setSupplierPickerOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const locked =
    detail?.status === 'DISETUJUI' || Boolean(detail?.linkedF2mItemId) || role === 'DIREKSI';
  const canManage = role === 'ADMIN' || role === 'PURCHASING';
  const canDecide = role === 'DIREKSI';
  const subtotal = calculatePurchasingTotal(draft.lines);
  const headerTotals = calculatePurchasingHeaderTotals({
    subtotal,
    discounts: [
      { type: draft.disc1Type, value: draft.disc1Value },
      { type: draft.disc2Type, value: draft.disc2Value },
      { type: draft.disc3Type, value: draft.disc3Value },
    ],
    taxMode: draft.taxMode,
    taxPercent: draft.taxPercent,
  });

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {mode === 'CREATE' ? 'PO Baru' : detail?.poNumber ?? 'Purchase Order'}
            <Badge tone={mode === 'CREATE' ? 'success' : 'info'}>{mode}</Badge>
            {detail ? (
              <Badge tone={STATUS_TONE[detail.status]}>
                {PURCHASING_STATUS_LABELS[detail.status]}
              </Badge>
            ) : null}
            {detail?.linkedF2mItemId ? <Badge tone="success">Tertaut F2M</Badge> : null}
          </span>
        }
        description={
          detail
            ? `Dibuat ${formatDateTime(detail.createdAt)} • Total ${formatCurrency(detail.totalAmount)}`
            : 'Nomor PO dibuat otomatis oleh server saat disimpan.'
        }
      />
      <CardBody className="space-y-4">
        {detail ? (
          <div className="flex justify-end">
            <PrintButton href={`/print/po/${detail.id}`} />
          </div>
        ) : null}
        {detail?.status === 'DITOLAK' ? (
          <Alert tone="danger" title="PO ditolak Direksi">
            {detail.rejectedReason || 'Alasan penolakan tidak dicatat.'} Perbaiki PO lalu ajukan ulang.
          </Alert>
        ) : null}
        {detail?.linkedF2mItemId ? (
          <Alert tone="success" title="PO sudah tertaut ke item PO F2M">
            Data header dan nilai PO terkunci; perubahan hanya pada MOS dan termin di modul proyek.
          </Alert>
        ) : null}

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Field label="Proyek" required className="xl:col-span-2">
            <Select
              value={draft.projectId}
              disabled={locked || mode === 'UPDATE'}
              onChange={(event) => onChange({ projectId: event.target.value })}
            >
              <option value="">Pilih proyek</option>
              {projectOptions.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} — {project.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Jenis PO" required>
            <Select
              value={draft.poType}
              disabled={locked}
              onChange={(event) =>
                onChange({ poType: event.target.value as PurchasingPoDraft['poType'] })
              }
            >
              <option value="PROJECT">PO Project (FPB Utama + Bantu)</option>
              <option value="NON_PROJECT">PO Non Project (FPB Non Project)</option>
            </Select>
          </Field>
          <Field label="PO Date" required>
            <Input
              type="date"
              value={draft.poDate}
              disabled={locked}
              onChange={(event) => onChange({ poDate: event.target.value })}
            />
          </Field>
          <Field label="Supplier" required className="md:col-span-2">
            <div className="flex gap-2">
              <Input
                value={draft.supplierName}
                readOnly
                placeholder="Pilih supplier dari Master Data"
                className="bg-slate-50"
              />
              <Button
                variant="outline"
                type="button"
                onClick={() => setSupplierPickerOpen(true)}
                disabled={locked}
              >
                {draft.supplierName ? 'Ganti' : 'Pilih'}
              </Button>
            </div>
          </Field>
          <Field label="Brand" required>
            <Input
              value={draft.brand}
              disabled={locked}
              onChange={(event) => onChange({ brand: event.target.value })}
            />
          </Field>
          <Field label="Catatan">
            <Input
              value={draft.note}
              disabled={locked}
              onChange={(event) => onChange({ note: event.target.value })}
            />
          </Field>
        </div>

        <section className="space-y-3 rounded-lg border border-slate-200 p-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Diskon Header &amp; Pajak
          </h3>

          <div className="grid gap-3 md:grid-cols-3">
            {(
              [
                ['disc1Type', 'disc1Value', 'Diskon Header 1'],
                ['disc2Type', 'disc2Value', 'Diskon Header 2'],
                ['disc3Type', 'disc3Value', 'Diskon Header 3'],
              ] as const
            ).map(([typeKey, valueKey, label]) => (
              <div key={typeKey} className="space-y-1.5 rounded-lg border border-slate-200 p-2.5">
                <p className="text-xs font-semibold text-slate-600">{label}</p>
                <div className="flex gap-2">
                  <Select
                    aria-label={`${label} tipe`}
                    value={draft[typeKey]}
                    disabled={locked}
                    onChange={(event) =>
                      onChange({ [typeKey]: event.target.value } as Partial<PurchasingPoDraft>)
                    }
                  >
                    <option value="PERCENTAGE">PERCENTAGE</option>
                    <option value="AMOUNT">AMOUNT</option>
                  </Select>
                  <Input
                    aria-label={`${label} nilai`}
                    inputMode="decimal"
                    value={draft[valueKey]}
                    disabled={locked}
                    onChange={(event) =>
                      onChange({
                        [valueKey]: sanitizeDecimalInput(event.target.value),
                      } as Partial<PurchasingPoDraft>)
                    }
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <Field label="PO Tax Type">
              <Select
                value={draft.taxMode}
                disabled={locked}
                onChange={(event) =>
                  onChange({ taxMode: event.target.value as PurchasingPoDraft['taxMode'] })
                }
              >
                <option value="NON_TAX">Non Tax</option>
                <option value="TAXABLE">Taxable</option>
                <option value="INCLUDE_TAX">Include Tax</option>
              </Select>
            </Field>
            <Field label="Tax (%) • PPN">
              <Select
                value={draft.taxPercent}
                disabled={locked}
                onChange={(event) => onChange({ taxPercent: event.target.value })}
              >
                {[...new Set(['10', '11', '12', draft.taxPercent])].map((percent) => (
                  <option key={percent} value={percent}>
                    {percent}%
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ['Subtotal', headerTotals.subtotal, 'text-slate-900'],
              ['Diskon Header', headerTotals.discountAmount, 'text-rose-700'],
              ['Dasar Pajak', headerTotals.taxableBase, 'text-slate-900'],
              ['Pajak (PPN)', headerTotals.taxAmount, 'text-amber-700'],
              ['Grand Total', headerTotals.totalAmount, 'text-emerald-700'],
            ].map(([label, value, tone]) => (
              <div key={String(label)} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {String(label)}
                </p>
                <p className={`num text-xs font-bold ${String(tone)}`}>
                  {formatCurrency((value as { toFixed: (digits: number) => string }).toFixed(2))}
                </p>
              </div>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Detail Material
          </h3>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              leadingIcon={<Plus className="size-4" />}
              onClick={() => {
                onChange({ lines: [...draft.lines, newDraftLine()] });
              }}
              disabled={locked}
            >
              Tambah Baris
            </Button>
            <Button
              size="sm"
              variant="outline"
              leadingIcon={<FilePlus2 className="size-4" />}
              onClick={onAddFromFpb}
              disabled={locked || !draft.projectId}
            >
              Add From FPB
            </Button>
          </div>
        </div>

        <div className="max-h-[480px] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[1280px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
              <tr>
                <th scope="col" className="w-10 px-2 py-2 text-center font-semibold">No.</th>
                <th scope="col" className="min-w-[180px] px-2 py-2 font-semibold">Material</th>
                <th scope="col" className="min-w-[140px] px-2 py-2 font-semibold">Spesifikasi</th>
                <th scope="col" className="w-20 px-2 py-2 text-right font-semibold">Qty</th>
                <th scope="col" className="w-16 px-2 py-2 font-semibold">Unit</th>
                <th scope="col" className="w-28 px-2 py-2 text-right font-semibold">Harga</th>
                <th scope="col" className="w-28 px-2 py-2 text-right font-semibold">Diskon</th>
                <th scope="col" className="w-32 px-2 py-2 text-right font-semibold">Total</th>
                <th scope="col" className="w-28 px-2 py-2 text-right font-semibold">Harga Budget</th>
                <th scope="col" className="min-w-[150px] px-2 py-2 font-semibold">Peringatan</th>
                <th scope="col" className="w-12 px-2 py-2 text-center font-semibold">Hapus</th>
              </tr>
            </thead>
            <tbody>
              {draft.lines.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-3 py-8 text-center text-sm text-slate-500">
                    Belum ada material.
                  </td>
                </tr>
              ) : (
                draft.lines.map((line, index) => {
                  const totals = calculatePurchasingLine({
                    qty: line.qty,
                    unitPrice: line.unitPrice,
                    discountAmount: line.discountAmount,
                    budgetUnitPrice: line.budgetUnitPrice,
                    budgetKind: line.budgetKind,
                  });
                  const qtyOverFpb =
                    line.fpbRemaining !== null && Number(line.qty) > Number(line.fpbRemaining);

                  return (
                    <tr key={line.key} className="border-t border-slate-100 align-middle">
                      <td className="px-2 py-1.5 text-center font-semibold text-slate-600">
                        {index + 1}
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Material baris ${index + 1}`}
                          className={CELL_INPUT}
                          value={line.materialName}
                          disabled={locked}
                          onChange={(event) =>
                            onLineChange(line.key, { materialName: event.target.value })
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Spesifikasi baris ${index + 1}`}
                          className={CELL_INPUT}
                          value={line.specification}
                          disabled={locked}
                          onChange={(event) =>
                            onLineChange(line.key, { specification: event.target.value })
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Qty baris ${index + 1}`}
                          inputMode="decimal"
                          className={`${CELL_INPUT} text-right ${
                            qtyOverFpb ? 'border-rose-400 bg-rose-50' : ''
                          }`}
                          value={line.qty}
                          disabled={locked}
                          onChange={(event) =>
                            onLineChange(line.key, { qty: sanitizeDecimalInput(event.target.value) })
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Unit baris ${index + 1}`}
                          className={CELL_INPUT}
                          value={line.uom}
                          disabled={locked}
                          onChange={(event) => onLineChange(line.key, { uom: event.target.value })}
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Harga baris ${index + 1}`}
                          inputMode="decimal"
                          className={`${CELL_INPUT} text-right ${
                            totals.budgetWarning === 'PRICE_OVER_BUDGET'
                              ? 'border-rose-400 bg-rose-50'
                              : ''
                          }`}
                          value={line.unitPrice}
                          disabled={locked}
                          onChange={(event) =>
                            onLineChange(line.key, {
                              unitPrice: sanitizeDecimalInput(event.target.value),
                            })
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Diskon baris ${index + 1}`}
                          inputMode="decimal"
                          className={`${CELL_INPUT} text-right`}
                          value={line.discountAmount}
                          disabled={locked}
                          onChange={(event) =>
                            onLineChange(line.key, {
                              discountAmount: sanitizeDecimalInput(event.target.value),
                            })
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-slate-900">
                        {formatCurrency(totals.lineTotal.toFixed(2))}
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Harga budget baris ${index + 1}`}
                          inputMode="decimal"
                          className={`${CELL_INPUT} text-right`}
                          value={line.budgetUnitPrice ?? ''}
                          disabled={locked}
                          onChange={(event) =>
                            onLineChange(line.key, {
                              budgetUnitPrice: sanitizeDecimalInput(event.target.value) || null,
                            })
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <span className="flex flex-wrap gap-1">
                          {totals.budgetWarning === 'PRICE_OVER_BUDGET' ? (
                            <Badge tone="danger">Harga &gt; budget</Badge>
                          ) : null}
                          {totals.budgetWarning === 'QTY_OVERBUDGET' ? (
                            <Badge tone="warning">Qty overbudget</Badge>
                          ) : null}
                          {qtyOverFpb ? <Badge tone="danger">Qty &gt; sisa FPB</Badge> : null}
                          {!totals.budgetWarning && !qtyOverFpb ? (
                            <span className="text-slate-400">—</span>
                          ) : null}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Hapus baris ${index + 1}`}
                          leadingIcon={<Trash2 className="size-3.5" />}
                          onClick={() => onDeleteLine(line.key)}
                          disabled={locked}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <span className="text-sm text-slate-600">
            Grand Total PO:{' '}
            <span className="num text-base font-bold text-slate-900">
              {formatCurrency(headerTotals.totalAmount.toFixed(2))}
            </span>
            <span className="ml-2 text-xs text-slate-500">
              (subtotal {formatCurrency(headerTotals.subtotal.toFixed(2))})
            </span>
          </span>
          <span className="text-xs text-slate-500">
            {draft.lines.length} baris material • {draft.poType === 'PROJECT' ? 'Project' : 'Non Project'}
          </span>
        </div>

        {canDecide && detail?.status === 'DIAJUKAN' ? (
          <Field label="Alasan penolakan" hint="Wajib diisi bila menolak PO; revisi dilakukan pada PO yang sama.">
            <Input
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder="Contoh: harga supplier belum sesuai penawaran"
            />
          </Field>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
          {canManage ? (
            <Button
              leadingIcon={<Save className="size-4" />}
              onClick={onSave}
              loading={saving}
              disabled={locked}
            >
              Simpan
            </Button>
          ) : null}
          {canManage ? (
            <Button
              variant="secondary"
              leadingIcon={<Send className="size-4" />}
              onClick={onSubmit}
              loading={saving}
              disabled={locked || detail?.status === 'DIAJUKAN'}
            >
              Ajukan
            </Button>
          ) : null}
          {canDecide ? (
            <>
              <Button
                variant="success"
                leadingIcon={<CheckCircle2 className="size-4" />}
                onClick={onApprove}
                loading={saving}
                disabled={detail?.status !== 'DIAJUKAN'}
              >
                Setujui
              </Button>
              <Button
                variant="danger"
                leadingIcon={<XCircle className="size-4" />}
                onClick={() => onReject(rejectReason)}
                loading={saving}
                disabled={detail?.status !== 'DIAJUKAN' || !rejectReason.trim()}
              >
                Tolak
              </Button>
            </>
          ) : null}
          {role === 'ADMIN' && detail?.status === 'DISETUJUI' && onResetDraft ? (
            <Button
              variant="secondary"
              onClick={() => {
                const reason = window.prompt('Alasan pengembalian PO ke draft oleh ADMIN (wajib):');
                if (reason?.trim()) onResetDraft(reason.trim());
              }}
              loading={saving}
              disabled={saving}
            >
              Kembalikan ke Draft (Admin)
            </Button>
          ) : null}
          <Button variant="outline" onClick={onCancel} disabled={saving}>
            Batal
          </Button>
          {canManage ? (
            <Button
              variant="danger"
              leadingIcon={<Trash2 className="size-4" />}
              onClick={onDelete}
              disabled={saving || locked}
              className="ml-auto"
            >
              Hapus
            </Button>
          ) : null}
        </div>

        {detail ? (
          <p className="text-xs text-slate-500">
            Terakhir diperbarui {formatDateTime(detail.updatedAt)} • PO Date{' '}
            {formatDate(detail.poDate)}
          </p>
        ) : null}
      </CardBody>

      <SupplierPickerModal
        open={supplierPickerOpen}
        currentSupplierName={draft.supplierName}
        onSelect={(name) => {
          onChange({ supplierName: name });
          setSupplierPickerOpen(false);
        }}
        onClear={() => {
          onChange({ supplierName: '' });
          setSupplierPickerOpen(false);
        }}
        onClose={() => setSupplierPickerOpen(false)}
      />
    </Card>
  );
}
