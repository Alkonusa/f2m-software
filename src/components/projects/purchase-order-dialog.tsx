"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { apiRequest, errorMessage, fieldErrorMessage } from "@/lib/api";
import type { ApprovedPurchaseOrderOptionDTO, ProcurementBudgetItemDTO } from "@/lib/dto";
import { formatCurrency } from "@/lib/format";
import {
  PoPaymentTermsFields,
  defaultDraftTerms,
  draftsToPayload,
  toDraftTerm,
  validateDraftTerms,
  type DraftTerm,
} from "./po-payment-terms-editor";
import { SupplierPickerModal } from "./supplier-picker-modal";
import { sanitizeDecimalInput } from "@/lib/decimal-input";

type PurchaseOrderRow = ProcurementBudgetItemDTO["purchaseOrders"][number];

export function PurchaseOrderDialog({
  open,
  onClose,
  projectId,
  budgetItem,
  purchaseOrder,
  canEditDetails,
  canEditMos,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  budgetItem: ProcurementBudgetItemDTO;
  purchaseOrder?: PurchaseOrderRow;
  canEditDetails: boolean;
  canEditMos: boolean;
  onSaved?: (message: string) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [poNumber, setPoNumber] = useState(purchaseOrder?.poNumber ?? "");
  const [isForecast, setIsForecast] = useState(
    purchaseOrder?.isForecast ?? true,
  );
  const [brand, setBrand] = useState(purchaseOrder?.brand ?? "");
  const [supplierName, setSupplierName] = useState(
    purchaseOrder?.supplierName ?? "",
  );
  const [poValue, setPoValue] = useState(
    purchaseOrder ? String(Number(purchaseOrder.poValue)) : "",
  );
  const [dpPercentage, setDpPercentage] = useState(
    purchaseOrder ? String(Number(purchaseOrder.dpPercentage)) : "20",
  );
  const [mosTargetDate, setMosTargetDate] = useState(
    purchaseOrder?.mosTargetDate ?? "",
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [supplierPickerOpen, setSupplierPickerOpen] = useState(false);
  const [masterOptions, setMasterOptions] = useState<ApprovedPurchaseOrderOptionDTO[]>([]);
  const [selectedMasterId, setSelectedMasterId] = useState("");
  const [linking, setLinking] = useState(false);
  const [masterError, setMasterError] = useState<unknown>(null);
  const [termDrafts, setTermDrafts] = useState<DraftTerm[]>([]);
  // Termin yang sudah diedit manual tidak ditimpa ulang saat DP berubah.
  const [termsTouched, setTermsTouched] = useState(false);
  const supplierTriggerId = useId();
  const linkedToMaster = Boolean(purchaseOrder?.purchaseOrderId);

  // Sinkronkan ulang state setiap kali modal dibuka atau item PO berubah
  useEffect(() => {
    if (!open) return;
    setSupplierPickerOpen(false);
    setMasterOptions([]);
    setSelectedMasterId("");
    setMasterError(null);
    setLinking(false);
    setPoNumber(purchaseOrder?.poNumber ?? "");
    setIsForecast(purchaseOrder?.isForecast ?? true);
    setBrand(purchaseOrder?.brand ?? "");
    setSupplierName(purchaseOrder?.supplierName ?? "");
    setPoValue(purchaseOrder ? String(Number(purchaseOrder.poValue)) : "");
    setDpPercentage(
      purchaseOrder ? String(Number(purchaseOrder.dpPercentage)) : "20",
    );
    setMosTargetDate(purchaseOrder?.mosTargetDate ?? "");
    setTermsTouched(false);
    setTermDrafts(
      purchaseOrder
        ? purchaseOrder.paymentTerms.map(toDraftTerm)
        : defaultDraftTerms(20),
    );
    setError(null);
    setLoading(false);
  }, [open, purchaseOrder]);

  useEffect(() => {
    // Mode buat: pilih PO Master hanya untuk yang boleh mengisi detail PO.
    if (!open || linkedToMaster) return;
    if (!purchaseOrder && !canEditDetails) return;

    let cancelled = false;
    setMasterError(null);
    setSelectedMasterId("");

    void (async () => {
      try {
        const response = await apiRequest<{
          options: ApprovedPurchaseOrderOptionDTO[];
        }>(`/api/purchasing/po/options?projectId=${projectId}`);
        if (!cancelled) setMasterOptions(response?.options ?? []);
      } catch (caught: unknown) {
        if (!cancelled) setMasterError(caught);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, purchaseOrder, linkedToMaster, projectId, canEditDetails]);

  const detailsOnly = !canEditDetails && canEditMos;
  const isCreate = !purchaseOrder;
  const masterLocked = isCreate && selectedMasterId !== "";

  const handleMasterChange = (value: string) => {
    setSelectedMasterId(value);
    if (!isCreate) return;

    const master = masterOptions.find((option) => option.id === value) ?? null;
    if (master) {
      setPoNumber(master.poNumber);
      setSupplierName(master.supplierName ?? "");
      setBrand(master.brand ?? "");
      setPoValue(String(Number(master.totalAmount)));
      setIsForecast(false);
      return;
    }

    // Pilihan dikosongkan: kembali ke default mode buat.
    setPoNumber("");
    setSupplierName("");
    setBrand("");
    setPoValue("");
    setIsForecast(true);
  };

  const handleDpChange = (value: string) => {
    setDpPercentage(value);
    if (!purchaseOrder && !termsTouched) {
      setTermDrafts(defaultDraftTerms(Number(sanitizeDecimalInput(value))));
    }
  };
  const handleTermDraftsChange = (drafts: DraftTerm[]) => {
    setTermsTouched(true);
    setTermDrafts(drafts);
  };
  const linkMaster = async () => {
    if (!purchaseOrder || !selectedMasterId || linking) return;

    setLinking(true);
    setMasterError(null);

    try {
      await apiRequest(
        `/api/projects/${projectId}/procurement/${purchaseOrder.id}/link-master`,
        {
          method: "POST",
          body: JSON.stringify({ purchaseOrderId: selectedMasterId }),
        },
      );
      onSaved?.("PO Master berhasil ditautkan. Nilai PO terkunci; atur MOS dan termin.");
      onClose();
      router.refresh();
    } catch (caught) {
      setMasterError(caught);
    } finally {
      setLinking(false);
    }
  };

  const fail = (caught: unknown) => {
    setError(caught);
    toast('danger', errorMessage(caught));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setError(null);

    const cleanPoValue = sanitizeDecimalInput(poValue);
    const cleanDp = sanitizeDecimalInput(dpPercentage) || "0";

    if (canEditDetails && !linkedToMaster) {
      if (!isForecast && poNumber.trim() === "") {
        fail(
          new Error("Nomor PO wajib diisi jika status dipilih PO RESMI."),
        );
        return;
      }
      if (
        !cleanPoValue ||
        Number.isNaN(Number(cleanPoValue)) ||
        Number(cleanPoValue) <= 0
      ) {
        fail(new Error("Nilai PO harus berupa angka lebih besar dari 0."));
        return;
      }
      if (
        Number.isNaN(Number(cleanDp)) ||
        Number(cleanDp) < 0 ||
        Number(cleanDp) > 100
      ) {
        fail(new Error("Persentase DP harus di antara 0 sampai 100."));
        return;
      }
    }
    if (canEditDetails) {
      const termError = validateDraftTerms(termDrafts);
      if (termError) {
        fail(new Error(termError));
        return;
      }
    }

    setLoading(true);

    const payload: Record<string, unknown> = { budgetItemId: budgetItem.id };

    if (canEditDetails && !linkedToMaster) {
      payload.poNumber = poNumber.trim() === "" ? null : poNumber.trim();
      payload.isForecast = isForecast;
      payload.brand = brand.trim() === "" ? null : brand.trim();
      payload.supplierName =
        supplierName.trim() === "" ? null : supplierName.trim();
      payload.poValue = cleanPoValue;
      payload.dpPercentage = cleanDp;
      if (isCreate && selectedMasterId !== "") {
        payload.purchaseOrderId = selectedMasterId;
      }
    }
    if (canEditDetails) {
      payload.terms = draftsToPayload(termDrafts);
    }

    if (canEditMos) {
      payload.mosTargetDate =
        mosTargetDate.trim() === "" ? null : mosTargetDate.trim();
    }

    try {
      if (purchaseOrder) {
        await apiRequest(
          `/api/projects/${projectId}/procurement/${purchaseOrder.id}`,
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          },
        );
      } else {
        await apiRequest(`/api/projects/${projectId}/procurement`, {
          method: "POST",
          body: JSON.stringify({ entity: "purchaseOrder", payload }),
        });
      }

      onSaved?.(
        detailsOnly
          ? "Target MOS berhasil diperbarui."
          : purchaseOrder
            ? "Item PO berhasil diperbarui."
            : masterLocked
              ? "Item PO berhasil dibuat dari PO Master beserta termin pembayarannya."
              : "Item PO berhasil ditambahkan beserta termin pembayarannya.",
      );
      onClose();
      router.refresh();
    } catch (caught) {
      fail(caught);
    } finally {
      setLoading(false);
    }
  };

  const title = purchaseOrder
    ? detailsOnly
      ? "Perbarui Target MOS"
      : "Ubah Item PO"
    : "Tambah Item PO";

  // Saat pemilih supplier terbuka di atas modal PO, Escape/closing hanya
  // menutup pemilih supplier saja.
  const handleModalClose = () => {
    if (supplierPickerOpen) return;
    onClose();
  };

  const hasSupplier = supplierName.trim() !== "";

  return (
    <>
    <Modal
      open={open}
      onClose={handleModalClose}
      size="lg"
      title={title}
      description={
        detailsOnly
          ? "Role PIC/PM Proyek hanya diizinkan mengubah tanggal target MOS."
          : "Target MOS hanya penanda material. Tanggal bayar DP, pelunasan, CBD, atau termin lain diatur Purchasing pada bagian Termin Pembayaran di formulir ini."
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {error ? (
          <Alert tone="danger" title="Gagal menyimpan PO">
            {errorMessage(error)}
          </Alert>
        ) : null}

        <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <p className="font-semibold text-slate-700">
            {budgetItem.divisionCode} • {budgetItem.itemCode} —{" "}
            {budgetItem.description}
          </p>
          <p className="mt-0.5">
            Pagu PB {budgetItem.pbBudgetValue} • terpakai PO{" "}
            {budgetItem.aggregate.totalPoValue} • sisa{" "}
            {budgetItem.aggregate.variance}
          </p>
        </div>

        {!linkedToMaster && (purchaseOrder !== undefined || canEditDetails) ? (
          <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/60 p-3">
            <p className="text-sm font-semibold text-slate-800">PO Master Purchasing</p>
            <p className="text-xs text-slate-600">
              {isCreate
                ? "Pilih PO yang sudah disetujui Direksi. Nomor PO, supplier, brand, nilai PO, dan status akan mengikuti master dan terkunci saat PO disimpan."
                : "Pilih PO yang sudah disetujui Direksi. Setelah tertaut, supplier, brand, dan nilai PO mengikuti master dan tidak dapat diubah; hanya MOS dan termin yang dikelola di sini."}
            </p>
            {masterError ? (
              <Alert tone="danger" title="Gagal memuat PO Master">
                {errorMessage(masterError)}
              </Alert>
            ) : null}
            {masterOptions.length === 0 ? (
              <p className="text-xs text-slate-600">
                Belum ada PO disetujui yang belum tertaut untuk proyek ini.
              </p>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select
                  aria-label="Pilih PO Master"
                  value={selectedMasterId}
                  onChange={(event) => handleMasterChange(event.target.value)}
                >
                  <option value="">Pilih PO Master…</option>
                  {masterOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.poNumber} • {option.supplierName} •{" "}
                      {formatCurrency(option.totalAmount)}
                    </option>
                  ))}
                </Select>
                {purchaseOrder ? (
                  <Button
                    type="button"
                    onClick={linkMaster}
                    loading={linking}
                    disabled={!selectedMasterId}
                  >
                    Tautkan
                  </Button>
                ) : null}
              </div>
            )}
            {masterLocked ? (
              <Alert tone="info" title="Field PO dikunci dari PO Master">
                Nomor PO, supplier, brand, nilai PO, dan status mengikuti PO Master
                yang dipilih. Kosongkan pilihan untuk mengisi manual.
              </Alert>
            ) : null}
          </div>
        ) : null}

        {linkedToMaster ? (
          <Alert tone="success" title="PO Master sudah tertaut">
            Nilai PO disalin penuh dan terkunci. Perubahan hanya pada target MOS dan termin
            pembayaran.
          </Alert>
        ) : null}

        {canEditDetails && !linkedToMaster ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Status PO">
              <Select
                value={isForecast ? "FORECAST" : "RESMI"}
                disabled={masterLocked}
                onChange={(event) =>
                  setIsForecast(event.target.value === "FORECAST")
                }
              >
                <option value="FORECAST">FORECAST (estimasi)</option>
                <option value="RESMI">PO RESMI (bernomor)</option>
              </Select>
            </Field>
            <Field
              label="Nomor PO"
              hint={
                isForecast
                  ? "Opsional untuk PO forecast."
                  : "Wajib untuk PO resmi."
              }
              error={fieldErrorMessage(error, "poNumber")}
            >
              <Input
                value={poNumber}
                disabled={masterLocked}
                onChange={(event) => setPoNumber(event.target.value)}
                placeholder="PO/F2M/2026/001"
              />
            </Field>
            <Field
              label="Merk / Brand"
              error={fieldErrorMessage(error, "brand")}
            >
              <Input
                value={brand}
                disabled={masterLocked}
                onChange={(event) => setBrand(event.target.value)}
              />
            </Field>
            <Field
              label="Supplier"
              htmlFor={supplierTriggerId}
              error={fieldErrorMessage(error, "supplierName")}
            >
              <button
                id={supplierTriggerId}
                type="button"
                onClick={() => setSupplierPickerOpen(true)}
                disabled={masterLocked}
                aria-haspopup="dialog"
                aria-expanded={supplierPickerOpen}
                aria-label={`Supplier: ${
                  hasSupplier ? supplierName.trim() : "belum ada supplier"
                }, ${hasSupplier ? "Edit" : "Tambah"}`}
                className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm shadow-sm outline-none transition hover:border-slate-400 focus-visible:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-200"
              >
                <span
                  className={
                    hasSupplier
                      ? "min-w-0 truncate text-slate-900"
                      : "text-slate-400"
                  }
                >
                  {hasSupplier ? supplierName.trim() : "Belum ada supplier"}
                </span>
                <span className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                  {hasSupplier ? "Edit" : "Tambah"}
                </span>
              </button>
            </Field>
            <Field
              label="Nilai PO (Rp)"
              required
              hint="Contoh: 15000000"
              error={fieldErrorMessage(error, "poValue")}
            >
              <Input
                value={poValue}
                disabled={masterLocked}
                onChange={(event) => setPoValue(event.target.value)}
                inputMode="decimal"
                required
              />
            </Field>
            <Field
              label="DP (%)"
              error={fieldErrorMessage(error, "dpPercentage")}
            >
              <Input
                value={dpPercentage}
                onChange={(event) => handleDpChange(event.target.value)}
                inputMode="decimal"
              />
            </Field>
          </div>
        ) : null}

        <Field
          label="Target MOS (tanggal material siap)"
          hint={
            canEditMos
              ? "Penanda target material tiba. Tidak lagi mengatur jadwal pembayaran."
              : "Hanya role PIC/PM Proyek atau ADMIN yang dapat mengubah tanggal ini."
          }
          error={fieldErrorMessage(error, "mosTargetDate")}
        >
          <Input
            type="date"
            value={mosTargetDate}
            onChange={(event) => setMosTargetDate(event.target.value)}
            disabled={!canEditMos}
          />
        </Field>

        {canEditDetails ? (
          <PoPaymentTermsFields
            drafts={termDrafts}
            onDraftsChange={handleTermDraftsChange}
            dpPercentage={Number(sanitizeDecimalInput(dpPercentage))}
            disabled={loading}
          />
        ) : null}

        {purchaseOrder?.heldSchedules.held ? (
          <Alert tone="warning" title="Jadwal pembayaran ditahan">
            {purchaseOrder.heldSchedules.reason ?? "Target MOS belum diisi."}{" "}
            Nominal tertahan: {purchaseOrder.heldSchedules.unassignedAmount}
          </Alert>
        ) : null}

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={loading}
          >
            Batal
          </Button>
          <Button type="submit" loading={loading}>
            Simpan PO
          </Button>
        </div>
      </form>
    </Modal>
    {canEditDetails ? (
      <SupplierPickerModal
        open={open && supplierPickerOpen}
        currentSupplierName={supplierName}
        onSelect={(name) => setSupplierName(name)}
        onClear={() => setSupplierName("")}
        onClose={() => setSupplierPickerOpen(false)}
      />
    ) : null}
    </>
  );
}
