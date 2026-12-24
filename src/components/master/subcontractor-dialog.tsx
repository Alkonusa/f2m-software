'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage, fieldErrorMessage } from '@/lib/api';
import type { SubcontractorDTO } from '@/lib/dto';

interface SubcontractorFormState {
  name: string;
  workScope: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  npwp: string;
  nib: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  defaultPaymentTermDays: string;
  isActive: boolean;
  notes: string;
}

function stateFor(record: SubcontractorDTO | null): SubcontractorFormState {
  return {
    name: record?.name ?? '',
    workScope: record?.workScope ?? '',
    contactPerson: record?.contactPerson ?? '',
    phone: record?.phone ?? '',
    email: record?.email ?? '',
    address: record?.address ?? '',
    city: record?.city ?? '',
    npwp: record?.npwp ?? '',
    nib: record?.nib ?? '',
    bankName: record?.bankName ?? '',
    bankAccountNumber: record?.bankAccountNumber ?? '',
    bankAccountName: record?.bankAccountName ?? '',
    defaultPaymentTermDays: String(record?.defaultPaymentTermDays ?? 30),
    isActive: record?.isActive ?? true,
    notes: record?.notes ?? '',
  };
}

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export function SubcontractorDialog({
  open,
  record,
  onClose,
  onSaved,
}: {
  open: boolean;
  record: SubcontractorDTO | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const isEdit = record !== null;
  const [form, setForm] = useState<SubcontractorFormState>(() => stateFor(record));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const update = <Key extends keyof SubcontractorFormState>(
    key: Key,
    value: SubcontractorFormState[Key],
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setError(null);

    try {
      const payload = {
        name: form.name.trim(),
        workScope: form.workScope.trim(),
        contactPerson: textOrNull(form.contactPerson),
        phone: textOrNull(form.phone),
        email: textOrNull(form.email),
        address: textOrNull(form.address),
        city: textOrNull(form.city),
        npwp: textOrNull(form.npwp),
        nib: textOrNull(form.nib),
        bankName: textOrNull(form.bankName),
        bankAccountNumber: textOrNull(form.bankAccountNumber),
        bankAccountName: textOrNull(form.bankAccountName),
        defaultPaymentTermDays: Number(form.defaultPaymentTermDays) || 0,
        notes: textOrNull(form.notes),
        ...(isEdit ? { isActive: form.isActive } : {}),
      };

      if (isEdit) {
        await apiRequest(`/api/master/subcontractors/${record.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onSaved(`Subkon "${form.name.trim()}" berhasil diperbarui.`);
      } else {
        await apiRequest('/api/master/subcontractors', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSaved(`Subkon "${form.name.trim()}" berhasil ditambahkan.`);
      }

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
      size="lg"
      title={isEdit ? 'Ubah Subkon' : 'Tambah Subkon'}
      description="Kode subkon dibuat otomatis oleh sistem. Lingkup pekerjaan membantu pencarian saat menugaskan subkon."
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <Alert tone="danger" title={isEdit ? 'Gagal memperbarui subkon' : 'Gagal menambah subkon'}>
            {errorMessage(error)}
          </Alert>
        ) : null}

        <Field label="Nama Perusahaan" htmlFor="subkon-name" required error={fieldErrorMessage(error, 'name')}>
          <Input
            id="subkon-name"
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            placeholder="mis. CV Karya Pondasi"
            required
          />
        </Field>

        <Field
          label="Lingkup Pekerjaan"
          htmlFor="subkon-scope"
          required
          hint="Mis. Pondasi, Mekanikal, Elektrikal, Finishing."
          error={fieldErrorMessage(error, 'workScope')}
        >
          <Input
            id="subkon-scope"
            value={form.workScope}
            onChange={(event) => update('workScope', event.target.value)}
            required
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Kontak PIC" htmlFor="subkon-contact" required error={fieldErrorMessage(error, 'contactPerson')}>
            <Input
              id="subkon-contact"
              value={form.contactPerson}
              onChange={(event) => update('contactPerson', event.target.value)}
              required
            />
          </Field>
          <Field label="Telepon" htmlFor="subkon-phone" required error={fieldErrorMessage(error, 'phone')}>
            <Input
              id="subkon-phone"
              value={form.phone}
              onChange={(event) => update('phone', event.target.value)}
              required
            />
          </Field>
          <Field label="Email" htmlFor="subkon-email" error={fieldErrorMessage(error, 'email')}>
            <Input
              id="subkon-email"
              type="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Alamat" htmlFor="subkon-address" required error={fieldErrorMessage(error, 'address')}>
            <Textarea
              id="subkon-address"
              value={form.address}
              onChange={(event) => update('address', event.target.value)}
              className="min-h-16"
              required
            />
          </Field>
          <div className="space-y-3">
            <Field label="Kota" htmlFor="subkon-city" required error={fieldErrorMessage(error, 'city')}>
              <Input
                id="subkon-city"
                value={form.city}
                onChange={(event) => update('city', event.target.value)}
                required
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="NPWP" htmlFor="subkon-npwp">
                <Input
                  id="subkon-npwp"
                  value={form.npwp}
                  onChange={(event) => update('npwp', event.target.value)}
                />
              </Field>
              <Field label="NIB" htmlFor="subkon-nib">
                <Input
                  id="subkon-nib"
                  value={form.nib}
                  onChange={(event) => update('nib', event.target.value)}
                />
              </Field>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Nama Bank" htmlFor="subkon-bank" required error={fieldErrorMessage(error, 'bankName')}>
            <Input
              id="subkon-bank"
              value={form.bankName}
              onChange={(event) => update('bankName', event.target.value)}
              required
            />
          </Field>
          <Field label="No. Rekening" htmlFor="subkon-bank-number" required error={fieldErrorMessage(error, 'bankAccountNumber')}>
            <Input
              id="subkon-bank-number"
              value={form.bankAccountNumber}
              onChange={(event) => update('bankAccountNumber', event.target.value)}
              required
            />
          </Field>
          <Field label="Atas Nama" htmlFor="subkon-bank-name" required error={fieldErrorMessage(error, 'bankAccountName')}>
            <Input
              id="subkon-bank-name"
              value={form.bankAccountName}
              onChange={(event) => update('bankAccountName', event.target.value)}
              required
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Termin Default (hari)" htmlFor="subkon-term" required error={fieldErrorMessage(error, 'defaultPaymentTermDays')}>
            <Input
              id="subkon-term"
              type="number"
              min={0}
              max={365}
              value={form.defaultPaymentTermDays}
              onChange={(event) => update('defaultPaymentTermDays', event.target.value)}
              required
            />
          </Field>
          {isEdit ? (
            <Field label="Status">
              <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="size-4 accent-indigo-600"
                  checked={form.isActive}
                  onChange={(event) => update('isActive', event.target.checked)}
                />
                {form.isActive ? 'Aktif' : 'Nonaktif'}
              </label>
            </Field>
          ) : null}
        </div>

        <Field label="Catatan" htmlFor="subkon-notes">
          <Textarea
            id="subkon-notes"
            value={form.notes}
            onChange={(event) => update('notes', event.target.value)}
            className="min-h-16"
          />
        </Field>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button type="submit" loading={loading}>
            {isEdit ? 'Simpan Perubahan' : 'Tambahkan Subkon'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
