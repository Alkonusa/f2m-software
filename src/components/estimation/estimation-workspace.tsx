'use client';

import { Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  ESTIMATION_UOMS,
  calculateGrandTotal,
  calculateItemsTotal,
  calculateLineTotal,
  formatRupiah,
  nextItemNo,
  normalizeUom,
} from '@/core/engine';
import { apiRequest, errorMessage } from '@/lib/api';
import type {
  EstimationBudgetDTO,
  EstimationBudgetHeaderDTO,
  EstimationBudgetItemDTO,
  MaterialOptionDTO,
} from '@/lib/dto';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { MaterialPickerModal } from './material-picker-modal';

type SavingScope = 'create-header' | 'delete-header' | 'save-header' | 'save-all';

const BUDGET_KIND_LABELS: Record<string, string> = {
  KONTRAK: 'Kontrak',
  ADDENDUM: 'Addendum (KT)',
  OVERBUDGET: 'Overbudget',
};

const BUDGET_KIND_TONES: Record<string, 'info' | 'violet' | 'warning'> = {
  KONTRAK: 'info',
  ADDENDUM: 'violet',
  OVERBUDGET: 'warning',
};

let tempCounter = 0;

function tempId(): string {
  tempCounter += 1;

  return `tmp-${Date.now()}-${tempCounter}`;
}

function isTempId(id: string): boolean {
  return id.startsWith('tmp-');
}

function cloneHeaders(
  headers: readonly EstimationBudgetHeaderDTO[],
): EstimationBudgetHeaderDTO[] {
  return headers.map((header) => ({
    ...header,
    items: header.items.map((item) => ({ ...item })),
  }));
}

/** Hanya field yang boleh ditulis pengguna yang dikirim ke server. */
function serializeItems(items: readonly EstimationBudgetItemDTO[]): Record<string, unknown>[] {
  return items.map((item) => ({
    ...(isTempId(item.id) ? {} : { id: item.id }),
    ...(item.materialMasterId ? { materialMasterId: item.materialMasterId } : {}),
    specification: item.specification ?? undefined,
    deskripsiTarikan: item.deskripsiTarikan,
    qty: item.qty,
    uom: item.uom,
    hargaSatuan: item.hargaSatuan,
  }));
}

