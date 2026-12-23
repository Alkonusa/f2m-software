'use client';

import {
  CheckCircle2,
  FilePlus2,
  Save,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { InputHTMLAttributes, ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import type { PoSummary } from '@/core/engine/poTotals';
import { sanitizeDecimalInput } from '@/lib/decimal-input';
import { formatCurrency, formatDateTime } from '@/lib/format';
import {
  PO_PAY_TYPE_LABELS,
  PO_PREVIEW_STATUS_LABELS,
  PO_PREVIEW_STATUS_ORDER,
  PO_TAX_MODE_LABELS,
  PO_TYPE_LABELS,
  type PoPreviewHeader,
  type PoPreviewMode,
} from './po-types';

const PROJECT_OPTIONS = [
  {
    code: 'CTR',
    name: 'Pekerjaan MEP Electrical & Power House Cimory Cisarua',
  },
  { code: 'SBY', name: 'Gudang & Workshop Surabaya' },
  { code: 'GSO', name: 'Proyek GSO Jakarta' },
] as const;

const SUPPLIER_OPTIONS = [
  'PT Sinar Elektrik Nusantara',
  'CV Cahaya Mandiri',
  'PT Global Kabel',
  'PT Karya Panel Indonesia',
];

function CheckField({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:cursor-not-allowed"
      />
      {label}
    </label>
  );
}

function DecimalInput({
  value,
  onValueChange,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onValueChange: (value: string) => void;
}) {
  return (
    <Input
      {...props}
      inputMode="decimal"
      value={value}
      onChange={(event) => onValueChange(sanitizeDecimalInput(event.target.value))}
    />
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">{children}</h3>
  );
}

function ValueTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: ReactNode;
  tone?: 'default' | 'negative' | 'positive';
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p
        className={[
          'num mt-0.5 text-sm font-semibold',
          tone === 'negative'
            ? 'text-rose-700'
            : tone === 'positive'
              ? 'text-emerald-700'
              : 'text-slate-900',
        ].join(' ')}
      >
        {value}
      </p>
    </div>
  );
}

