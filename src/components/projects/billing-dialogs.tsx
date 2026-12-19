'use client';

import Decimal from 'decimal.js';
import { addDays, format } from 'date-fns';
import { useMemo, useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import {
  calculateBillingNettoAmount,
  resolveBillingPeriodContext,
} from '@/core/engine/billingKpi';
import { errorMessage } from '@/lib/api';
import type { ContractBillingDTO } from '@/lib/dto';
import { formatCurrency } from '@/lib/format';

export interface BillingContractOption {
  id: string;
  name: string;
  billingTopDays: number;
  contractValue: string;
  dpPercentage: string;
  retentionPercentage: string;
  /** Kunci periode `YYYY-MM` → delta realisasi periode (%), bukan kumulatif. */
  realizationDeltaByPeriod: Record<string, string | null>;
  /** Kunci periode `YYYY-MM` → total persentase yang sudah ditagih. */
  billedByPeriod: Record<string, string>;
}

export interface BillingPeriodOption {
  key: string;
  year: number;
  month: number;
  label: string;
}

export interface BillingSubmitPayload {
  contractId: string;
  periodYear: number;
  periodMonth: number;
  invoiceNumber: string;
  submittedDate: string;
  dueDate: string | null;
  amountNetto: string;
  billedProgressPct: string;
  notes: string | null;
}

function todayIso(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

/** Tambah hari pada string `YYYY-MM-DD` tanpa pergeseran zona waktu. */
function addDaysToIso(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);

  if (!year || !month || !day) {
    return iso;
  }

  return format(addDays(new Date(year, month - 1, day), days), 'yyyy-MM-dd');
}

export function BillingSubmitDialog({
  open,
  onClose,
  contracts,
  periods,
  canOverride,
  onSubmit,
  loading,
  error,
}: {
  open: boolean;
  onClose: () => void;
  contracts: BillingContractOption[];
  periods: BillingPeriodOption[];
  /** ADMIN boleh melewati batas sisa siap tagih. */
  canOverride: boolean;
  onSubmit: (payload: BillingSubmitPayload) => Promise<void>;
  loading: boolean;
  error: unknown;
}) {
  const firstContract = contracts[0];
  const firstPeriod = periods[0];
  const [contractId, setContractId] = useState(firstContract?.id ?? '');
  const [periodKey, setPeriodKey] = useState(firstPeriod?.key ?? '');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [submittedDate, setSubmittedDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState(
    addDaysToIso(todayIso(), firstContract?.billingTopDays ?? 30),
  );
  const [dueDateTouched, setDueDateTouched] = useState(false);
  const [billedProgressPct, setBilledProgressPct] = useState(
    resolveBillingPeriodContext({
      contractValue: firstContract?.contractValue ?? '0',
      dpPercentage: firstContract?.dpPercentage,
      retentionPercentage: firstContract?.retentionPercentage,
      realizationProgress: firstContract?.realizationDeltaByPeriod[firstPeriod?.key ?? ''],
      billedProgress: firstContract?.billedByPeriod[firstPeriod?.key ?? ''],
    }).remainingProgress.toFixed(2),
  );
  const [notes, setNotes] = useState('');

  const selectedContract = contracts.find((contract) => contract.id === contractId);
  const selectedPeriod = periods.find((period) => period.key === periodKey);

  const context = useMemo(
    () =>
      resolveBillingPeriodContext({
        contractValue: selectedContract?.contractValue ?? '0',
        dpPercentage: selectedContract?.dpPercentage,
        retentionPercentage: selectedContract?.retentionPercentage,
        realizationProgress: selectedContract?.realizationDeltaByPeriod[periodKey],
        billedProgress: selectedContract?.billedByPeriod[periodKey],
      }),
    [selectedContract, periodKey],
  );

  const billedDecimal = useMemo(() => {
    try {
      const parsed = new Decimal(billedProgressPct === '' ? 0 : billedProgressPct);
      return parsed.isFinite() ? parsed : new Decimal(0);
    } catch {
      return new Decimal(0);
    }
  }, [billedProgressPct]);

  const amountNetto = useMemo(() => {
    try {
      return calculateBillingNettoAmount(
        selectedContract?.contractValue ?? '0',
        selectedContract?.dpPercentage,
        selectedContract?.retentionPercentage,
        billedDecimal,
      ).toFixed(2);
    } catch {
      return '0.00';
    }
  }, [selectedContract, billedDecimal]);

  const exceedsRemaining = billedDecimal.gt(context.remainingProgress);
  const blockedByLimit = exceedsRemaining && !canOverride;

  const syncSelection = (nextContractId: string, nextPeriodKey: string) => {
    const nextContract = contracts.find((contract) => contract.id === nextContractId);
    const nextContext = resolveBillingPeriodContext({
      contractValue: nextContract?.contractValue ?? '0',
      dpPercentage: nextContract?.dpPercentage,
      retentionPercentage: nextContract?.retentionPercentage,
      realizationProgress: nextContract?.realizationDeltaByPeriod[nextPeriodKey],
      billedProgress: nextContract?.billedByPeriod[nextPeriodKey],
    });

    setBilledProgressPct(nextContext.remainingProgress.toFixed(2));

    if (!dueDateTouched) {
      setDueDate(addDaysToIso(submittedDate, nextContract?.billingTopDays ?? 30));
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loading || blockedByLimit || !selectedPeriod) {
      return;
    }

    void onSubmit({
      contractId,
      periodYear: selectedPeriod.year,
      periodMonth: selectedPeriod.month,
      invoiceNumber: invoiceNumber.trim(),
      submittedDate,
      dueDate: dueDate === '' ? null : dueDate,
      amountNetto,
      billedProgressPct: billedDecimal.toFixed(2),
      notes: notes.trim() === '' ? null : notes.trim(),
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Ajukan Tagihan"
      description="Persentase default adalah sisa delta realisasi periode; nominal netto dihitung otomatis setelah Pot. DP dan retensi."
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <Alert tone="danger" title="Gagal mengajukan tagihan">
            {errorMessage(error)}
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Kontrak" required>
            <Select
              value={contractId}
              onChange={(event) => {
                const next = event.target.value;
                setContractId(next);
                syncSelection(next, periodKey);
              }}
              required
            >
              {contracts.map((contract) => (
                <option key={contract.id} value={contract.id}>
                  {contract.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Periode Tagihan" required hint="Bulan progres yang ditagih.">
            <Select
              value={periodKey}
              onChange={(event) => {
                const next = event.target.value;
                setPeriodKey(next);
                syncSelection(contractId, next);
              }}
              required
            >
              {periods.map((period) => (
                <option key={period.key} value={period.key}>
                  {period.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div
          className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs sm:grid-cols-3"
          data-testid="billing-period-context"
        >
          <div>
            <p className="font-semibold uppercase tracking-wide text-slate-500">
              Realisasi periode
            </p>
            <p className="num mt-0.5 text-sm font-semibold text-slate-900">
              {context.realizationProgress.toFixed(2)}%
            </p>
          </div>
          <div>
            <p className="font-semibold uppercase tracking-wide text-slate-500">
              Sudah ditagih
            </p>
            <p className="num mt-0.5 text-sm font-semibold text-slate-900">
              {context.billedProgress.toFixed(2)}%
            </p>
          </div>
          <div>
            <p className="font-semibold uppercase tracking-wide text-slate-500">
              Sisa siap tagih
            </p>
            <p className="num mt-0.5 text-sm font-semibold text-emerald-800">
              {context.remainingProgress.toFixed(2)}% •{' '}
              {formatCurrency(context.remainingNetto.toFixed(2))}
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="No. Invoice / BAPP" required>
            <Input
              value={invoiceNumber}
              onChange={(event) => setInvoiceNumber(event.target.value)}
              required
            />
          </Field>
          <Field label="Tanggal Ajuan" required>
            <Input
              type="date"
              value={submittedDate}
              onChange={(event) => {
                const next = event.target.value;
                setSubmittedDate(next);

                if (!dueDateTouched) {
                  setDueDate(addDaysToIso(next, selectedContract?.billingTopDays ?? 30));
                }
              }}
              required
            />
          </Field>
          <Field
            label="Jatuh Tempo"
            hint={`Otomatis: tanggal ajuan + TOP ${selectedContract?.billingTopDays ?? 30} hari.`}
          >
            <Input
              type="date"
              value={dueDate}
              onChange={(event) => {
                setDueDateTouched(true);
                setDueDate(event.target.value);
              }}
            />
          </Field>
          <Field
            label="Persentase yang Ditagih (%)"
            required
            hint="Tidak boleh melebihi sisa delta realisasi periode, kecuali override ADMIN."
          >
            <Input
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={billedProgressPct}
              onChange={(event) => setBilledProgressPct(event.target.value)}
              required
            />
          </Field>
        </div>

        {exceedsRemaining ? (
          <Alert
            tone={canOverride ? 'warning' : 'danger'}
            title={canOverride ? 'Override ADMIN' : 'Melebihi sisa siap tagih'}
          >
            {canOverride
              ? `Persentase ${billedDecimal.toFixed(2)}% melebihi sisa ${context.remainingProgress.toFixed(2)}%. Simpan tetap diizinkan untuk ADMIN.`
              : `Persentase ${billedDecimal.toFixed(2)}% melebihi sisa ${context.remainingProgress.toFixed(2)}%. Kurangi persentase atau minta ADMIN.`}
          </Alert>
        ) : null}

        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
            Nominal Netto Otomatis
          </p>
          <p className="num text-lg font-semibold text-emerald-900">
            {formatCurrency(amountNetto)}
          </p>
        </div>

        <Field label="Catatan">
          <Input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Opsional"
          />
        </Field>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button
            type="submit"
            loading={loading}
            disabled={contracts.length === 0 || periods.length === 0 || blockedByLimit}
          >
            Simpan Tagihan
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function BillingPaymentDialog({
  open,
  onClose,
  billing,
  onSubmit,
  loading,
  error,
}: {
  open: boolean;
  onClose: () => void;
  billing: ContractBillingDTO;
  onSubmit: (paidDate: string) => Promise<void>;
  loading: boolean;
  error: unknown;
}) {
  const [paidDate, setPaidDate] = useState(todayIso());

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loading) {
      return;
    }

    void onSubmit(paidDate);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Catat Pembayaran Tagihan"
      description="Status tagihan berubah menjadi LUNAS dan tanggal cair disimpan."
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <Alert tone="danger" title="Gagal mencatat pembayaran">
            {errorMessage(error)}
          </Alert>
        ) : null}

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <p className="font-semibold text-slate-900">{billing.invoiceNumber}</p>
          <p className="text-xs text-slate-600">
            {billing.contractName} • {formatCurrency(billing.amountNetto)}
          </p>
        </div>

        <Field label="Tanggal Cair" required>
          <Input
            type="date"
            value={paidDate}
            onChange={(event) => setPaidDate(event.target.value)}
            required
          />
        </Field>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button type="submit" loading={loading}>
            Tandai Lunas
          </Button>
        </div>
      </form>
    </Modal>
  );
}
