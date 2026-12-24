'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage, fieldErrorMessage } from '@/lib/api';
import type { ProjectDetailDTO } from '@/lib/dto';
import { monthName } from '@/lib/format';

type ContractRow = ProjectDetailDTO['contracts'][number];

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

function yearOptions(anchor: number): number[] {
  return Array.from({ length: 14 }, (_, index) => anchor - 3 + index);
}

export function ContractDialog({
  open,
  onClose,
  projectId,
  contract,
  defaultYear,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  contract?: ContractRow;
  defaultYear: number;
  onSaved?: (message: string) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [type, setType] = useState(contract?.type ?? 'ADDENDUM');
  const [name, setName] = useState(contract?.name ?? '');
  const [contractValue, setContractValue] = useState(
    contract ? String(Number(contract.contractValue)) : '',
  );
  const [dpPercentage, setDpPercentage] = useState(
    contract ? String(Number(contract.dpPercentage)) : '20',
  );
  const [retentionPercentage, setRetentionPercentage] = useState(
    contract ? String(Number(contract.retentionPercentage)) : '5',
  );
  const [dpPaymentYear, setDpPaymentYear] = useState(
    contract?.dpPaymentYear === null || contract?.dpPaymentYear === undefined
      ? ''
      : String(contract.dpPaymentYear),
  );
  const [dpPaymentMonth, setDpPaymentMonth] = useState(
    contract?.dpPaymentMonth === null || contract?.dpPaymentMonth === undefined
      ? ''
      : String(contract.dpPaymentMonth),
  );
  const [signedDate, setSignedDate] = useState(contract?.signedDate ?? '');
  const [billingMethod, setBillingMethod] = useState(
    contract?.billingMethod ?? 'PROGRES_BULANAN',
  );
  const [billingTopDays, setBillingTopDays] = useState(
    contract ? String(contract.billingTopDays) : '30',
  );
  const [retentionPeriodMonths, setRetentionPeriodMonths] = useState(
    contract?.retentionPeriodMonths === null ||
      contract?.retentionPeriodMonths === undefined
      ? ''
      : String(contract.retentionPeriodMonths),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loading) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await apiRequest(`/api/projects/${projectId}/contracts`, {
        method: 'POST',
        body: JSON.stringify({
          ...(contract ? { id: contract.id } : {}),
          type,
          name: name.trim(),
          contractValue: contractValue.trim(),
          dpPercentage: dpPercentage.trim(),
          retentionPercentage: retentionPercentage.trim(),
          dpPaymentYear: dpPaymentYear === '' ? null : Number(dpPaymentYear),
          dpPaymentMonth: dpPaymentMonth === '' ? null : Number(dpPaymentMonth),
          signedDate,
          billingMethod,
          billingTopDays: billingTopDays === '' ? 30 : Number(billingTopDays),
          retentionPeriodMonths:
            retentionPeriodMonths === '' ? null : Number(retentionPeriodMonths),
          ...(contract ? { sortOrder: contract.sortOrder } : { sortOrder: 1 }),
        }),
      });

      onSaved?.(
        contract
          ? `Kontrak "${name.trim()}" berhasil diperbarui.`
          : `Kontrak "${name.trim()}" berhasil ditambahkan.`,
      );
      onClose();
      router.refresh();
    } catch (caught) {
      setError(caught);
      toast('danger', errorMessage(caught));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={contract ? 'Ubah Kontrak' : 'Tambah Kontrak Addendum'}
      description="Nilai kontrak dipakai untuk perhitungan Cash In, DP awal, dan retensi."
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <Alert tone="danger" title="Gagal menyimpan kontrak">
            {errorMessage(error)}
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tipe Kontrak">
            <Select value={type} onChange={(event) => setType(event.target.value)}>
              <option value="UTAMA">UTAMA</option>
              <option value="ADDENDUM">ADDENDUM</option>
            </Select>
          </Field>
          <Field label="Nama Kontrak" required error={fieldErrorMessage(error, 'name')}>
            <Input value={name} onChange={(event) => setName(event.target.value)} required />
          </Field>
          <Field
            label="Nilai Kontrak (Rp)"
            required
            hint="Tanpa pemisah ribuan."
            error={fieldErrorMessage(error, 'contractValue')}
          >
            <Input
              value={contractValue}
              onChange={(event) => setContractValue(event.target.value)}
              inputMode="decimal"
              required
            />
          </Field>
          <Field label="Tanggal Kontrak" required error={fieldErrorMessage(error, 'signedDate')}>
            <Input
              type="date"
              value={signedDate}
              onChange={(event) => setSignedDate(event.target.value)}
              required
            />
          </Field>
          <Field label="DP (%)" error={fieldErrorMessage(error, 'dpPercentage')}>
            <Input
              value={dpPercentage}
              onChange={(event) => setDpPercentage(event.target.value)}
              inputMode="decimal"
            />
          </Field>
          <Field label="Retensi (%)" error={fieldErrorMessage(error, 'retentionPercentage')}>
            <Input
              value={retentionPercentage}
              onChange={(event) => setRetentionPercentage(event.target.value)}
              inputMode="decimal"
            />
          </Field>
          <Field
            label="Metode Penagihan"
            hint="Menentukan dasar tagihan ke owner."
          >
            <Select
              value={billingMethod}
              onChange={(event) => setBillingMethod(event.target.value)}
            >
              <option value="PROGRES_BULANAN">PROGRES_BULANAN</option>
              <option value="TERMIN_MILESTONE">TERMIN_MILESTONE</option>
            </Select>
          </Field>
          <Field
            label="TOP Penagihan (hari)"
            hint="Jatuh tempo = tanggal ajuan + TOP bila kosong."
            error={fieldErrorMessage(error, 'billingTopDays')}
          >
            <Input
              type="number"
              min={0}
              max={365}
              value={billingTopDays}
              onChange={(event) => setBillingTopDays(event.target.value)}
            />
          </Field>
          <Field
            label="Periode Retensi (bulan)"
            hint="Opsional, untuk pengingat jatuh tempo retensi."
            error={fieldErrorMessage(error, 'retentionPeriodMonths')}
          >
            <Input
              type="number"
              min={0}
              max={120}
              value={retentionPeriodMonths}
              onChange={(event) => setRetentionPeriodMonths(event.target.value)}
              placeholder="—"
            />
          </Field>
          <Field label="Bulan Pembayaran DP" hint="Kosongkan bila DP belum dijadwalkan.">
            <Select
              value={dpPaymentMonth}
              onChange={(event) => setDpPaymentMonth(event.target.value)}
            >
              <option value="">—</option>
              {MONTHS.map((month) => (
                <option key={month} value={month}>
                  {monthName(month)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tahun Pembayaran DP">
            <Select value={dpPaymentYear} onChange={(event) => setDpPaymentYear(event.target.value)}>
              <option value="">—</option>
              {yearOptions(defaultYear).map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button type="submit" loading={loading}>
            Simpan Kontrak
          </Button>
        </div>
      </form>
    </Modal>
  );
}
