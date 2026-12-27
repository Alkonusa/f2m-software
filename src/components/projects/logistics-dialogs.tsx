"use client";

import Decimal from "decimal.js";
import { format } from "date-fns";
import { useEffect, useMemo, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { normalizeFormNumber } from "@/core/engine";
import { apiRequest, errorMessage } from "@/lib/api";
import type {
  MaterialIssueDTO,
  MaterialReceiptDTO,
  ProjectWarehouseDTO,
  ReceiptSourceDTO,
} from "@/lib/dto";
import { formatDecimal } from "@/lib/format";

function todayIso(): string {
  return format(new Date(), "yyyy-MM-dd");
}

function isPositiveQty(value: string | undefined): boolean {
  if (!value || value.trim() === "") {
    return false;
  }

  try {
    return new Decimal(value).gt(0);
  } catch {
    return false;
  }
}

const tableHead =
  "border-b border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-bold uppercase tracking-wide text-slate-600";
const tableCell =
  "border-b border-slate-200 px-2.5 py-2 text-sm text-slate-800";

// ---------------------------------------------------------------------------
// TTM
// ---------------------------------------------------------------------------

export function LogisticsReceiptDialog({
  open,
  onClose,
  projectId,
  onSaved,
  editing,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  onSaved: () => void;
  editing?: MaterialReceiptDTO | null;
}) {
  const [sources, setSources] = useState<ReceiptSourceDTO[] | null>(null);
  const [loadingSources, setLoadingSources] = useState(false);
  const [sourceError, setSourceError] = useState<unknown>(null);
  const [poId, setPoId] = useState("");
  const [formNumber, setFormNumber] = useState("");
  const [receivedDate, setReceivedDate] = useState(todayIso());
  const [notes, setNotes] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    let cancelled = false;
    setLoadingSources(true);
    setSourceError(null);
    setError(null);
    setQty(
      editing
        ? Object.fromEntries(
            editing.items.map((item) => [item.purchaseOrderLineId, item.qtyReceived]),
          )
        : {},
    );
    setNotes(editing?.notes ?? "");
    setFormNumber(editing?.formNumber ?? "");
    setReceivedDate(editing?.receivedDate ?? todayIso());

    apiRequest<{ sources: ReceiptSourceDTO[] }>(
      `/api/lapangan/ttm/${projectId}/sources`,
    )
      .then((body) => {
        if (cancelled) return;
        setSources(body.sources);
        setPoId(
          editing?.purchaseOrderId ??
            body.sources.find((source) => source.lines.length > 0)
              ?.purchaseOrderId ??
            "",
        );
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setSourceError(loadError);
      })
      .finally(() => {
        if (!cancelled) setLoadingSources(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, projectId, editing]);

  const selectedPo = useMemo(
    () => sources?.find((source) => source.purchaseOrderId === poId) ?? null,
    [sources, poId],
  );

  const submit = async () => {
    if (saving) return;

    const items = (selectedPo?.lines ?? [])
      .filter((line) => isPositiveQty(qty[line.id]))
      .map((line) => ({
        purchaseOrderLineId: line.id,
        qtyReceived: qty[line.id]!.trim(),
      }));

    if (!poId || items.length === 0) {
      setError(new Error("Pilih PO dan isi qty minimal satu baris material."));
      return;
    }

    if (!formNumber.trim()) {
      setError(new Error("Nomor formulir TTM wajib diisi."));
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await apiRequest(
        editing
          ? `/api/lapangan/ttm/${projectId}/${editing.id}`
          : `/api/lapangan/ttm/${projectId}`,
        {
          method: editing ? "PUT" : "POST",
          body: JSON.stringify({
            purchaseOrderId: poId,
            formNumber,
            receivedDate,
            notes,
            items,
          }),
        },
      );
      onSaved();
      onClose();
    } catch (submitError) {
      setError(submitError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? "Revisi Tanda Terima Material (TTM)" : "Buat Tanda Terima Material (TTM)"}
      description="Catat material datang berdasarkan PO. Qty boleh sebagian; total per baris PO tidak boleh melebihi qty PO."
      size="xl"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={saving}
          >
            Batal
          </Button>
          <Button type="button" onClick={() => void submit()} loading={saving}>
            Simpan TTM
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <Alert tone="danger" title="Gagal menyimpan TTM">
            {errorMessage(error)}
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="PO sumber"
            required
            hint="Hanya PO berstatus DISETUJUI Direksi."
          >
            <select
              className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
              value={poId}
              onChange={(event) => setPoId(event.target.value)}
              disabled={loadingSources || saving}
            >
              <option value="">
                {loadingSources ? "Memuat PO…" : "Pilih PO"}
              </option>
              {(sources ?? []).map((source) => (
                <option
                  key={source.purchaseOrderId}
                  value={source.purchaseOrderId}
                >
                  {source.poNumber} • {source.supplierName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tanggal terima" required>
            <Input
              type="date"
              value={receivedDate}
              onChange={(event) => setReceivedDate(event.target.value)}
              disabled={saving}
            />
          </Field>
        </div>

        <Field
          label="Nomor TTM Manual"
          required
          hint="Isi sesuai formulir penerimaan kertas. Unik per proyek."
        >
          <Input
            value={formNumber}
            onChange={(event) => setFormNumber(event.target.value)}
            onBlur={(event) =>
              setFormNumber(normalizeFormNumber(event.target.value))
            }
            maxLength={80}
            disabled={saving}
            placeholder="Contoh: 001/TTM/ATI-SBY/12-2026"
            autoComplete="off"
          />
        </Field>

        <Field
          label="Catatan"
          hint="Opsional, mis. kondisi barang atau nomor surat jalan."
        >
          <Textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={500}
            disabled={saving}
            placeholder="Catatan TTM…"
          />
        </Field>

        {sourceError ? (
          <Alert tone="danger" title="Gagal memuat PO">
            {errorMessage(sourceError)}
          </Alert>
        ) : null}

        {loadingSources ? (
          <p className="text-sm text-slate-600">Memuat baris PO…</p>
        ) : !selectedPo ? (
          <p className="text-sm text-slate-600">
            Belum ada PO disetujui yang bisa diterima pada proyek ini.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr>
                  <th className={tableHead}>Material</th>
                  <th className={tableHead}>UOM</th>
                  <th className={`${tableHead} text-right`}>Qty PO</th>
                  <th className={`${tableHead} text-right`}>Sudah Diterima</th>
                  <th className={`${tableHead} text-right`}>Sisa</th>
                  <th className={`${tableHead} text-right`}>Qty TTM</th>
                </tr>
              </thead>
              <tbody>
                {selectedPo.lines.map((line) => {
                  const remaining = new Decimal(line.remainingQty);
                  const disabled = remaining.lte(0) || saving;

                  return (
                    <tr
                      key={line.id}
                      className={
                        remaining.lte(0) ? "bg-emerald-50/60" : undefined
                      }
                    >
                      <td className={tableCell}>
                        <span className="font-medium">{line.materialName}</span>
                        {line.specification ? (
                          <span className="block text-xs text-slate-500">
                            {line.specification}
                          </span>
                        ) : null}
                      </td>
                      <td className={tableCell}>{line.uom}</td>
                      <td className={`${tableCell} text-right tabular-nums`}>
                        {formatDecimal(line.orderedQty)}
                      </td>
                      <td className={`${tableCell} text-right tabular-nums`}>
                        {formatDecimal(line.receivedQty)}
                      </td>
                      <td
                        className={`${tableCell} text-right font-semibold tabular-nums`}
                      >
                        {formatDecimal(line.remainingQty)}
                      </td>
                      <td className={`${tableCell} text-right`}>
                        <Input
                          type="number"
                          min="0"
                          step="0.0001"
                          max={remaining.toFixed(4)}
                          value={qty[line.id] ?? ""}
                          onChange={(event) =>
                            setQty((current) => ({
                              ...current,
                              [line.id]: event.target.value,
                            }))
                          }
                          disabled={disabled}
                          aria-label={`Qty TTM ${line.materialName}`}
                          className="ml-auto max-w-32 text-right"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// FPMP
// ---------------------------------------------------------------------------

export function LogisticsIssueDialog({
  open,
  onClose,
  projectId,
  onSaved,
  editing,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  onSaved: () => void;
  editing?: MaterialIssueDTO | null;
}) {
  const [warehouse, setWarehouse] = useState<ProjectWarehouseDTO | null>(null);
  const [loadingStock, setLoadingStock] = useState(false);
  const [stockError, setStockError] = useState<unknown>(null);
  const [issueDate, setIssueDate] = useState(todayIso());
  const [formNumber, setFormNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    let cancelled = false;
    setLoadingStock(true);
    setStockError(null);
    setError(null);
    setQty(
      editing
        ? Object.fromEntries(
            editing.items.map((item) => [item.projectStockId, item.qtyIssued]),
          )
        : {},
    );
    setNotes(editing?.notes ?? "");
    setFormNumber(editing?.formNumber ?? "");
    setIssueDate(editing?.issueDate ?? todayIso());

    apiRequest<ProjectWarehouseDTO>(
      `/api/lapangan/gudang-proyek/${projectId}?movementLimit=0`,
    )
      .then((body) => {
        if (!cancelled) setWarehouse(body);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setStockError(loadError);
      })
      .finally(() => {
        if (!cancelled) setLoadingStock(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, projectId, editing]);

  const editingStockIds = useMemo(
    () => new Set((editing?.items ?? []).map((item) => item.projectStockId)),
    [editing],
  );
  const availableStocks = useMemo(
    () =>
      (warehouse?.stocks ?? []).filter(
        (stock) =>
          new Decimal(stock.qtyOnHand).gt(0) || editingStockIds.has(stock.id),
      ),
    [warehouse, editingStockIds],
  );

  const submit = async () => {
    if (saving) return;

    const items = availableStocks
      .filter((stock) => isPositiveQty(qty[stock.id]))
      .map((stock) => ({
        projectStockId: stock.id,
        qtyIssued: qty[stock.id]!.trim(),
      }));

    if (items.length === 0) {
      setError(new Error("Isi qty keluar minimal satu baris material."));
      return;
    }

    if (!formNumber.trim()) {
      setError(new Error("Nomor formulir FPMP wajib diisi."));
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await apiRequest(
        editing
          ? `/api/lapangan/fpmp/${projectId}/${editing.id}`
          : `/api/lapangan/fpmp/${projectId}`,
        {
          method: editing ? "PUT" : "POST",
          body: JSON.stringify({ formNumber, issueDate, notes, items }),
        },
      );
      onSaved();
      onClose();
    } catch (submitError) {
      setError(submitError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? "Revisi Form Pengeluaran Material Proyek (FPMP)" : "Buat Form Pengeluaran Material Proyek (FPMP)"}
      description="Material keluar dari gudang proyek. Qty keluar tidak boleh melebihi saldo stok."
      size="xl"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={saving}
          >
            Batal
          </Button>
          <Button type="button" onClick={() => void submit()} loading={saving}>
            Simpan FPMP
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <Alert tone="danger" title="Gagal menyimpan FPMP">
            {errorMessage(error)}
          </Alert>
        ) : null}

        <Field label="Tanggal keluar" required>
          <Input
            type="date"
            value={issueDate}
            onChange={(event) => setIssueDate(event.target.value)}
            disabled={saving}
          />
        </Field>

        <Field
          label="Nomor Formulir FPMP (kertas)"
          required
          hint="Isi sesuai formulir pengeluaran kertas. Unik per proyek."
        >
          <Input
            value={formNumber}
            onChange={(event) => setFormNumber(event.target.value)}
            onBlur={(event) =>
              setFormNumber(normalizeFormNumber(event.target.value))
            }
            maxLength={80}
            disabled={saving}
            placeholder="Contoh: 001/FPMP/ATI-SBY/12-2026"
            autoComplete="off"
          />
        </Field>

        <Field
          label="Catatan"
          hint="Opsional, mis. tujuan pemakaian atau nomor berita acara."
        >
          <Textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={500}
            disabled={saving}
            placeholder="Catatan FPMP…"
          />
        </Field>

        {stockError ? (
          <Alert tone="danger" title="Gagal memuat stok gudang">
            {errorMessage(stockError)}
          </Alert>
        ) : null}

        {loadingStock ? (
          <p className="text-sm text-slate-600">Memuat stok gudang…</p>
        ) : availableStocks.length === 0 ? (
          <p className="text-sm text-slate-600">
            Gudang proyek belum memiliki stok. Buat TTM terlebih dahulu.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr>
                  <th className={tableHead}>Material</th>
                  <th className={tableHead}>UOM</th>
                  <th className={`${tableHead} text-right`}>Saldo</th>
                  <th className={`${tableHead} text-right`}>Qty Keluar</th>
                </tr>
              </thead>
              <tbody>
                {availableStocks.map((stock) => (
                  <tr key={stock.id}>
                    <td className={`${tableCell} font-medium`}>
                      {stock.materialName}
                    </td>
                    <td className={tableCell}>{stock.uom}</td>
                    <td
                      className={`${tableCell} text-right font-semibold tabular-nums`}
                    >
                      {formatDecimal(stock.qtyOnHand)}
                    </td>
                    <td className={`${tableCell} text-right`}>
                      <Input
                        type="number"
                        min="0"
                        step="0.0001"
                        max={stock.qtyOnHand}
                        value={qty[stock.id] ?? ""}
                        onChange={(event) =>
                          setQty((current) => ({
                            ...current,
                            [stock.id]: event.target.value,
                          }))
                        }
                        disabled={saving}
                        aria-label={`Qty keluar ${stock.materialName}`}
                        className="ml-auto max-w-32 text-right"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Detail & konfirmasi
// ---------------------------------------------------------------------------

export function LogisticsDetailDialog({
  open,
  onClose,
  title,
  meta,
  items,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  meta: Array<{ label: string; value: string }>;
  items: Array<{
    id: string;
    materialName: string;
    uom: string;
    qty: string;
    note?: string;
  }>;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="lg">
      <div className="space-y-4">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          {meta.map((entry) => (
            <div
              key={entry.label}
              className="rounded-lg border border-slate-200 px-3 py-2"
            >
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {entry.label}
              </dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {entry.value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className={tableHead}>Material</th>
                <th className={tableHead}>UOM</th>
                <th className={`${tableHead} text-right`}>Qty</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className={tableCell}>
                    <span className="font-medium">{item.materialName}</span>
                    {item.note ? (
                      <span className="block text-xs text-slate-500">
                        {item.note}
                      </span>
                    ) : null}
                  </td>
                  <td className={tableCell}>{item.uom}</td>
                  <td className={`${tableCell} text-right tabular-nums`}>
                    {formatDecimal(item.qty)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}

export function LogisticsConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  loading,
  error,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  loading: boolean;
  error: unknown;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={loading}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={onConfirm}
            loading={loading}
          >
            Hapus
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? (
          <Alert tone="danger" title="Gagal menghapus">
            {errorMessage(error)}
          </Alert>
        ) : null}
        <p className="text-sm text-slate-700">{description}</p>
      </div>
    </Modal>
  );
}
