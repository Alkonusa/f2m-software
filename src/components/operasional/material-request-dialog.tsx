"use client";

import Decimal from "decimal.js";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { Alert, EmptyState } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import {
  formatDocumentPeriod,
  normalizeDocumentSegment,
  normalizeFormNumber,
  wibPeriodParts,
} from "@/core/engine";
import { apiRequest, errorMessage, fieldErrorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import type {
  MaterialRequestBudgetSourceDTO,
  MaterialRequestBudgetSourceItemDTO,
  MaterialRequestDTO,
  MaterialRequestMaterialSourceDTO,
} from "@/lib/dto";
import {
  MATERIAL_REQUEST_TYPE_CODES,
  MATERIAL_REQUEST_TYPE_DESCRIPTIONS,
  MATERIAL_REQUEST_TYPE_LABELS,
  MATERIAL_REQUEST_TYPE_OPTIONS,
  type MaterialRequestTypeValue,
} from "@/lib/operasional";
import { MaterialRequestPoolBadge } from "./material-request-badges";

export interface MaterialRequestProjectOption {
  id: string;
  code: string;
  name: string;
}

interface DraftItem {
  key: string;
  estimationBudgetItemId?: string;
  materialMasterId?: string;
  materialName: string;
  specification: string;
  deskripsiTarikan: string;
  uom: string;
  qtyRequested: string;
  budgetKind: string | null;
  kodeBudget: string | null;
  namaPekerjaan: string | null;
  noEstimasi: string | null;
  qtyRemaining: string | null;
}

function draftFromDto(
  item: MaterialRequestDTO["items"][number],
  index: number,
): DraftItem {
  return {
    key: `initial-${index}`,
    estimationBudgetItemId: item.estimationBudgetItemId ?? undefined,
    materialMasterId: item.materialMasterId ?? undefined,
    materialName: item.materialName,
    specification: item.specification ?? "",
    deskripsiTarikan: item.deskripsiTarikan,
    uom: item.uom,
    qtyRequested: item.qtyRequested,
    budgetKind: null,
    kodeBudget: item.kodeBudget,
    namaPekerjaan: item.namaPekerjaan,
    noEstimasi: item.noEstimasi,
    qtyRemaining: null,
  };
}

function isPositiveQty(value: string): boolean {
  try {
    return new Decimal(value).gt(0);
  } catch {
    return false;
  }
}

/** Kelebihan qty terhadap sisa budget; null bila sisa tidak diketahui. */
function overQtyOf(item: DraftItem): Decimal | null {
  if (item.qtyRemaining === null) return null;

  try {
    const over = new Decimal(item.qtyRequested || "0").minus(item.qtyRemaining);
    return over.isNegative() ? new Decimal(0) : over;
  } catch {
    return null;
  }
}

/**
 * Dialog buat/ubah FPB.
 *
 * Dipasang hanya saat terbuka (mount bersih) sehingga state awal selalu berasal
 * dari props. Tipe dan proyek terkunci saat edit agar nomor dokumen konsisten.
 */
export function MaterialRequestDialog({
  open,
  mode,
  initial = null,
  projects,
  actorName,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: "create" | "edit";
  initial?: MaterialRequestDTO | null;
  projects: MaterialRequestProjectOption[];
  actorName: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { toast } = useToast();
  const keyCounter = useRef(0);

  const [type, setType] = useState<MaterialRequestTypeValue>(() =>
    initial ? (initial.type as MaterialRequestTypeValue) : "MATERIAL_UTAMA",
  );
  const [projectId, setProjectId] = useState(() => initial?.project?.id ?? "");
  const [formNumber, setFormNumber] = useState(() => initial?.formNumber ?? "");
  const [notes, setNotes] = useState(() => initial?.notes ?? "");
  const [items, setItems] = useState<DraftItem[]>(() =>
    initial
      ? initial.items.map((item, index) => ({
          ...draftFromDto(item, index),
          budgetKind: initial.budgetPool,
        }))
      : [],
  );
  const overItems = items.filter((item) => overQtyOf(item)?.gt(0) ?? false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [budgetSearch, setBudgetSearch] = useState("");
  const [materialSearch, setMaterialSearch] = useState("");
  const [budgetSource, setBudgetSource] =
    useState<MaterialRequestBudgetSourceDTO | null>(null);
  const [materialSource, setMaterialSource] = useState<
    MaterialRequestMaterialSourceDTO[]
  >([]);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState<unknown>(null);

  const isEdit = mode === "edit";
  const selectedProject =
    projects.find((project) => project.id === projectId) ?? null;

  const nextKey = (): string => {
    keyCounter.current += 1;
    return `new-${keyCounter.current}`;
  };

  const selectedBudgetIds = useMemo(
    () =>
      new Set(
        items
          .map((item) => item.estimationBudgetItemId)
          .filter((id): id is string => Boolean(id)),
      ),
    [items],
  );
  const selectedMaterialIds = useMemo(
    () =>
      new Set(
        items
          .map((item) => item.materialMasterId)
          .filter((id): id is string => Boolean(id)),
      ),
    [items],
  );

  // Ambil sumber Estimation Budget saat proyek/pencarian berubah.
  useEffect(() => {
    if (!open || type !== "MATERIAL_UTAMA" || !projectId) {
      setBudgetSource(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSourceLoading(true);
      setSourceError(null);

      apiRequest<MaterialRequestBudgetSourceDTO>(
        `/api/operasional/fpb/source/estimation?projectId=${encodeURIComponent(projectId)}&q=${encodeURIComponent(budgetSearch)}`,
        { signal: controller.signal },
      )
        .then((data) => {
          if (!controller.signal.aborted) setBudgetSource(data);
        })
        .catch((caught: unknown) => {
          if (!controller.signal.aborted) setSourceError(caught);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSourceLoading(false);
        });
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, type, projectId, budgetSearch]);

  // Ambil Master Material: BANTU untuk FPB-MB, seluruh kategori untuk FPB-NP.
  useEffect(() => {
    if (!open || (type !== "MATERIAL_BANTU" && type !== "NON_PROJECT")) {
      setMaterialSource([]);
      return;
    }

    const scope = type === "MATERIAL_BANTU" ? "BANTU" : "ALL";
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSourceLoading(true);
      setSourceError(null);

      apiRequest<{ materials: MaterialRequestMaterialSourceDTO[] }>(
        `/api/operasional/fpb/source/materials?q=${encodeURIComponent(materialSearch)}&scope=${scope}`,
        { signal: controller.signal },
      )
        .then((data) => {
          if (!controller.signal.aborted) setMaterialSource(data.materials);
        })
        .catch((caught: unknown) => {
          if (!controller.signal.aborted) setSourceError(caught);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSourceLoading(false);
        });
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, type, materialSearch]);

  const changeType = (value: MaterialRequestTypeValue) => {
    if (isEdit || value === type) return;
    setType(value);
    setItems([]);
    setBudgetSource(null);
    setMaterialSource([]);
    setSourceError(null);
  };

  const changeProject = (value: string) => {
    if (value === projectId) return;
    setProjectId(value);
    setItems([]);
    setSourceError(null);
  };

  const updateItem = (key: string, patch: Partial<DraftItem>) => {
    setItems((current) =>
      current.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    );
  };

  const removeItem = (key: string) => {
    setItems((current) => current.filter((item) => item.key !== key));
  };

  const addBudgetItem = (
    header: { kodeBudget: string; namaPekerjaan: string; budgetKind: string },
    item: MaterialRequestBudgetSourceItemDTO,
  ) => {
    if (selectedBudgetIds.has(item.id)) return;

    const existingKind =
      items.find((row) => row.budgetKind)?.budgetKind ?? null;

    if (existingKind && existingKind !== header.budgetKind) {
      toast(
        "warning",
        "Satu FPB hanya boleh memakai satu jenis pool budget. Hapus item dari pool lain terlebih dahulu.",
      );
      return;
    }

    setItems((current) => [
      ...current,
      {
        key: nextKey(),
        estimationBudgetItemId: item.id,
        materialName: item.materialName,
        specification: item.specification ?? "",
        deskripsiTarikan: item.deskripsiTarikan,
        uom: item.uom,
        qtyRequested: "1",
        budgetKind: header.budgetKind,
        kodeBudget: header.kodeBudget,
        namaPekerjaan: header.namaPekerjaan,
        noEstimasi: item.no,
        qtyRemaining: item.qtyRemaining,
      },
    ]);
  };

  const addMaterialItem = (material: MaterialRequestMaterialSourceDTO) => {
    if (selectedMaterialIds.has(material.id)) return;

    setItems((current) => [
      ...current,
      {
        key: nextKey(),
        materialMasterId: material.id,
        materialName: material.name,
        specification: "",
        deskripsiTarikan: "",
        uom: material.unit,
        qtyRequested: "1",
        budgetKind: null,
        kodeBudget: null,
        namaPekerjaan: null,
        noEstimasi: null,
        qtyRemaining: null,
      },
    ]);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loading) return;

    if (items.length === 0) {
      const message = "Tambahkan minimal satu item material.";
      setError(new Error(message));
      toast("warning", message);
      return;
    }

    const invalidQty = items.find((item) => !isPositiveQty(item.qtyRequested));

    if (invalidQty) {
      const message = `QTY "${invalidQty.materialName || "item"}" harus berupa angka lebih dari 0.`;
      setError(new Error(message));
      toast("warning", message);
      return;
    }

    if (type === "NON_PROJECT") {
      const incomplete = items.find((item) => !item.materialMasterId);

      if (incomplete) {
        const message =
          "Setiap baris Non Project wajib memilih Master Material.";
        setError(new Error(message));
        toast("warning", message);
        return;
      }
    }

    if (!formNumber.trim()) {
      const message = "Nomor formulir wajib diisi.";
      setError(new Error(message));
      toast("warning", message);
      return;
    }

    if (!projectId) {
      const message = "Pilih proyek terlebih dahulu.";
      setError(new Error(message));
      toast("warning", message);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const payloadItems = items.map((item) => ({
        estimationBudgetItemId: item.estimationBudgetItemId,
        materialMasterId: item.materialMasterId,
        specification: item.specification.trim() || undefined,
        deskripsiTarikan: item.deskripsiTarikan.trim() || undefined,
        qtyRequested: item.qtyRequested,
      }));

      if (isEdit && initial) {
        await apiRequest(`/api/operasional/fpb/${initial.id}`, {
          method: "PATCH",
          body: JSON.stringify({ formNumber, notes, items: payloadItems }),
        });
        onSaved(
          `FPB ${formNumber || initial.requestNumber} berhasil diperbarui.`,
        );
      } else {
        const created = await apiRequest<{
          materialRequest: MaterialRequestDTO;
        }>("/api/operasional/fpb", {
          method: "POST",
          body: JSON.stringify({
            type,
            projectId,
            formNumber,
            notes,
            items: payloadItems,
          }),
        });
        onSaved(
          `FPB ${created.materialRequest.formNumber ?? created.materialRequest.requestNumber} berhasil dibuat sebagai draft.`,
        );
      }

      onClose();
    } catch (caught) {
      setError(caught);
      toast("danger", errorMessage(caught));
    } finally {
      setLoading(false);
    }
  };

  const previewPeriod = wibPeriodParts(new Date());
  const previewSubject = selectedProject?.code ?? "KODE-PROYEK";
  const previewSegments =
    type === "NON_PROJECT" ? [previewSubject, actorName] : [previewSubject];
  const numberPreview =
    isEdit && initial
      ? initial.requestNumber
      : `####/${MATERIAL_REQUEST_TYPE_CODES[type]}/${previewSegments.map(normalizeDocumentSegment).join("/")}/ATI-SBY/${formatDocumentPeriod(previewPeriod.periodYear, previewPeriod.periodMonth)}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={
        isEdit
          ? `Ubah FPB ${initial?.formNumber ?? initial?.requestNumber ?? ""}`
          : "Buat Form Permintaan Barang"
      }
      description={
        isEdit
          ? "Tipe dan proyek terkunci. Nomor formulir, item, dan catatan masih dapat diubah selama FPB berstatus DRAFT."
          : "Nomor formulir kertas wajib diisi dan unik per proyek. Nomor internal sistem tetap dibuat otomatis."
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {error ? (
          <Alert tone="danger" title="Gagal menyimpan FPB">
            {errorMessage(error)}
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Jenis FPB"
            hint={
              isEdit
                ? "Tipe tidak dapat diubah setelah FPB dibuat."
                : MATERIAL_REQUEST_TYPE_DESCRIPTIONS[type]
            }
            error={fieldErrorMessage(error, "type")}
          >
            <div
              role="radiogroup"
              aria-label="Jenis FPB"
              className="grid gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1.5 sm:grid-cols-3"
            >
              {MATERIAL_REQUEST_TYPE_OPTIONS.map((option) => {
                const active = type === option.value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={isEdit}
                    onClick={() => changeType(option.value)}
                    className={`cursor-pointer rounded-md px-2 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                      active
                        ? "bg-white text-indigo-800 shadow-sm ring-1 ring-indigo-200"
                        : "text-slate-600 hover:bg-white/70"
                    }`}
                  >
                    <span className="block">
                      {MATERIAL_REQUEST_TYPE_CODES[option.value]}
                    </span>
                    <span className="mt-0.5 block font-medium">
                      {MATERIAL_REQUEST_TYPE_LABELS[option.value]}
                    </span>
                  </button>
                );
              })}
            </div>
          </Field>

          <Field
            label="Proyek"
            required
            hint={
              isEdit
                ? "Proyek tidak dapat diubah setelah FPB dibuat."
                : undefined
            }
            error={fieldErrorMessage(error, "projectId")}
          >
            <Select
              value={projectId}
              onChange={(event) => changeProject(event.target.value)}
              disabled={isEdit}
              required
            >
              <option value="">Pilih proyek…</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} — {project.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">
            {isEdit ? "Nomor FPB:" : "Pola nomor:"}
          </span>{" "}
          <span className="font-mono">{numberPreview}</span>
        </div>

        {/* Pemilih sumber */}
        {type === "MATERIAL_UTAMA" ? (
          <section className="space-y-2" aria-labelledby="sumber-budget-title">
            <h3
              id="sumber-budget-title"
              className="text-sm font-semibold text-slate-900"
            >
              Tambah item dari Estimation Budget
            </h3>
            {!projectId ? (
              <p className="text-xs text-slate-600">
                Pilih proyek terlebih dahulu.
              </p>
            ) : (
              <>
                <Input
                  aria-label="Cari item Estimation Budget"
                  placeholder="Cari material, spesifikasi, atau nomor item…"
                  value={budgetSearch}
                  onChange={(event) => setBudgetSearch(event.target.value)}
                  className="max-w-md"
                />
                {sourceLoading ? (
                  <p
                    role="status"
                    className="text-xs font-semibold text-indigo-700"
                  >
                    Memuat item budget…
                  </p>
                ) : null}
                {sourceError ? (
                  <Alert tone="danger" title="Gagal memuat Estimation Budget">
                    {errorMessage(sourceError)}
                  </Alert>
                ) : null}
                {budgetSource && budgetSource.totalItems === 0 ? (
                  <EmptyState
                    title="Tidak ada sisa budget yang cocok"
                    description="Ubah pencarian atau pastikan proyek memiliki item estimasi dengan sisa qty."
                  />
                ) : null}
                {budgetSource && budgetSource.totalItems > 0 ? (
                  <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-2">
                    {budgetSource.headers.map((header) => (
                      <div key={header.id} className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 px-1">
                          <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">
                            {header.kodeBudget} · {header.namaPekerjaan}
                          </p>
                          <MaterialRequestPoolBadge pool={header.budgetKind} />
                          {header.sourceReference ? (
                            <span className="text-xs text-slate-500">
                              Ref: {header.sourceReference}
                            </span>
                          ) : null}
                        </div>
                        <ul className="space-y-1">
                          {header.items.map((item) => {
                            const selected = selectedBudgetIds.has(item.id);

                            return (
                              <li
                                key={item.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 bg-white px-2 py-1.5"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-slate-900">
                                    {item.no} · {item.materialName}
                                  </p>
                                  <p className="text-xs text-slate-600">
                                    {item.specification ?? "Tanpa spesifikasi"}{" "}
                                    • {item.uom} • sisa {item.qtyRemaining}
                                  </p>
                                </div>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={selected ? "ghost" : "outline"}
                                  disabled={selected}
                                  onClick={() => addBudgetItem(header, item)}
                                  leadingIcon={
                                    <Plus aria-hidden className="size-4" />
                                  }
                                >
                                  {selected ? "Dipilih" : "Tambah"}
                                </Button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </section>
        ) : null}

        {type === "MATERIAL_BANTU" || type === "NON_PROJECT" ? (
          <section
            className="space-y-2"
            aria-labelledby="sumber-material-title"
          >
            <h3
              id="sumber-material-title"
              className="text-sm font-semibold text-slate-900"
            >
              {type === "MATERIAL_BANTU"
                ? "Tambah material bantu dari Master Material"
                : "Tambah material dari Master Material (semua kategori)"}
            </h3>
            <Input
              aria-label={
                type === "MATERIAL_BANTU"
                  ? "Cari material bantu"
                  : "Cari material"
              }
              placeholder={
                type === "MATERIAL_BANTU"
                  ? "Cari kode atau nama material bantu…"
                  : "Cari kode atau nama material (utama/bantu)…"
              }
              value={materialSearch}
              onChange={(event) => setMaterialSearch(event.target.value)}
              className="max-w-md"
            />
            {sourceLoading ? (
              <p
                role="status"
                className="text-xs font-semibold text-indigo-700"
              >
                Memuat material…
              </p>
            ) : null}
            {sourceError ? (
              <Alert tone="danger" title="Gagal memuat Master Material">
                {errorMessage(sourceError)}
              </Alert>
            ) : null}
            {materialSource.length === 0 && !sourceLoading ? (
              <EmptyState
                title="Material tidak ditemukan"
                description={
                  type === "MATERIAL_BANTU"
                    ? "Tambahkan material berkategori BANTU di Master Data terlebih dahulu."
                    : "Tambahkan material di Master Data terlebih dahulu."
                }
              />
            ) : (
              <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {materialSource.map((material) => {
                  const selected = selectedMaterialIds.has(material.id);

                  return (
                    <li
                      key={material.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-slate-100 bg-white px-2 py-1.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {material.name}
                        </p>
                        <p className="text-xs text-slate-600">
                          {material.code} • {material.unit}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={selected ? "ghost" : "outline"}
                        disabled={selected}
                        onClick={() => addMaterialItem(material)}
                        leadingIcon={<Plus aria-hidden className="size-4" />}
                      >
                        {selected ? "Dipilih" : "Tambah"}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : null}

        {/* Item terpilih */}
        <section className="space-y-2" aria-labelledby="item-terpilih-title">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3
              id="item-terpilih-title"
              className="text-sm font-semibold text-slate-900"
            >
              Item FPB ({items.length})
            </h3>
          </div>

          {overItems.length > 0 ? (
            <Alert
              tone="warning"
              title={`${overItems.length} baris melebihi sisa budget`}
            >
              FPB tetap bisa diajukan. Kelebihan qty ditandai kuning dan wajib
              dipertimbangkan approver sebelum disetujui.
            </Alert>
          ) : null}

          {items.length === 0 ? (
            <EmptyState
              title="Belum ada item"
              description="Pilih item dari daftar sumber di atas."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                    <th className="px-2 py-2 font-semibold">Material</th>
                    <th className="px-2 py-2 font-semibold">UOM</th>
                    <th className="px-2 py-2 font-semibold">Sisa</th>
                    <th className="px-2 py-2 font-semibold">QTY</th>
                    <th className="px-2 py-2 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const over = overQtyOf(item);

                    return (
                      <tr
                        key={item.key}
                        className={cn(
                          "border-b border-slate-100 last:border-0",
                          over?.gt(0) ? "bg-amber-50" : "bg-white",
                        )}
                      >
                        <td className="px-2 py-2">
                          <p className="font-medium text-slate-900">
                            {item.materialName}
                          </p>
                          <p className="text-xs text-slate-600">
                            {item.kodeBudget
                              ? `${item.kodeBudget} · ${item.noEstimasi ?? ""} · `
                              : ""}
                            {item.specification || "Tanpa spesifikasi"}
                          </p>
                          {item.budgetKind ? (
                            <div className="mt-0.5">
                              <MaterialRequestPoolBadge
                                pool={item.budgetKind}
                              />
                            </div>
                          ) : null}
                        </td>
                        <td className="px-2 py-2 text-slate-700">{item.uom}</td>
                        <td className="px-2 py-2 text-slate-700">
                          {item.qtyRemaining ?? "—"}
                        </td>
                        <td className="px-2 py-2">
                          <Input
                            aria-label={`QTY ${item.materialName}`}
                            inputMode="decimal"
                            value={item.qtyRequested}
                            onChange={(event) =>
                              updateItem(item.key, {
                                qtyRequested: event.target.value,
                              })
                            }
                            className="w-28"
                          />
                          {over?.gt(0) ? (
                            <p className="mt-0.5 text-xs font-semibold text-amber-700">
                              Kelebihan −{over.toString()} {item.uom}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-rose-700 hover:bg-rose-50"
                            aria-label={`Hapus ${item.materialName}`}
                            onClick={() => removeItem(item.key)}
                            leadingIcon={
                              <Trash2 aria-hidden className="size-4" />
                            }
                          >
                            Hapus
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <Field
          label="Nomor FPB Manual"
          required
          hint="Isi sesuai nomor pada formulir permintaan kertas. Unik per proyek."
          error={fieldErrorMessage(error, "formNumber")}
        >
          <Input
            value={formNumber}
            onChange={(event) => setFormNumber(event.target.value)}
            onBlur={(event) =>
              setFormNumber(normalizeFormNumber(event.target.value))
            }
            placeholder="31475676"
            maxLength={80}
            autoComplete="off"
          />
        </Field>

        <Field
          label="Catatan (opsional)"
          error={fieldErrorMessage(error, "notes")}
        >
          <Textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Keterangan kebutuhan, lokasi pengiriman, atau urgensi…"
            maxLength={500}
          />
        </Field>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={loading}
          >
            Batal
          </Button>
          <Button type="submit" loading={loading}>
            {isEdit ? "Simpan Perubahan" : "Simpan Draft FPB"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
