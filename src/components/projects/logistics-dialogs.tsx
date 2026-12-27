"use client";

import Decimal from "decimal.js";
import { format } from "date-fns";
import { useEffect, useMemo, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { normalizeFormNumber } from "@/core/engine";
import { apiRequest, errorMessage } from "@/lib/api";
import type {
  MaterialIssueDTO,
  MaterialReceiptDTO,
  FpmpSourceListDTO,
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
  const [poPickerOpen, setPoPickerOpen] = useState(false);
  const [poSearch, setPoSearch] = useState("");
  const [pickingPo, setPickingPo] = useState(false);

  const candidatePos = useMemo(
    () =>
      (sources ?? [])
        .map((s) => ({
          ...s,
          totalRemaining: s.lines.reduce((acc, l) => acc.plus(l.remainingQty), new Decimal(0)),
        }))
        .filter((s) => s.totalRemaining.gt(0)),
    [sources],
  );

  const filteredPos = useMemo(() => {
    const q = poSearch.trim().toLowerCase();
    return candidatePos.filter((p) => !q || p.poNumber.toLowerCase().includes(q) || p.supplierName.toLowerCase().includes(q));
  }, [candidatePos, poSearch]);

  const pickPo = (candidate: ReceiptSourceDTO) => {
    if (pickingPo) return;
    setPickingPo(true);
    try {
      setPoId(candidate.purchaseOrderId);
      setQty({});
      setError(null);
      setPoPickerOpen(false);
    } finally { setPickingPo(false); }
  };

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
        setPoId(editing?.purchaseOrderId ?? "");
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
      setError(new Error("Pilih PO terlebih dahulu melalui tombol Cari PO dan isi qty minimal satu baris material."));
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
            hint="Hanya PO berstatus DISETUJUI dengan sisa qty material."
          >
            <div className="flex gap-2">
              <Input
                value={selectedPo ? `${selectedPo.poNumber} • ${selectedPo.supplierName}` : ""}
                readOnly
                disabled={saving}
                placeholder={loadingSources ? "Memuat PO…" : "Belum ada PO dipilih"}
                aria-label="PO sumber terpilih"
              />
              {!editing ? (
                <Button type="button" variant="outline" className="shrink-0" onClick={() => setPoPickerOpen(true)} disabled={loadingSources || saving}>
                  Cari PO
                </Button>
              ) : null}
            </div>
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
            Pilih PO melalui tombol Cari PO untuk melihat baris material.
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
      <Modal open={poPickerOpen} onClose={() => setPoPickerOpen(false)} title="Cari PO" description="PO disetujui Direksi yang masih memiliki sisa qty material." size="lg" footer={<Button type="button" variant="outline" onClick={() => setPoPickerOpen(false)}>Batal</Button>}>
        <div className="space-y-3">
          <Input value={poSearch} onChange={(e) => setPoSearch(e.target.value)} placeholder="Cari nomor PO atau supplier…" aria-label="Cari PO" disabled={loadingSources} />
          {loadingSources ? <p className="text-sm text-slate-600">Memuat daftar PO…</p> : filteredPos.length === 0 ? <p className="text-sm text-slate-600">{candidatePos.length ? "Tidak ada PO yang cocok dengan pencarian." : "Belum ada PO dengan sisa qty yang bisa diterima pada proyek ini."}</p> : (
            <div className="overflow-x-auto rounded-lg border border-slate-200"><table className="w-full min-w-[560px] border-collapse text-sm"><thead><tr><th className={tableHead}>No. PO</th><th className={tableHead}>Tanggal PO</th><th className={tableHead}>Supplier</th><th className={`${tableHead} text-right`}>Jumlah Baris</th><th className={`${tableHead} text-right`}>Sisa Qty</th><th className={tableHead} aria-label="Aksi" /></tr></thead><tbody>
              {filteredPos.map((p) => (<tr key={p.purchaseOrderId}><td className={`${tableCell} font-medium`}>{p.poNumber}</td><td className={tableCell}>{p.poDate}</td><td className={tableCell}>{p.supplierName}</td><td className={`${tableCell} text-right tabular-nums`}>{p.lines.length}</td><td className={`${tableCell} text-right font-semibold tabular-nums`}>{formatDecimal(p.totalRemaining.toString())}</td><td className={tableCell}><Button type="button" size="sm" onClick={() => pickPo(p)} disabled={pickingPo}>Pilih</Button></td></tr>))}
            </tbody></table></div>
          )}
        </div>
      </Modal>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// FPMP
// ---------------------------------------------------------------------------

export function LogisticsIssueDialog({
  open, onClose, projectId, onSaved, editing, refreshKey = 0,
}: {
  open: boolean; onClose: () => void; projectId: string; onSaved: () => void; editing?: MaterialIssueDTO | null; refreshKey?: number;
}) {
  const [sources, setSources] = useState<FpmpSourceListDTO | null>(null);
  const [known, setKnown] = useState<Record<string, { qtyOnHand: string; materialName: string }>>({});
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('all');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [loadingStock, setLoadingStock] = useState(false);
  const [stockError, setStockError] = useState<unknown>(null);
  const [issueDate, setIssueDate] = useState(todayIso());
  const [formNumber, setFormNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!open) return;
    setQty(editing ? Object.fromEntries(editing.items.map((i) => [i.projectStockId, i.qtyIssued])) : {});
    setKnown(editing ? Object.fromEntries(editing.items.map((i) => [i.projectStockId, { qtyOnHand: i.qtyIssued, materialName: i.materialName }])) : {});
    setNotes(editing?.notes ?? ""); setFormNumber(editing?.formNumber ?? ""); setIssueDate(editing?.issueDate ?? todayIso());
    setSearch(''); setMode('all'); setPage(1);
  }, [open, projectId, editing]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingStock(true); setStockError(null);
    const params = new URLSearchParams({ page: String(page), pageSize: '10', mode });
    if (search.trim()) params.set('q', search.trim());
    apiRequest<FpmpSourceListDTO>(`/api/lapangan/fpmp/${projectId}/sources?${params.toString()}`)
      .then((b) => { if (!cancelled) { setSources(b); setKnown((k) => ({ ...k, ...Object.fromEntries(b.items.map((i) => [i.projectStockId, i])) })); } })
      .catch((e) => { if (!cancelled) setStockError(e); })
      .finally(() => { if (!cancelled) setLoadingStock(false); });
    return () => { cancelled = true; };
  }, [open, projectId, page, mode, search, refreshKey, reloadKey]);

  const toggle = (id: string, checked: boolean) => setQty((c) => { const n = { ...c }; if (checked) n[id] = n[id] ?? ''; else delete n[id]; return n; });
  const submit = async () => {
    if (saving) return;
    const items = Object.entries(qty).filter(([, v]) => isPositiveQty(v)).map(([projectStockId, qtyIssued]) => ({ projectStockId, qtyIssued: qtyIssued.trim() }));
    if (!items.length) return setError(new Error("Centang dan isi qty keluar minimal satu baris material."));
    if (!formNumber.trim()) return setError(new Error("Nomor formulir FPMP wajib diisi."));
    for (const it of items) { const k = known[it.projectStockId]; if (k && new Decimal(it.qtyIssued).gt(k.qtyOnHand)) return setError(new Error(`Qty keluar ${k.materialName} melebihi saldo ${k.qtyOnHand}.`)); }
    setSaving(true); setError(null);
    try {
      await apiRequest(editing ? `/api/lapangan/fpmp/${projectId}/${editing.id}` : `/api/lapangan/fpmp/${projectId}`, { method: editing ? "PUT" : "POST", body: JSON.stringify({ formNumber, issueDate, notes, items }) });
      onSaved(); onClose();
    } catch (e) { setError(e); } finally { setSaving(false); }
  };
  const rows = sources?.items ?? [];
  const totalPages = sources?.totalPages ?? 1;

  return (
    <Modal open={open} onClose={onClose} title={editing ? "Revisi Form Pengeluaran Material Proyek (FPMP)" : "Buat Form Pengeluaran Material Proyek (FPMP)"} description="Pilih material yang sudah masuk gudang (TTM terposting). Centang lalu isi qty keluar." size="xl"
      footer={<><Button type="button" variant="outline" onClick={onClose} disabled={saving}>Batal</Button><Button type="button" onClick={() => void submit()} loading={saving}>Simpan FPMP</Button></>}>
      <div className="space-y-4">
        {error ? <Alert tone="danger" title="Gagal menyimpan FPMP">{errorMessage(error)}</Alert> : null}
        <Field label="Tanggal keluar" required><Input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} disabled={saving} /></Field>
        <Field label="Nomor Formulir FPMP (kertas)" required hint="Isi sesuai formulir pengeluaran kertas. Unik per proyek.">
          <Input value={formNumber} onChange={(e) => setFormNumber(e.target.value)} onBlur={(e) => setFormNumber(normalizeFormNumber(e.target.value))} maxLength={80} disabled={saving} placeholder="Contoh: 001/FPMP/ATI-SBY/12-2026" autoComplete="off" /></Field>
        <Field label="Catatan" hint="Opsional, mis. tujuan pemakaian atau nomor berita acara."><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} disabled={saving} placeholder="Catatan FPMP…" /></Field>
        <div className="flex flex-wrap gap-2">
          <div className="min-w-48 flex-1"><Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Cari material / nomor TTM…" aria-label="Cari material atau nomor TTM" disabled={saving} /></div>
          <Select value={mode} onChange={(e) => { setMode(e.target.value); setPage(1); }} aria-label="Filter sumber" disabled={saving}>
            <option value="all">Semua</option><option value="ttm_software">No. TTM Software</option><option value="ttm_manual">No. TTM Manual (formulir)</option><option value="material">Material</option>
          </Select>
          <Button type="button" variant="outline" size="sm" loading={loadingStock} onClick={() => { setPage(1); setReloadKey((k) => k + 1); }}>Muat Ulang</Button>
        </div>
        {stockError ? <Alert tone="danger" title="Gagal memuat stok gudang">{errorMessage(stockError)}</Alert> : null}
        {loadingStock ? <p className="text-sm text-slate-600">Memuat stok gudang…</p> : rows.length === 0 ? (
          <p className="text-sm text-slate-600">Tidak ada stok tersedia. Pastikan TTM sudah diverifikasi dan <strong>DIPOSTING</strong> agar saldo masuk gudang — material baru muncul di sini setelah posting TTM.</p>
        ) : (
          <div className="space-y-2">
            <div className="overflow-x-auto rounded-lg border border-slate-200"><table className="w-full min-w-[720px] border-collapse text-sm"><thead><tr>
              <th className={tableHead}>Pilih</th><th className={tableHead}>Material</th><th className={tableHead}>No. TTM</th><th className={tableHead}>UOM</th><th className={`${tableHead} text-right`}>Saldo</th><th className={`${tableHead} text-right`}>Qty Keluar</th></tr></thead>
            <tbody>{rows.map((s) => (
              <tr key={s.projectStockId}>
                <td className={tableCell}><input type="checkbox" aria-label={`Pilih ${s.materialName}`} checked={s.projectStockId in qty} onChange={(e) => toggle(s.projectStockId, e.target.checked)} disabled={saving} className="size-4 rounded border-slate-300 text-indigo-600" /></td>
                <td className={`${tableCell} font-medium`}>{s.materialName}</td>
                <td className={tableCell}><div className="flex flex-wrap gap-1">{s.ttmManual.map((n) => <span key={n} className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px]">{n}</span>)}{s.ttmSoftware.map((n) => <span key={n} className="rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[11px]">{n}</span>)}{s.ttmNumbers.length === 0 ? <span className="text-slate-400">—</span> : null}</div></td>
                <td className={tableCell}>{s.uom}</td>
                <td className={`${tableCell} text-right font-semibold tabular-nums`}>{formatDecimal(s.qtyOnHand)}</td>
                <td className={`${tableCell} text-right`}><Input type="number" min="0" step="0.0001" max={s.qtyOnHand} value={qty[s.projectStockId] ?? ""} onChange={(e) => setQty((c) => ({ ...c, [s.projectStockId]: e.target.value }))} disabled={saving || !(s.projectStockId in qty)} aria-label={`Qty keluar ${s.materialName}`} className="ml-auto max-w-32 text-right" /></td>
              </tr>))}</tbody></table></div>
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>Halaman {sources?.page ?? page}/{totalPages} • {sources?.total ?? 0} material • {Object.keys(qty).length} terpilih</span>
              <span className="flex gap-2"><Button type="button" variant="outline" size="sm" disabled={page <= 1 || loadingStock} onClick={() => setPage((p) => Math.max(1, p - 1))}>Sebelumnya</Button><Button type="button" variant="outline" size="sm" disabled={page >= totalPages || loadingStock} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Berikutnya</Button></span>
            </div>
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
