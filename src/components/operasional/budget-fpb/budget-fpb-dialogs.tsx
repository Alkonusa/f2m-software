"use client";

import Decimal from "decimal.js";
import {
  FilePlus2,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";

import { MaterialPickerModal } from "@/components/estimation/material-picker-modal";
import { PrintButton } from "@/components/print/print-button";
import { Alert, EmptyState } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { normalizeFormNumber } from "@/core/engine";
import { apiRequest, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTimeWib, formatDecimal } from "@/lib/format";
import type { BudgetFpbDetailDTO, MaterialOptionDTO } from "@/lib/dto";
import {
  BUDGET_FPB_KIND_META,
  BudgetFpbKindBadge,
  BudgetFpbRoleBadge,
  BudgetFpbStatusBadge,
  BudgetFpbStepStatusBadge,
} from "./budget-fpb-badges";

export interface BudgetFpbProjectOption {
  id: string;
  code: string;
  name: string;
}

interface DraftLine {
  material: MaterialOptionDTO;
  qty: string;
  specification: string;
}

export function CreateBudgetFpbDialog({
  open,
  kind,
  projects,
  onClose,
  onCreated,
  editing,
}: {
  open: boolean;
  kind: "ADDENDUM" | "OVERBUDGET";
  projects: BudgetFpbProjectOption[];
  onClose: () => void;
  onCreated: () => void;
  editing?: BudgetFpbDetailDTO | null;
}) {
  const { toast } = useToast();
  const [projectId, setProjectId] = useState("");
  const [formNumber, setFormNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    setProjectId(editing?.project.id ?? projects[0]?.id ?? "");
    setFormNumber(editing?.formNumber ?? "");
    setNotes(editing?.notes ?? "");
    setLines(
      (editing?.items ?? [])
        .filter((item) => item.materialMasterId)
        .map((item) => ({
          material: {
            id: item.materialMasterId!,
            name: item.materialName,
            code: item.materialCode,
            unit: item.uom,
          } as MaterialOptionDTO,
          qty: item.qtyRequested,
          specification: item.specification ?? "",
        })),
    );
    setPickerOpen(false);
    setSubmitting(false);
    setError(null);
  }, [open, projects, editing]);

  const meta = BUDGET_FPB_KIND_META[kind];
  const validLines = lines.filter((line) => {
    try {
      return new Decimal(line.qty || 0).gt(0);
    } catch {
      return false;
    }
  });

  function addMaterials(materials: MaterialOptionDTO[]) {
    setLines((prev) => {
      const existing = new Set(prev.map((line) => line.material.id));
      const additions = materials
        .filter((material) => !existing.has(material.id))
        .map((material) => ({ material, qty: "", specification: "" }));

      return [...prev, ...additions];
    });
    setPickerOpen(false);
  }

  function updateLine(
    materialId: string,
    patch: Partial<Pick<DraftLine, "qty" | "specification">>,
  ) {
    setLines((prev) =>
      prev.map((line) =>
        line.material.id === materialId ? { ...line, ...patch } : line,
      ),
    );
  }

  function removeLine(materialId: string) {
    setLines((prev) => prev.filter((line) => line.material.id !== materialId));
  }

  async function handleSubmit() {
    if (submitting) return;

    if (!projectId) {
      setError("Proyek wajib dipilih.");
      return;
    }

    if (!formNumber.trim()) {
      setError("Nomor formulir wajib diisi.");
      return;
    }

    if (validLines.length === 0) {
      setError("Isi minimal satu material dengan qty lebih dari 0.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await apiRequest(
        editing ? `/api/operasional/budget-fpb/${editing.id}` : "/api/operasional/budget-fpb",
        {
          method: editing ? "PUT" : "POST",
          body: JSON.stringify({
            kind: editing?.kind ?? kind,
            projectId,
            formNumber,
            notes: notes.trim() || undefined,
            items: validLines.map((line) => ({
              materialMasterId: line.material.id,
              specification: line.specification.trim() || undefined,
              qtyRequested: line.qty,
            })),
          }),
        },
      );

      toast("success", `FPB ${meta.shortLabel} berhasil dibuat.`);
      onCreated();
      onClose();
    } catch (submitError) {
      const message = errorMessage(submitError);
      setError(message);
      toast("danger", message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={editing ? `Revisi ${meta.label}` : `Buat ${meta.label}`}
        description="Material diambil dari Master Material. Nomor formulir kertas wajib diisi dan unik per proyek."
        size="xl"
        footer={
          <>
            <Button
              variant="outline"
              type="button"
              onClick={onClose}
              disabled={submitting}
            >
              Batal
            </Button>
            <Button
              type="button"
              onClick={handleSubmit}
              loading={submitting}
              leadingIcon={<FilePlus2 aria-hidden className="size-4" />}
            >
              Simpan FPB
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {error ? (
            <Alert tone="danger" title="Gagal menyimpan FPB">
              {error}
            </Alert>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Proyek">
              <Select
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                disabled={projects.length === 0}
              >
                {projects.length === 0 ? (
                  <option value="">Belum ada proyek</option>
                ) : (
                  projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.code} — {project.name}
                    </option>
                  ))
                )}
              </Select>
            </Field>
            <Field label="Nomor FPB Manual" required hint="Unik per proyek.">
              <Input
                value={formNumber}
                onChange={(event) => setFormNumber(event.target.value)}
                onBlur={(event) =>
                  setFormNumber(normalizeFormNumber(event.target.value))
                }
                maxLength={80}
                placeholder="3147726"
                autoComplete="off"
              />
            </Field>
            <Field label="Catatan" hint="Opsional, maksimal 500 karakter.">
              <Input
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={500}
                placeholder="Konteks kebutuhan atau referensi dokumen"
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900">
              Material diminta
            </p>
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => setPickerOpen(true)}
              leadingIcon={<Plus aria-hidden className="size-4" />}
            >
              Tambah Material
            </Button>
          </div>

          {lines.length === 0 ? (
            <EmptyState
              title="Belum ada material"
              description="Tambahkan material dari Master Material, lalu isi qty dan spesifikasi."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                    <th scope="col" className="px-2 py-2.5 font-semibold">
                      Material
                    </th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">
                      Spesifikasi
                    </th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">
                      UOM
                    </th>
                    <th
                      scope="col"
                      className="px-2 py-2.5 text-right font-semibold"
                    >
                      Qty
                    </th>
                    <th
                      scope="col"
                      className="px-2 py-2.5 text-right font-semibold"
                    >
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <tr
                      key={line.material.id}
                      className="border-b border-slate-100 last:border-0"
                    >
                      <td className="px-2 py-2.5">
                        <p className="font-medium text-slate-900">
                          {line.material.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {line.material.code}
                        </p>
                      </td>
                      <td className="px-2 py-2.5">
                        <Input
                          value={line.specification}
                          onChange={(event) =>
                            updateLine(line.material.id, {
                              specification: event.target.value,
                            })
                          }
                          maxLength={200}
                          placeholder="Spesifikasi"
                          className="h-9 min-w-[150px]"
                        />
                      </td>
                      <td className="px-2 py-2.5 text-slate-700">
                        {line.material.unit}
                      </td>
                      <td className="px-2 py-2.5">
                        <Input
                          type="number"
                          min="0"
                          step="any"
                          value={line.qty}
                          onChange={(event) =>
                            updateLine(line.material.id, {
                              qty: event.target.value,
                            })
                          }
                          placeholder="0"
                          className="h-9 w-28 text-right"
                        />
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          type="button"
                          onClick={() => removeLine(line.material.id)}
                          aria-label={`Hapus ${line.material.name}`}
                        >
                          <Trash2 aria-hidden className="size-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Modal>

      {pickerOpen ? (
        <MaterialPickerModal
          open
          onClose={() => setPickerOpen(false)}
          onConfirm={addMaterials}
        />
      ) : null}
    </>
  );
}

export function BudgetFpbDetailDialog({
  open,
  requestId,
  viewerRole,
  viewerId,
  onClose,
  onChanged,
  onEdit,
}: {
  open: boolean;
  requestId: string | null;
  viewerRole: string;
  viewerId: string;
  onClose: () => void;
  onChanged: () => void;
  onEdit?: (detail: BudgetFpbDetailDTO) => void;
}) {
  const { toast } = useToast();
  const [detail, setDetail] = useState<BudgetFpbDetailDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [answer, setAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !requestId) return;

    let active = true;
    setLoading(true);
    setError(null);
    setDetail(null);
    setReason("");
    setAnswer("");

    apiRequest<{ budgetFpb: BudgetFpbDetailDTO }>(
      `/api/operasional/budget-fpb/${requestId}`,
    )
      .then((response) => {
        if (active) setDetail(response.budgetFpb);
      })
      .catch((fetchError: unknown) => {
        if (active) setError(errorMessage(fetchError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, requestId]);

  async function runAction(
    action: "submit" | "approve" | "reject" | "clarify" | "answer" | "cancel" | "resetDraft",
    payloadReason?: string,
  ) {
    if (!requestId || submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const response = await apiRequest<{ budgetFpb: BudgetFpbDetailDTO }>(
        `/api/operasional/budget-fpb/${requestId}/action`,
        {
          method: "POST",
          body: JSON.stringify({ action, reason: payloadReason || undefined }),
        },
      );

      setDetail(response.budgetFpb);
      setReason("");
      setAnswer("");
      toast("success", "Aksi FPB berhasil diproses.");
      window.dispatchEvent(new Event("f2m:approvals-changed"));
      onChanged();
    } catch (actionError) {
      const message = errorMessage(actionError);
      setError(message);
      toast("danger", message);
    } finally {
      setSubmitting(false);
    }
  }

  const activeStep = detail?.approvals.find(
    (step) => step.status === "MENUNGGU" || step.status === "KLARIFIKASI",
  );
  const isAdmin = viewerRole === "ADMIN";
  const canDecide =
    detail?.status === "DIAJUKAN" &&
    activeStep?.status === "MENUNGGU" &&
    activeStep.approverRole === viewerRole;
  const canAnswer =
    detail?.status === "PERLU_KLARIFIKASI" &&
    (isAdmin || detail.requestedBy.id === viewerId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        detail
          ? `Detail FPB ${detail.formNumber ?? detail.requestNumber}`
          : "Detail FPB"
      }
      description={
        detail ? `Dibuat ${formatDateTimeWib(detail.createdAt)}` : undefined
      }
      size="xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <PrintButton href={`/print/fpb/${requestId}?source=budget`} />
          <Button variant="outline" type="button" onClick={onClose}>
            Tutup
          </Button>
        </div>
      }
    >
      {loading ? (
        <p className="py-8 text-center text-sm text-slate-500">Memuat FPB…</p>
      ) : !detail ? (
        <Alert tone="danger" title="Gagal memuat FPB">
          {error ?? "Data FPB tidak ditemukan."}
        </Alert>
      ) : (
        <div className="space-y-4">
          {error ? (
            <Alert tone="danger" title="Aksi gagal">
              {error}
            </Alert>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <BudgetFpbKindBadge kind={detail.kind} />
            <BudgetFpbStatusBadge status={detail.status} />
            <span className="text-xs text-slate-600">
              {detail.project.code} — {detail.project.name}
            </span>
          </div>

          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Pemohon
              </p>
              <p className="mt-1 font-medium text-slate-900">
                {detail.requestedBy.name}
              </p>
              <BudgetFpbRoleBadge role={detail.requestedBy.role} />
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Volume
              </p>
              <p className="mt-1 font-medium text-slate-900">
                {detail.qtyByUom.length === 0
                  ? "—"
                  : detail.qtyByUom
                      .map((row) => `${formatDecimal(row.qty)} ${row.uom}`)
                      .join(" · ")}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Item
              </p>
              <p className="mt-1 font-medium text-slate-900">
                {detail.items.length} baris
              </p>
            </div>
          </div>

          {detail.notes ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Catatan
              </p>
              <p className="mt-1 whitespace-pre-line text-slate-800">
                {detail.notes}
              </p>
            </div>
          ) : null}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                  <th scope="col" className="px-2 py-2.5 font-semibold">
                    Material
                  </th>
                  <th scope="col" className="px-2 py-2.5 font-semibold">
                    Spesifikasi
                  </th>
                  <th scope="col" className="px-2 py-2.5 font-semibold">
                    UOM
                  </th>
                  <th
                    scope="col"
                    className="px-2 py-2.5 text-right font-semibold"
                  >
                    Qty
                  </th>
                </tr>
              </thead>
              <tbody>
                {detail.items.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="px-2 py-2.5">
                      <p className="font-medium text-slate-900">
                        {item.materialName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {item.materialCode}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 text-slate-700">
                      {item.specification || "—"}
                    </td>
                    <td className="px-2 py-2.5 text-slate-700">{item.uom}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-slate-900">
                      {formatDecimal(item.qtyRequested)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <h4 className="text-sm font-semibold text-slate-900">
              Riwayat Approval
            </h4>
            <ol className="mt-2 space-y-2">
              {detail.approvals.length === 0 ? (
                <li className="text-sm text-slate-600">
                  Belum ada tahap approval. Ajukan FPB untuk memulai.
                </li>
              ) : (
                detail.approvals.map((step, index) => {
                  const isCurrent = activeStep?.id === step.id;

                  return (
                    <li
                      key={step.id}
                      className={cn(
                        "rounded-lg border px-3 py-2",
                        isCurrent
                          ? "border-indigo-300 bg-indigo-50"
                          : "border-slate-200 bg-white",
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="grid size-6 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white">
                          {index + 1}
                        </span>
                        <BudgetFpbRoleBadge role={step.approverRole} />
                        <BudgetFpbStepStatusBadge status={step.status} />
                        {isCurrent ? (
                          <span className="text-xs font-medium text-indigo-700">
                            Tahap saat ini
                          </span>
                        ) : null}
                      </div>
                      {step.note ? (
                        <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700">
                          {step.note}
                        </p>
                      ) : null}
                      {step.decidedAt ? (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Diputuskan {formatDateTimeWib(step.decidedAt)}
                          {step.decidedBy ? ` oleh ${step.decidedBy.name}` : ""}
                        </p>
                      ) : null}
                    </li>
                  );
                })
              )}
            </ol>
          </div>

          {detail.status === "DRAFT" && isAdmin ? (
            <div className="flex flex-wrap gap-2 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
              <Button
                type="button"
                size="sm"
                loading={submitting}
                onClick={() => runAction("submit")}
                leadingIcon={<Send aria-hidden className="size-4" />}
              >
                Ajukan FPB
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={submitting}
                onClick={() => runAction("cancel")}
              >
                Batalkan
              </Button>
              {onEdit ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => onEdit(detail)}
                >
                  Ubah
                </Button>
              ) : null}
            </div>
          ) : null}

          {detail.status === "DITOLAK" && isAdmin && onEdit ? (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={submitting}
                onClick={() => onEdit(detail)}
              >
                Ubah (Revisi)
              </Button>
            </div>
          ) : null}

          {detail.status === "DISETUJUI" && isAdmin ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={submitting}
                disabled={submitting}
                onClick={() => {
                  const resetReason = window.prompt(
                    "Alasan pengembalian FPB ke draft oleh ADMIN (wajib):",
                  );
                  if (resetReason?.trim()) void runAction("resetDraft", resetReason.trim());
                }}
              >
                Kembalikan ke Draft (Admin)
              </Button>
            </div>
          ) : null}

          {detail.status === "DIAJUKAN" && activeStep?.status === "MENUNGGU" ? (
            <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <BudgetFpbRoleBadge role={activeStep.approverRole} />
                <p className="text-sm font-semibold text-slate-900">
                  Keputusan tahap {activeStep.step}
                </p>
              </div>

              {canDecide ? (
                <>
                  <Field
                    label="Catatan keputusan"
                    hint="Wajib untuk Tolak atau Minta Klarifikasi."
                  >
                    <Textarea
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="Alasan persetujuan, temuan qty, atau pertanyaan klarifikasi."
                    />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="success"
                      loading={submitting}
                      onClick={() => runAction("approve", reason)}
                      leadingIcon={
                        <ShieldCheck aria-hidden className="size-4" />
                      }
                    >
                      Setujui
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={submitting || !reason.trim()}
                      onClick={() => runAction("clarify", reason)}
                    >
                      Minta Klarifikasi
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      disabled={submitting || !reason.trim()}
                      onClick={() => runAction("reject", reason)}
                      leadingIcon={<XCircle aria-hidden className="size-4" />}
                    >
                      Tolak
                    </Button>
                  </div>
                </>
              ) : (
                <p className="text-sm text-slate-700">
                  Menunggu keputusan {activeStep.approverRole}.
                </p>
              )}

              {isAdmin ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={submitting}
                  onClick={() => runAction("cancel")}
                >
                  Batalkan FPB
                </Button>
              ) : null}
            </div>
          ) : null}

          {detail.status === "PERLU_KLARIFIKASI" ? (
            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
              <p className="text-sm font-semibold text-slate-900">
                Menunggu jawaban pengaju
              </p>
              {canAnswer ? (
                <>
                  <Field label="Jawaban klarifikasi">
                    <Textarea
                      value={answer}
                      onChange={(event) => setAnswer(event.target.value)}
                      placeholder="Penjelasan material, referensi penawaran, atau koreksi qty."
                    />
                  </Field>
                  <Button
                    type="button"
                    size="sm"
                    loading={submitting}
                    disabled={!answer.trim()}
                    onClick={() => runAction("answer", answer)}
                    leadingIcon={<Send aria-hidden className="size-4" />}
                  >
                    Kirim Jawaban
                  </Button>
                </>
              ) : (
                <p className="text-sm text-slate-700">
                  Hanya pengaju atau ADMIN yang dapat menjawab klarifikasi.
                </p>
              )}
            </div>
          ) : null}

          {detail.status === "DISETUJUI" ||
          detail.status === "DITOLAK" ||
          detail.status === "DIBATALKAN" ? (
            <Alert
              tone={
                detail.status === "DISETUJUI"
                  ? "success"
                  : detail.status === "DITOLAK"
                    ? "danger"
                    : "warning"
              }
              title={
                detail.status === "DISETUJUI"
                  ? "FPB disetujui penuh"
                  : detail.status === "DITOLAK"
                    ? "FPB ditolak"
                    : "FPB dibatalkan"
              }
            >
              {detail.status === "DISETUJUI"
                ? "Seluruh tahap approval selesai."
                : detail.status === "DITOLAK"
                  ? detail.rejectedReason ||
                    "Dokumen berhenti pada tahap yang menolak."
                  : "Dokumen tidak ditindaklanjuti."}
            </Alert>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
