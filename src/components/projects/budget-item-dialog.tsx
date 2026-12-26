'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage, fieldErrorMessage } from '@/lib/api';
import type { ProjectDetailDTO, ProcurementBudgetItemDTO } from '@/lib/dto';

export function BudgetItemDialog({
  open,
  onClose,
  projectId,
  divisions,
  budgetItem,
  defaultDivisionId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  divisions: ProjectDetailDTO['divisions'];
  budgetItem?: ProcurementBudgetItemDTO;
  defaultDivisionId?: string;
  onSaved?: (message: string) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [divisionId, setDivisionId] = useState(
    budgetItem?.divisionId ?? defaultDivisionId ?? divisions[0]?.id ?? '',
  );
  const [itemCode, setItemCode] = useState(budgetItem?.itemCode ?? '');
  const [description, setDescription] = useState(budgetItem?.description ?? '');
  const [specification, setSpecification] = useState(budgetItem?.specification ?? '');
  const [pbBudgetValue, setPbBudgetValue] = useState(
    budgetItem ? String(Number(budgetItem.pbBudgetValue)) : '',
  );
  const [pnValue, setPnValue] = useState(
    budgetItem?.pnValue ? String(Number(budgetItem.pnValue)) : '',
  );
  const [sortOrder, setSortOrder] = useState(String(budgetItem?.sortOrder ?? 0));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Opsi divisi: daftar divisi proyek, ditambah divisi item saat mode ubah
  // agar item lama tetap tampil meski divisinya tidak ada di daftar.
  const divisionOptions =
    budgetItem && !divisions.some((division) => division.id === budgetItem.divisionId)
      ? [
          ...divisions,
          {
            id: budgetItem.divisionId,
            code: budgetItem.divisionCode,
            name: budgetItem.divisionName,
            sortOrder: 0,
            itemCount: 0,
          },
        ]
      : divisions;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loading || !divisionId) {
      return;
    }

    setLoading(true);
    setError(null);

    const payload = {
      divisionId,
      itemCode: itemCode.trim(),
      description: description.trim(),
      specification: specification.trim() === '' ? null : specification.trim(),
      pbBudgetValue: pbBudgetValue.trim(),
      pnValue: pnValue.trim() === '' ? null : pnValue.trim(),
      sortOrder: Number(sortOrder) || 0,
    };

    try {
      if (budgetItem) {
        await apiRequest(`/api/projects/${projectId}/procurement/budget/${budgetItem.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest(`/api/projects/${projectId}/procurement`, {
          method: 'POST',
          body: JSON.stringify({ entity: 'budgetItem', payload }),
        });
      }

      onSaved?.(
        budgetItem
          ? `Item anggaran "${itemCode.trim()}" berhasil diperbarui.`
          : `Item anggaran "${itemCode.trim()}" berhasil ditambahkan.`,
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
      title={budgetItem ? 'Ubah Item Anggaran' : 'Tambah Item Anggaran (PB)'}
      description="Nilai PB hanya dihitung satu kali, sedangkan PO dapat dipecah menjadi beberapa transaksi."
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <Alert tone="danger" title="Gagal menyimpan item anggaran">
            {errorMessage(error)}
          </Alert>
        ) : null}

        {divisionOptions.length === 0 ? (
          <Alert tone="warning" title="Divisi pekerjaan belum tersedia">
            Proyek ini belum memiliki divisi pekerjaan. Muat ulang halaman —
            divisi standar A–E dibuat otomatis saat detail proyek dibuka.
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Divisi Pekerjaan"
            required
            error={fieldErrorMessage(error, 'divisionId')}
          >
            <Select
              value={divisionId}
              onChange={(event) => setDivisionId(event.target.value)}
              disabled={budgetItem !== undefined || divisionOptions.length === 0}
            >
              {divisionOptions.map((division) => (
                <option key={division.id} value={division.id}>
                  {division.code} — {division.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Kode Item" required error={fieldErrorMessage(error, 'itemCode')}>
            <Input
              value={itemCode}
              onChange={(event) => setItemCode(event.target.value)}
              placeholder="C-01"
              required
            />
          </Field>
        </div>

        <Field label="Deskripsi" required error={fieldErrorMessage(error, 'description')}>
          <Input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Pekerjaan struktur beton K-350"
            required
          />
        </Field>

        <Field label="Spesifikasi">
          <Textarea
            value={specification}
            onChange={(event) => setSpecification(event.target.value)}
            placeholder="Opsional — detail teknis material"
            className="min-h-16"
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field
            label="Nilai PB (Rp)"
            required
            hint="Tanpa pemisah ribuan."
            error={fieldErrorMessage(error, 'pbBudgetValue')}
          >
            <Input
              value={pbBudgetValue}
              onChange={(event) => setPbBudgetValue(event.target.value)}
              inputMode="decimal"
              required
            />
          </Field>
          <Field label="Nilai PN (Rp)" hint="Opsional">
            <Input
              value={pnValue}
              onChange={(event) => setPnValue(event.target.value)}
              inputMode="decimal"
            />
          </Field>
          <Field label="Urutan">
            <Input
              type="number"
              min={0}
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value)}
            />
          </Field>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button type="submit" loading={loading} disabled={!divisionId}>
            Simpan Item
          </Button>
        </div>
      </form>
    </Modal>
  );
}