export function POHeaderForm({
  draft,
  mode,
  readOnly,
  summary,
  onChange,
  onSave,
  onSubmitRevision,
  onApprove,
  onCancel,
  onDelete,
  onAddFromFpb,
}: {
  draft: PoPreviewHeader;
  mode: PoPreviewMode;
  readOnly: boolean;
  summary: PoSummary;
  onChange: (patch: Partial<PoPreviewHeader>) => void;
  onSave: () => void;
  onSubmitRevision: () => void;
  onApprove: () => void;
  onCancel: () => void;
  onDelete: () => void;
  onAddFromFpb: () => void;
}) {
  const disabled = readOnly;
  const readOnlyTitle = readOnly ? 'Mode baca-saja untuk DIREKSI' : undefined;

  const handleProjectChange = (code: string) => {
    const project = PROJECT_OPTIONS.find((option) => option.code === code);
    onChange({ projectCode: code, projectName: project?.name ?? '' });
  };

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            Form Purchase Order
            <Badge tone={mode === 'CREATE' ? 'success' : 'info'}>{mode}</Badge>
            {draft.revision ? <Badge tone="warning">Revisi</Badge> : null}
          </span>
        }
        description={`No. ID: ${draft.id} • Terakhir diperbarui ${formatDateTime(draft.lastUpdatedAt)} oleh ${draft.lastUpdatedBy}`}
      />
      <CardBody className="space-y-5">
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionTitle>Identitas &amp; Tipe PO</SectionTitle>
            <div className="flex flex-wrap items-center gap-3">
              <CheckField
                label="Kerja Tambah"
                checked={draft.kerjaTambah ?? false}
                onChange={(value) => onChange({ kerjaTambah: value })}
                disabled={disabled}
              />
              <CheckField
                label="PO GSO"
                checked={draft.poType === 'GSO'}
                onChange={(value) => onChange({ poType: value ? 'GSO' : 'PROJECT' })}
                disabled={disabled}
              />
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Field label="PO Type">
              <div className="flex items-center gap-2">
                <Select
                  value={draft.poType}
                  disabled={disabled}
                  onChange={(event) =>
                    onChange({ poType: event.target.value as PoPreviewHeader['poType'] })
                  }
                >
                  {Object.entries(PO_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
                <Badge tone="indigo">{draft.poType}</Badge>
              </div>
            </Field>
            <Field label="Rev.">
              <Input
                value={draft.revision ? 'Y' : 'N'}
                readOnly
                className="bg-slate-100"
              />
            </Field>
            <Field label="Project ID" className="xl:col-span-2">
              <Select
                value={draft.projectCode}
                disabled={disabled}
                onChange={(event) => handleProjectChange(event.target.value)}
              >
                {PROJECT_OPTIONS.map((project) => (
                  <option key={project.code} value={project.code}>
                    {project.code} — {project.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Deskripsi Proyek" className="md:col-span-2 xl:col-span-4">
              <Input
                value={draft.projectName}
                disabled={disabled}
                onChange={(event) => onChange({ projectName: event.target.value })}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Flag dokumen
            </span>
            <CheckField
              label="YDA"
              checked={draft.flagYda ?? false}
              onChange={(value) => onChange({ flagYda: value })}
              disabled={disabled}
            />
            <CheckField
              label="GN1"
              checked={draft.flagGn1 ?? false}
              onChange={(value) => onChange({ flagGn1: value })}
              disabled={disabled}
            />
            <CheckField
              label="DASA"
              checked={draft.flagDasa ?? false}
              onChange={(value) => onChange({ flagDasa: value })}
              disabled={disabled}
            />
          </div>
        </section>

        <section className="space-y-3">
          <SectionTitle>Dokumen PO</SectionTitle>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Field label="PO No" required>
              <Input
                value={draft.poNumber}
                disabled={disabled}
                placeholder="PO/2026/12/001"
                onChange={(event) => onChange({ poNumber: event.target.value })}
              />
            </Field>
            <Field label="PO Date">
              <Input
                type="date"
                value={draft.poDate}
                disabled={disabled}
                onChange={(event) => onChange({ poDate: event.target.value })}
              />
            </Field>
            <Field label="PO Ref">
              <Input
                value={draft.poRef}
                disabled={disabled}
                onChange={(event) => onChange({ poRef: event.target.value })}
              />
            </Field>
            <Field label="Pay Type">
              <Select
                value={draft.payType}
                disabled={disabled}
                onChange={(event) =>
                  onChange({ payType: event.target.value as PoPreviewHeader['payType'] })
                }
              >
                {Object.entries(PO_PAY_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Send Date">
              <Input
                type="date"
                value={draft.sendDate}
                disabled={disabled}
                onChange={(event) => onChange({ sendDate: event.target.value })}
              />
            </Field>
            <Field label="Supplier" required className="md:col-span-2">
              <Input
                list="po-supplier-options"
                value={draft.supplier}
                disabled={disabled}
                placeholder="Pilih supplier dari Master Data"
                onChange={(event) => onChange({ supplier: event.target.value })}
              />
              <datalist id="po-supplier-options">
                {SUPPLIER_OPTIONS.map((supplier) => (
                  <option key={supplier} value={supplier} />
                ))}
              </datalist>
            </Field>
            <Field label="Mata Uang">
              <div className="flex gap-2">
                <Select
                  value={draft.currency}
                  disabled
                  onChange={() => undefined}
                >
                  <option value="IDR">IDR - Rupiah</option>
                </Select>
                <DecimalInput
                  aria-label="Currency rate"
                  value={draft.currencyRate}
                  disabled={disabled}
                  onValueChange={(value) => onChange({ currencyRate: value })}
                />
              </div>
            </Field>
            <Field label="Delivery Address" className="md:col-span-1 xl:col-span-2">
              <Textarea
                value={draft.deliveryAddress}
                disabled={disabled}
                onChange={(event) => onChange({ deliveryAddress: event.target.value })}
              />
            </Field>
            <Field label="Invoice Address" className="md:col-span-1 xl:col-span-2">
              <Textarea
                value={draft.invoiceAddress}
                disabled={disabled}
                onChange={(event) => onChange({ invoiceAddress: event.target.value })}
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              leadingIcon={<FilePlus2 className="size-4" />}
              onClick={onAddFromFpb}
              disabled={disabled}
              title={readOnlyTitle}
            >
              Add From FPB
            </Button>
            <span className="self-center text-xs text-slate-500">
              Menambahkan baris contoh dari FPB terpilih (prototipe).
            </span>
          </div>
        </section>

        <section className="space-y-3">
          <SectionTitle>Diskon Header Bertingkat</SectionTitle>
          <div className="grid gap-3 md:grid-cols-3">
            {(
              [
                ['disc1Type', 'disc1', 'Diskon Header 1'],
                ['disc2Type', 'disc2', 'Diskon Header 2'],
                ['disc3Type', 'disc3', 'Diskon Header 3'],
              ] as const
            ).map(([typeKey, valueKey, label]) => (
              <div key={typeKey} className="rounded-lg border border-slate-200 p-3">
                <p className="mb-2 text-xs font-semibold text-slate-600">{label}</p>
                <div className="flex gap-2">
                  <Select
                    aria-label={`${label} tipe`}
                    value={draft[typeKey]}
                    disabled={disabled}
                    onChange={(event) =>
                      onChange({ [typeKey]: event.target.value } as Partial<PoPreviewHeader>)
                    }
                  >
                    <option value="PERCENTAGE">PERCENTAGE</option>
                    <option value="AMOUNT">AMOUNT</option>
                  </Select>
                  <DecimalInput
                    aria-label={`${label} nilai`}
                    value={draft[valueKey]}
                    disabled={disabled}
                    onValueChange={(value) =>
                      onChange({ [valueKey]: value } as Partial<PoPreviewHeader>)
                    }
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <SectionTitle>Ringkasan Nilai &amp; Pajak</SectionTitle>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <ValueTile label="Purchase Amount" value={formatCurrency(summary.purchaseAmount.toFixed(2))} />
            <Field label="PO Tax Type">
              <Select
                value={draft.taxMode}
                disabled={disabled}
                onChange={(event) =>
                  onChange({ taxMode: event.target.value as PoPreviewHeader['taxMode'] })
                }
              >
                {Object.entries(PO_TAX_MODE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tax Type">
              <Select
                value={draft.taxType}
                disabled={disabled}
                onChange={(event) =>
                  onChange({ taxType: event.target.value as PoPreviewHeader['taxType'] })
                }
              >
                <option value="PPN">PPN</option>
                <option value="PPH">PPH</option>
              </Select>
            </Field>
            <Field label="Tax (%)">
              <DecimalInput
                value={draft.taxPercent}
                disabled={disabled}
                onValueChange={(value) => onChange({ taxPercent: value })}
              />
            </Field>
            <ValueTile label="Disc Detail Amount" value={formatCurrency(summary.lineDiscountTotal.toFixed(2))} />
            <ValueTile label="Disc Amount" value={formatCurrency(summary.headerDiscountAmount.toFixed(2))} />
            <ValueTile
              label="Purchase Amount Net"
              value={formatCurrency(summary.purchaseAmountNet.toFixed(2))}
              tone="positive"
            />
            <ValueTile label="Tax Amount" value={formatCurrency(summary.taxAmount.toFixed(2))} />
            <Field label="Material (%)">
              <DecimalInput
                value={draft.materialPercent}
                disabled={disabled}
                onValueChange={(value) => onChange({ materialPercent: value })}
              />
            </Field>
            <Field label="Status">
              <Select
                value={draft.status}
                disabled={disabled}
                onChange={(event) =>
                  onChange({ status: event.target.value as PoPreviewHeader['status'] })
                }
              >
                {PO_PREVIEW_STATUS_ORDER.map((status) => (
                  <option key={status} value={status}>
                    {PO_PREVIEW_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </section>

        <section className="space-y-3">
          <SectionTitle>Catatan, Aturan Bayar &amp; Revisi</SectionTitle>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Note">
              <Textarea
                value={draft.note}
                disabled={disabled}
                onChange={(event) => onChange({ note: event.target.value })}
              />
            </Field>
            <Field label="Payment Rule">
              <Textarea
                value={draft.paymentRule}
                disabled={disabled}
                onChange={(event) => onChange({ paymentRule: event.target.value })}
              />
            </Field>
            <Field label="Alasan Revisi" hint="Wajib diisi sebelum mengajukan revisi.">
              <Input
                value={draft.revisionReason}
                disabled={disabled}
                onChange={(event) => onChange({ revisionReason: event.target.value })}
              />
            </Field>
            <Field label="Keterangan Revisi">
              <Input
                value={draft.revisionNote}
                disabled={disabled}
                onChange={(event) => onChange({ revisionNote: event.target.value })}
              />
            </Field>
          </div>
          <CheckField
            label="Send This PO to Project Manager to be unlocked"
            checked={draft.sendToProjectManager}
            onChange={(value) => onChange({ sendToProjectManager: value })}
            disabled={disabled}
          />
        </section>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
          <Button
            leadingIcon={<Save className="size-4" />}
            onClick={onSave}
            disabled={disabled}
            title={readOnlyTitle}
          >
            Save
          </Button>
          <Button
            variant="secondary"
            leadingIcon={<Send className="size-4" />}
            onClick={onSubmitRevision}
            disabled={disabled}
            title={readOnlyTitle}
          >
            Ajukan Revisi
          </Button>
          <Button
            variant="success"
            leadingIcon={<CheckCircle2 className="size-4" />}
            onClick={onApprove}
            disabled={disabled}
            title={readOnlyTitle}
          >
            Approve
          </Button>
          <Button
            variant="outline"
            leadingIcon={<XCircle className="size-4" />}
            onClick={onCancel}
            disabled={disabled}
            title={readOnlyTitle}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            leadingIcon={<Trash2 className="size-4" />}
            onClick={onDelete}
            disabled={disabled}
            title={readOnlyTitle}
            className="ml-auto"
          >
            Delete
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
