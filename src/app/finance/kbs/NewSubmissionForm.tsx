'use client';

// Form pengajuan baru KBS: baris dinamis + total langsung di klien memakai decimal.js (uang dilarang number JS).
import Decimal from 'decimal.js';
import { Plus, ReceiptText, Save, Send, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { formatRupiah } from '@/core/engine/kbs/alur-kas';
import { SubmitButton } from './SubmitButton';

type Row = { keterangan: string; nominal: string };
type Project = { id: string; name: string };

const emptyRow: Row = { keterangan: '', nominal: '' };

export default function NewSubmissionForm({
  projects,
  action,
}: {
  projects: Project[];
  action: (formData: FormData) => void | Promise<void>;
}) {
  const [rows, setRows] = useState<Row[]>([{ ...emptyRow }]);
  const total = useMemo(
    () =>
      rows.reduce((acc, row) => {
        const value = row.nominal.trim();
        if (!value) return acc;
        const parsed = new Decimal(value);
        return parsed.isFinite() ? acc.plus(parsed) : acc;
      }, new Decimal(0)),
    [rows],
  );

  const setRow = (index: number, patch: Partial<Row>) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <form action={action} className="space-y-4">
      <Card>
        <CardHeader
          title="Informasi Pengajuan"
          description="Satu pengajuan berisi rincian pengeluaran satu minggu untuk satu proyek."
        />
        <CardBody>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Proyek" htmlFor="projectId" required>
              <Select id="projectId" name="projectId" required defaultValue="">
                <option value="" disabled>
                  Pilih proyek…
                </option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tanggal Pengajuan" htmlFor="date" required>
              <Input id="date" name="date" type="date" required />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Rincian Pengeluaran"
          description="Isi keterangan dan nominal setiap baris. Nominal harus lebih dari 0."
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              leadingIcon={<Plus aria-hidden className="size-4" />}
              onClick={() => setRows((current) => [...current, { ...emptyRow }])}
            >
              Tambah Baris
            </Button>
          }
        />
        <CardBody className="space-y-3">
          {rows.map((row, index) => (
            <div
              key={index}
              className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-[1fr_220px_auto] sm:items-end"
            >
              <Field label="Keterangan" htmlFor={`ket-${index}`} required>
                <Input
                  id={`ket-${index}`}
                  name="keterangan"
                  required
                  placeholder="Contoh: Sewa genset"
                  value={row.keterangan}
                  onChange={(event) => setRow(index, { keterangan: event.target.value })}
                />
              </Field>
              <Field label="Nominal (Rp)" htmlFor={`nom-${index}`} required>
                <Input
                  id={`nom-${index}`}
                  name="nominal"
                  type="number"
                  min="0"
                  step="1000"
                  inputMode="decimal"
                  required
                  placeholder="0"
                  value={row.nominal}
                  onChange={(event) => setRow(index, { nominal: event.target.value })}
                />
              </Field>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="justify-self-start text-rose-700 hover:bg-rose-50 sm:justify-self-auto"
                aria-label={`Hapus baris ${index + 1}`}
                disabled={rows.length === 1}
                onClick={() =>
                  setRows((current) =>
                    current.length > 1 ? current.filter((_, i) => i !== index) : current,
                  )
                }
                leadingIcon={<Trash2 aria-hidden className="size-4" />}
              >
                Hapus
              </Button>
            </div>
          ))}
        </CardBody>
      </Card>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <ReceiptText aria-hidden className="size-4 text-indigo-600" />
          <span>Total pengajuan</span>
        </div>
        <span className="num text-xl font-semibold tracking-tight text-slate-900">
          {formatRupiah(total)}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <SubmitButton
          name="mode"
          value="draft"
          variant="outline"
          pendingLabel="Menyimpan draft…"
          leadingIcon={<Save aria-hidden className="size-4" />}
        >
          Simpan Draft
        </SubmitButton>
        <SubmitButton
          name="mode"
          value="ajukan"
          pendingLabel="Mengajukan…"
          leadingIcon={<Send aria-hidden className="size-4" />}
        >
          Ajukan ke Keuangan
        </SubmitButton>
      </div>
    </form>
  );
}
