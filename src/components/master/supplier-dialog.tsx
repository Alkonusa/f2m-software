'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage, fieldErrorMessage } from '@/lib/api';
import type { SupplierDTO } from '@/lib/dto';

const CATEGORY_OPTIONS: Array<{ value: SupplierDTO['category']; label: string }> = [
  { value: 'MATERIAL', label: 'Material' },
  { value: 'JASA', label: 'Jasa' },
  { value: 'ALAT', label: 'Alat' },
  { value: 'LAINNYA', label: 'Lainnya' },
];

interface SupplierFormState {
  name: string;
  category: SupplierDTO['category'];
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  npwp: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  defaultPaymentTermDays: string;
  isActive: boolean;
  notes: string;
}

function stateFor(record: SupplierDTO | null): SupplierFormState {
  return {
    name: record?.name ?? '',
    category: record?.category ?? 'MATERIAL',
    contactPerson: record?.contactPerson ?? '',
    phone: record?.phone ?? '',
    email: record?.email ?? '',
    address: record?.address ?? '',
    city: record?.city ?? '',
    npwp: record?.npwp ?? '',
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

export function SupplierDialog({
  open,
  record,
  onClose,
  onSaved,
}: {
  open: boolean;
  record: SupplierDTO | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const isEdit = record !== null;
  const [form, setForm] = useState<SupplierFormState>(() => stateFor(record));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const update = <Key extends keyof SupplierFormState>(
    key: Key,
    value: SupplierFormState[Key],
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
        category: form.category,
        contactPerson: textOrNull(form.contactPerson),
        phone: textOrNull(form.phone),
        email: textOrNull(form.email),
        address: textOrNull(form.address),
        city: textOrNull(form.city),
        npwp: textOrNull(form.npwp),
        bankName: textOrNull(form.bankName),
        bankAccountNumber: textOrNull(form.bankAccountNumber),
        bankAccountName: textOrNull(form.bankAccountName),
        defaultPaymentTermDays: Number(form.defaultPaymentTermDays) || 0,
        notes: textOrNull(form.notes),
        ...(isEdit ? { isActive: form.isActive } : {}),
      };

      if (isEdit) {
        await apiRequest(`/api/master/suppliers/${record.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onSaved(`Supplier "${form.name.trim()}" berhasil diperbarui.`);
      } else {
        await apiRequest('/api/master/suppliers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSaved(`Supplier "${form.name.trim()}" berhasil ditambahkan.`);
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
      title={isEdit ? 'Ubah Supplier' : 'Tambah Supplier'}
      description="Kode supplier dibuat otomatis oleh sistem. Data bank dan termin dipakai sebagai nilai awal PO."
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <Alert tone="danger" title={isEdit ? 'Gagal memperbarui supplier' : 'Gagal menambah supplier'}>
            {errorMessage(error)}
          </Alert>
        ) : null}

        <Field label="Kategori" required error={fieldErrorMessage(error, 'category')}>
          <Select
            value={form.category}
            onChange={(event) => update('category', event.target.value as SupplierDTO['category'])}
          >
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Nama Supplier" htmlFor="supplier-name" required error={fieldErrorMessage(error, 'name')}>
          <Input
            id="supplier-name"
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            placeholder="mis. PT Sumber Bangunan"
            required
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Kontak PIC" htmlFor="supplier-contact" required error={fieldErrorMessage(error, 'contactPerson')}>
            <Input
              id="supplier-contact"
              value={form.contactPerson}
              onChange={(event) => update('contactPerson', event.target.value)}
              required
            />
          </Field>
          <Field label="Telepon" htmlFor="supplier-phone" required error={fieldErrorMessage(error, 'phone')}>
            <Input
              id="supplier-phone"
              value={form.phone}
              onChange={(event) => update('phone', event.target.value)}
              required
            />
          </Field>
          <Field label="Email" htmlFor="supplier-email" error={fieldErrorMessage(error, 'email')}>
            <Input
              id="supplier-email"
              type="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              placeholder="nama@perusahaan.go.id"
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Alamat" htmlFor="supplier-address" required error={fieldErrorMessage(error, 'address')}>
            <Textarea
              id="supplier-address"
              value={form.address}
              onChange={(event) => update('address', event.target.value)}
              className="min-h-16"
              required
            />
          </Field>
          <div className="space-y-3">
            <Field label="Kota" htmlFor="supplier-city" required error={fieldErrorMessage(error, 'city')}>
              <Input
                id="supplier-city"
                value={form.city}
                onChange={(event) => update('city', event.target.value)}
                required
              />
            </Field>
            <Field label="NPWP" htmlFor="supplier-npwp">
              <Input
                id="supplier-npwp"
                value={form.npwp}
                onChange={(event) => update('npwp', event.target.value)}
              />
            </Field>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Nama Bank" htmlFor="supplier-bank" required error={fieldErrorMessage(error, 'bankName')}>
            <Input
              id="supplier-bank"
              value={form.bankName}
              onChange={(event) => update('bankName', event.target.value)}
              required
            />
          </Field>
          <Field label="No. Rekening" htmlFor="supplier-bank-number" required error={fieldErrorMessage(error, 'bankAccountNumber')}>
            <Input
              id="supplier-bank-number"
              value={form.bankAccountNumber}
              onChange={(event) => update('bankAccountNumber', event.target.value)}
              required
            />
          </Field>
          <Field label="Atas Nama" htmlFor="supplier-bank-name" required error={fieldErrorMessage(error, 'bankAccountName')}>
            <Input
              id="supplier-bank-name"
              value={form.bankAccountName}
              onChange={(event) => update('bankAccountName', event.target.value)}
              required
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Termin Default (hari)" htmlFor="supplier-term" required error={fieldErrorMessage(error, 'defaultPaymentTermDays')}>
            <Input
              id="supplier-term"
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

        <Field label="Catatan" htmlFor="supplier-notes">
          <Textarea
            id="supplier-notes"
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
            {isEdit ? 'Simpan Perubahan' : 'Tambahkan Supplier'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
