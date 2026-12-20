'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage, fieldErrorMessage } from '@/lib/api';
import type { MaterialDTO } from '@/lib/dto';

const UNIT_OPTIONS = [
  'm',
  'm²',
  'm³',
  'kg',
  'sak',
  'batang',
  'pcs',
  'lot',
  'unit',
  'roll',
  'lembar',
  'liter',
];

interface MaterialFormState {
  name: string;
  category: MaterialDTO['category'];
  unit: string;
}

function stateFor(record: MaterialDTO | null): MaterialFormState {
  return {
    name: record?.name ?? '',
    category: record?.category ?? 'UTAMA',
    unit: record?.unit ?? '',
  };
}

export function MaterialDialog({
  open,
  record,
  onClose,
  onSaved,
}: {
  open: boolean;
  record: MaterialDTO | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const isEdit = record !== null;
  const [form, setForm] = useState<MaterialFormState>(() => stateFor(record));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const update = <Key extends keyof MaterialFormState>(
    key: Key,
    value: MaterialFormState[Key],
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
        unit: form.unit.trim(),
      };

      if (isEdit) {
        await apiRequest(`/api/master/materials/${record.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onSaved(`Material "${form.name.trim()}" berhasil diperbarui.`);
      } else {
        await apiRequest('/api/master/materials', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSaved(`Material "${form.name.trim()}" berhasil ditambahkan.`);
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
      size="md"
      title={isEdit ? 'Ubah Material' : 'Tambah Material'}
      description="Kategori membedakan material utama dan material bantu. Kode material dibuat otomatis oleh sistem."
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <Alert tone="danger" title={isEdit ? 'Gagal memperbarui material' : 'Gagal menambah material'}>
            {errorMessage(error)}
          </Alert>
        ) : null}

        <Field label="Kategori" required error={fieldErrorMessage(error, 'category')}>
          <Select
            value={form.category}
            onChange={(event) => update('category', event.target.value as MaterialDTO['category'])}
          >
            <option value="UTAMA">Material Utama</option>
            <option value="BANTU">Material Bantu</option>
          </Select>
        </Field>

        <Field
          label="Nama Material"
          htmlFor="material-name"
          required
          error={fieldErrorMessage(error, 'name')}
        >
          <Input
            id="material-name"
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            placeholder="mis. Semen Portland 50 kg"
            required
          />
        </Field>

        <Field
          label="Satuan"
          htmlFor="material-unit"
          required
          hint="Pilih dari daftar atau ketik satuan lain."
          error={fieldErrorMessage(error, 'unit')}
        >
          <Input
            id="material-unit"
            list="material-unit-options"
            value={form.unit}
            onChange={(event) => update('unit', event.target.value)}
            placeholder="mis. sak"
            required
          />
          <datalist id="material-unit-options">
            {UNIT_OPTIONS.map((unit) => (
              <option key={unit} value={unit} />
            ))}
          </datalist>
        </Field>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button type="submit" loading={loading}>
            {isEdit ? 'Simpan Perubahan' : 'Tambahkan Material'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