export function EstimationWorkspace({
  initialBudget,
  readOnly = false,
}: {
  initialBudget: EstimationBudgetDTO;
  readOnly?: boolean;
}) {
  const { toast } = useToast();
  const project = initialBudget.project;

  const [headers, setHeaders] = useState<EstimationBudgetHeaderDTO[]>(initialBudget.headers);
  const [savedHeaders, setSavedHeaders] = useState<EstimationBudgetHeaderDTO[]>(() =>
    cloneHeaders(initialBudget.headers),
  );
  const [selectedHeaderId, setSelectedHeaderId] = useState(
    initialBudget.headers[0]?.id ?? '',
  );
  const [saving, setSaving] = useState<SavingScope | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EstimationBudgetHeaderDTO | null>(null);
  const [newHeaderName, setNewHeaderName] = useState('');
  const [newHeaderKind, setNewHeaderKind] = useState<'KONTRAK' | 'ADDENDUM' | 'OVERBUDGET'>(
    'KONTRAK',
  );
  const [newHeaderReference, setNewHeaderReference] = useState('');
  const [newHeaderError, setNewHeaderError] = useState<string | undefined>();
  const [actionError, setActionError] = useState<string | null>(null);

  const activeHeader =
    headers.find((header) => header.id === selectedHeaderId) ?? headers[0] ?? null;
  const busy = saving !== null;

  const grandTotal = useMemo(
    () => calculateGrandTotal(headers.flatMap((header) => header.items)),
    [headers],
  );
  const activeTotal = useMemo(
    () => calculateItemsTotal(activeHeader?.items ?? []),
    [activeHeader],
  );
  const isDirty = useMemo(
    () => JSON.stringify(headers) !== JSON.stringify(savedHeaders),
    [headers, savedHeaders],
  );

  function patchItem(itemId: string, patch: Partial<EstimationBudgetItemDTO>): void {
    if (!activeHeader) {
      return;
    }

    const headerId = activeHeader.id;

    setHeaders((current) =>
      current.map((header) =>
        header.id === headerId
          ? {
              ...header,
              items: header.items.map((item) =>
                item.id === itemId ? { ...item, ...patch } : item,
              ),
            }
          : header,
      ),
    );
  }

  function removeItem(itemId: string): void {
    if (!activeHeader) {
      return;
    }

    const headerId = activeHeader.id;

    setHeaders((current) =>
      current.map((header) =>
        header.id === headerId
          ? { ...header, items: header.items.filter((item) => item.id !== itemId) }
          : header,
      ),
    );
  }

  function handleMaterialsSelected(materials: MaterialOptionDTO[]): void {
    if (!activeHeader || materials.length === 0) {
      return;
    }

    const headerId = activeHeader.id;
    const kodeBudget = activeHeader.kodeBudget;

    setHeaders((current) =>
      current.map((header) => {
        if (header.id !== headerId) {
          return header;
        }

        const knownNos = header.items.map((item) => item.no);
        const additions: EstimationBudgetItemDTO[] = materials.map((material, index) => {
          const no = nextItemNo(kodeBudget, knownNos);
          knownNos.push(no);

          return {
            id: tempId(),
            no,
            materialMasterId: material.id,
            materialName: material.name,
            specification: null,
            deskripsiTarikan: '',
            qty: '1',
            uom: normalizeUom(material.unit),
            hargaSatuan: '0.00',
            totalHarga: '0.00',
            sortOrder: header.items.length + index,
          };
        });

        return { ...header, items: [...header.items, ...additions] };
      }),
    );

    setPickerOpen(false);
    toast('info', `${materials.length} material ditambahkan. Lengkapi QTY, tarikan, dan harga satuan.`);
  }

  function handleCancel(): void {
    setHeaders(cloneHeaders(savedHeaders));
    setActionError(null);
    toast('info', 'Perubahan dibatalkan dan dikembalikan ke data tersimpan.');
  }

  async function handleSaveHeader(): Promise<void> {
    if (!activeHeader || busy) {
      return;
    }

    const header = activeHeader;
    setSaving('save-header');
    setActionError(null);

    try {
      const response = await apiRequest<{ header: EstimationBudgetHeaderDTO }>(
        `/api/estimation/budget/${project.id}/headers/${header.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({ items: serializeItems(header.items) }),
        },
      );

      setHeaders((current) =>
        current.map((row) => (row.id === response.header.id ? response.header : row)),
      );
      setSavedHeaders((current) =>
        current.map((row) => (row.id === response.header.id ? response.header : row)),
      );
      toast('success', `Pekerjaan ${response.header.kodeBudget} berhasil disimpan.`);
    } catch (error) {
      toast('danger', errorMessage(error));
    } finally {
      setSaving(null);
    }
  }

  async function handleSaveAll(): Promise<void> {
    if (busy || headers.length === 0) {
      return;
    }

    setSaving('save-all');
    setActionError(null);

    try {
      const response = await apiRequest<{ budget: EstimationBudgetDTO }>(
        `/api/estimation/budget/${project.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            headers: headers.map((header) => ({
              headerId: header.id,
              items: serializeItems(header.items),
            })),
          }),
        },
      );

      setHeaders(response.budget.headers);
      setSavedHeaders(cloneHeaders(response.budget.headers));
      toast('success', 'Seluruh estimasi proyek berhasil disimpan.');
    } catch (error) {
      toast('danger', errorMessage(error));
    } finally {
      setSaving(null);
    }
  }

  function openCreateHeader(): void {
    setNewHeaderName('');
    setNewHeaderKind('KONTRAK');
    setNewHeaderReference('');
    setNewHeaderError(undefined);
    setActionError(null);
    setCreateOpen(true);
  }

  async function handleCreateHeader(): Promise<void> {
    const namaPekerjaan = newHeaderName.trim();

    if (namaPekerjaan === '') {
      setNewHeaderError('Nama pekerjaan wajib diisi.');
      return;
    }

    if (busy) {
      return;
    }

    setSaving('create-header');
    setActionError(null);

    try {
      const response = await apiRequest<{ header: EstimationBudgetHeaderDTO }>(
        `/api/estimation/budget/${project.id}/headers`,
        {
          method: 'POST',
          body: JSON.stringify({
            namaPekerjaan,
            budgetKind: newHeaderKind,
            sourceReference: newHeaderReference.trim() || undefined,
          }),
        },
      );

      setHeaders((current) => [...current, response.header]);
      setSavedHeaders((current) => [...current, response.header]);
      setSelectedHeaderId(response.header.id);
      setCreateOpen(false);
      toast('success', `Kode budget ${response.header.kodeBudget} berhasil ditambahkan.`);
    } catch (error) {
      const message = errorMessage(error);
      setActionError(message);
      toast('danger', message);
    } finally {
      setSaving(null);
    }
  }

  async function handleDeleteHeader(): Promise<void> {
    if (!deleteTarget || busy) {
      return;
    }

    const target = deleteTarget;
    setSaving('delete-header');
    setActionError(null);

    try {
      await apiRequest(`/api/estimation/budget/${project.id}/headers/${target.id}`, {
        method: 'DELETE',
      });

      const remaining = headers.filter((header) => header.id !== target.id);
      setHeaders(remaining);
      setSavedHeaders((current) => current.filter((header) => header.id !== target.id));

      if (activeHeader?.id === target.id) {
        setSelectedHeaderId(remaining[0]?.id ?? '');
      }

      setDeleteTarget(null);
      toast('success', `Kode budget ${target.kodeBudget} berhasil dihapus.`);
    } catch (error) {
      const message = errorMessage(error);
      setActionError(message);
      toast('danger', message);
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
            {project.code}
            {project.location ? ` • ${project.location}` : ''}
          </p>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900">
            Divisi Estimasi - Breakdown Material &amp; Tarikan
          </h1>
          <p className="text-sm text-slate-600">{project.name}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Total Estimasi Keseluruhan
          </p>
          <p
            data-testid="estimation-grand-total"
            className="num mt-0.5 text-2xl font-semibold tracking-tight text-indigo-800"
          >
            {formatRupiah(grandTotal)}
          </p>
        </div>
      </div>

      {readOnly ? (
        <Alert tone="info" title="Mode baca">
          Role QS hanya dapat melihat budget. Input, ubah, dan hapus budget dilakukan oleh
          Estimator atau Administrator.
        </Alert>
      ) : null}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Kode Budget / Jenis Pekerjaan</h2>
          <Button
            type="button"
            size="sm"
            variant="outline"
            leadingIcon={<Plus aria-hidden className="size-4" />}
            onClick={openCreateHeader}
            disabled={busy || readOnly}
          >
            Tambah Kode Budget
          </Button>
        </div>

        <div className="max-h-[200px] overflow-y-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">
              Daftar Kode Budget beserta nama pekerjaan dan total budget
            </caption>
            <thead className="bg-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th scope="col" className="border border-slate-200 px-2.5 py-2">
                  Kode Budget
                </th>
                <th scope="col" className="border border-slate-200 px-2.5 py-2">
                  Nama Pekerjaan
                </th>
                <th scope="col" className="border border-slate-200 px-2.5 py-2 text-right">
                  Total Budget
                </th>
                <th scope="col" className="border border-slate-200 px-2.5 py-2 text-center">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody>
              {headers.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="border border-slate-200 px-3 py-6 text-center text-sm text-slate-500"
                  >
                    Belum ada Kode Budget. Klik &quot;Tambah Kode Budget&quot; untuk memulai.
                  </td>
                </tr>
              ) : (
                headers.map((header) => {
                  const selected = activeHeader?.id === header.id;
                  const total = calculateItemsTotal(header.items);

                  return (
                    <tr
                      key={header.id}
                      aria-current={selected ? 'true' : undefined}
                      className={selected ? 'bg-indigo-50' : 'bg-white hover:bg-slate-50'}
                    >
                      <td className="border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-900">
                        <p>{header.kodeBudget}</p>
                        <Badge tone={BUDGET_KIND_TONES[header.budgetKind] ?? 'neutral'}>
                          {BUDGET_KIND_LABELS[header.budgetKind] ?? header.budgetKind}
                        </Badge>
                      </td>
                      <td className="border border-slate-200 px-2.5 py-1.5 text-slate-800">
                        {header.namaPekerjaan}
                        <span className="ml-1.5 text-xs text-slate-500">
                          ({header.items.length} item)
                        </span>
                        {header.sourceReference ? (
                          <p className="text-xs text-slate-500">Ref: {header.sourceReference}</p>
                        ) : null}
                      </td>
                      <td
                        data-testid={`estimation-header-total-${header.id}`}
                        className="num border border-slate-200 px-2.5 py-1.5 text-right font-medium text-slate-900"
                      >
                        {formatRupiah(total)}
                      </td>
                      <td className="border border-slate-200 px-2.5 py-1.5">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant={selected ? 'secondary' : 'outline'}
                            aria-pressed={selected}
                            aria-label={`Pilih kode budget ${header.kodeBudget}`}
                            onClick={() => setSelectedHeaderId(header.id)}
                            disabled={busy}
                          >
                            {selected ? 'Dipilih' : 'Select'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={`Hapus kode budget ${header.kodeBudget}`}
                            leadingIcon={<Trash2 aria-hidden className="size-4" />}
                            onClick={() => {
                              setActionError(null);
                              setDeleteTarget(header);
                            }}
                            disabled={busy || readOnly}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 text-sm text-slate-700">
            {activeHeader ? (
              <>
                <span className="font-semibold text-slate-900">{activeHeader.kodeBudget}</span>
                {' • '}
                {activeHeader.namaPekerjaan}
                {' • '}
                {activeHeader.items.length} item
              </>
            ) : (
              'Pilih atau tambahkan Kode Budget terlebih dahulu.'
            )}
            {isDirty ? (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                Perubahan belum disimpan
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              leadingIcon={<Plus aria-hidden className="size-4" />}
              onClick={() => setPickerOpen(true)}
              disabled={!activeHeader || busy || readOnly}
            >
              Tambah Item
            </Button>
            <Button
              type="button"
              size="sm"
              leadingIcon={<Save aria-hidden className="size-4" />}
              onClick={() => void handleSaveHeader()}
              loading={saving === 'save-header'}
              disabled={!activeHeader || busy || readOnly}
            >
              Simpan Pekerjaan
            </Button>
          </div>
        </div>

        <div className="max-h-[360px] overflow-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[1080px] border-collapse text-sm">
            <caption className="sr-only">
              Rincian material dan tarikan untuk Kode Budget aktif
            </caption>
            <thead className="sticky top-0 z-10 bg-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th scope="col" className="border border-slate-200 px-2 py-2">No</th>
                <th scope="col" className="border border-slate-200 px-2 py-2">Material / Spesifikasi</th>
                <th scope="col" className="border border-slate-200 px-2 py-2">Deskripsi Tarikan (Dari - Ke)</th>
                <th scope="col" className="border border-slate-200 px-2 py-2 text-right">QTY</th>
                <th scope="col" className="border border-slate-200 px-2 py-2">UOM</th>
                <th scope="col" className="border border-slate-200 px-2 py-2 text-right">Harga Satuan</th>
                <th scope="col" className="border border-slate-200 px-2 py-2 text-right">Total Harga</th>
                <th scope="col" className="border border-slate-200 px-2 py-2 text-center">Hapus</th>
              </tr>
            </thead>
            <tbody>
              {!activeHeader || activeHeader.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="border border-slate-200 px-3 py-8 text-center text-sm text-slate-500"
                  >
                    {activeHeader
                      ? 'Belum ada item. Klik "Tambah Item" lalu centang material dari Master Material.'
                      : 'Belum ada Kode Budget aktif.'}
                  </td>
                </tr>
              ) : (
                activeHeader.items.map((item) => {
                  const uomOptions = Array.from(
                    new Set<string>([...ESTIMATION_UOMS, item.uom].filter(Boolean)),
                  );

                  return (
                    <tr key={item.id} className="align-top odd:bg-white even:bg-slate-50/60">
                      <td className="border border-slate-200 px-2 py-2 font-mono text-xs text-slate-700">
                        {item.no}
                      </td>
                      <td className="border border-slate-200 px-2 py-2">
                        <p className="text-sm font-medium text-slate-900">{item.materialName}</p>
                        {item.materialMasterId ? null : (
                          <p className="text-xs font-semibold text-amber-700">
                            Master material sudah dihapus
                          </p>
                        )}
                        <Input
                          className="mt-1"
                          placeholder="Spesifikasi (opsional)"
                          aria-label={`Spesifikasi item ${item.no}`}
                          value={item.specification ?? ''}
                          onChange={(event) =>
                            patchItem(item.id, { specification: event.target.value || null })
                          }
                          disabled={busy || readOnly}
                        />
                      </td>
                      <td className="border border-slate-200 px-2 py-2">
                        <Input
                          placeholder="Dari panel/ titik A ke titik B"
                          aria-label={`Deskripsi tarikan item ${item.no}`}
                          value={item.deskripsiTarikan}
                          onChange={(event) =>
                            patchItem(item.id, { deskripsiTarikan: event.target.value })
                          }
                          disabled={busy || readOnly}
                        />
                      </td>
                      <td className="border border-slate-200 px-2 py-2">
                        <Input
                          type="number"
                          min={0}
                          step="any"
                          inputMode="decimal"
                          className="text-right"
                          aria-label={`QTY item ${item.no}`}
                          value={item.qty}
                          onChange={(event) => patchItem(item.id, { qty: event.target.value })}
                          disabled={busy || readOnly}
                        />
                      </td>
                      <td className="border border-slate-200 px-2 py-2">
                        <Select
                          aria-label={`UOM item ${item.no}`}
                          value={item.uom}
                          onChange={(event) => patchItem(item.id, { uom: event.target.value })}
                          disabled={busy || readOnly}
                        >
                          {uomOptions.map((uom) => (
                            <option key={uom} value={uom}>
                              {uom}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="border border-slate-200 px-2 py-2">
                        <Input
                          type="number"
                          min={0}
                          step="any"
                          inputMode="decimal"
                          className="text-right"
                          aria-label={`Harga satuan item ${item.no}`}
                          value={item.hargaSatuan}
                          onChange={(event) =>
                            patchItem(item.id, { hargaSatuan: event.target.value })
                          }
                          disabled={busy || readOnly}
                        />
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-right">
                        <output
                          data-testid={`estimation-line-total-${item.id}`}
                          className="num block font-semibold text-slate-900"
                        >
                          {formatRupiah(calculateLineTotal(item))}
                        </output>
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-center">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Hapus item ${item.no}`}
                          leadingIcon={<Trash2 aria-hidden className="size-4" />}
                          onClick={() => removeItem(item.id)}
                          disabled={busy || readOnly}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot className="bg-slate-100">
              <tr>
                <td colSpan={6} className="border border-slate-200 px-2 py-2 text-right text-sm font-semibold text-slate-700">
                  Total Kode Budget Aktif
                </td>
                <td
                  data-testid="estimation-active-total"
                  colSpan={2}
                  className="num border border-slate-200 px-2 py-2 text-right text-sm font-bold text-slate-900"
                >
                  {formatRupiah(activeTotal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            leadingIcon={<RotateCcw aria-hidden className="size-4" />}
            onClick={handleCancel}
            disabled={busy || readOnly}
          >
            Cancel
          </Button>
          <Button
            type="button"
            leadingIcon={<Save aria-hidden className="size-4" />}
            onClick={() => void handleSaveAll()}
            loading={saving === 'save-all'}
            disabled={headers.length === 0 || busy || readOnly}
          >
            Simpan Semua
          </Button>
        </div>
      </section>

      <MaterialPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onConfirm={handleMaterialsSelected}
      />

      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setActionError(null);
        }}
        title="Tambah Kode Budget"
        description="Kode dibuat otomatis (I.A, I.B, … II.A). Kode tidak dapat diedit setelah dibuat."
        size="sm"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCreateOpen(false);
                setActionError(null);
              }}
              disabled={busy}
            >
              Batal
            </Button>
            <Button
              type="button"
              onClick={() => void handleCreateHeader()}
              loading={saving === 'create-header'}
              disabled={busy}
            >
              Simpan
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {actionError ? (
            <Alert tone="danger" title="Gagal menambah kode budget">
              {actionError}
            </Alert>
          ) : null}
          <Field
            label="Nama Pekerjaan"
            required
            error={newHeaderError}
            hint="Contoh: Pekerjaan Elektrikal, Pekerjaan Plumbing, Pekerjaan Tata Udara."
          >
            <Input
              value={newHeaderName}
              onChange={(event) => {
                setNewHeaderName(event.target.value);
                setNewHeaderError(undefined);
              }}
              placeholder="Nama pekerjaan"
              maxLength={120}
            />
          </Field>
          <Field
            label="Jenis Budget"
            hint="Menentukan pool dan rantai approval FPB: Kontrak → Direksi, Addendum → QS → Direksi, Overbudget → PIC → Direksi."
          >
            <Select
              value={newHeaderKind}
              onChange={(event) =>
                setNewHeaderKind(
                  event.target.value as 'KONTRAK' | 'ADDENDUM' | 'OVERBUDGET',
                )
              }
            >
              <option value="KONTRAK">Kontrak</option>
              <option value="ADDENDUM">Addendum (KT)</option>
              <option value="OVERBUDGET">Overbudget</option>
            </Select>
          </Field>
          <Field
            label="Referensi (opsional)"
            hint="Nomor addendum, VO, atau memo owner sebagai dasar budget."
          >
            <Input
              value={newHeaderReference}
              onChange={(event) => setNewHeaderReference(event.target.value)}
              placeholder="Contoh: ADD-02/2026"
              maxLength={200}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        onClose={() => {
          setDeleteTarget(null);
          setActionError(null);
        }}
        title={`Hapus Kode Budget ${deleteTarget?.kodeBudget ?? ''}?`}
        description="Seluruh item material di bawah kode budget ini ikut terhapus."
        size="sm"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDeleteTarget(null);
                setActionError(null);
              }}
              disabled={busy}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => void handleDeleteHeader()}
              loading={saving === 'delete-header'}
              disabled={busy}
            >
              Hapus
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {actionError ? (
            <Alert tone="danger" title="Gagal menghapus kode budget">
              {actionError}
            </Alert>
          ) : null}
          <Alert tone="warning" title="Tindakan permanen">
            {deleteTarget
              ? `${deleteTarget.namaPekerjaan} memiliki ${deleteTarget.items.length} item. Data yang sudah tersimpan tidak dapat dikembalikan.`
              : ''}
          </Alert>
        </div>
      </Modal>
    </div>
  );
}
