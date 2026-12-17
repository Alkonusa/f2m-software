"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { apiRequest, errorMessage, fieldErrorMessage } from "@/lib/api";
import type { ProcurementBudgetItemDTO } from "@/lib/dto";
import { formatDate } from "@/lib/format";
import { PoPaymentTermsEditor } from "./po-payment-terms-editor";

type PurchaseOrderRow = ProcurementBudgetItemDTO["purchaseOrders"][number];

function sanitizeDecimalInput(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, "");
  if (!trimmed) return "";
  // Hapus pemisah ribuan titik jika format ribuan Indonesia (misal 15.000.000 -> 15000000)
  // dan ubah koma desimal menjadi titik (misal 20,5 -> 20.5)
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(trimmed)) {
    return trimmed.replace(/\./g, "").replace(",", ".");
  }
  if (/^\d+,\d+$/.test(trimmed)) {
    return trimmed.replace(",", ".");
  }
  return trimmed.replace(/,/g, "");
}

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
  const [settlementTermDays, setSettlementTermDays] = useState(
    String(purchaseOrder?.settlementTermDays ?? 30),
  );
  const [productionLeadDays, setProductionLeadDays] = useState(
    String(purchaseOrder?.productionLeadDays ?? 14),
  );
  const [mosTargetDate, setMosTargetDate] = useState(
    purchaseOrder?.mosTargetDate ?? "",
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Sinkronkan ulang state setiap kali modal dibuka atau item PO berubah
  useEffect(() => {
    if (!open) return;
    setPoNumber(purchaseOrder?.poNumber ?? "");
    setIsForecast(purchaseOrder?.isForecast ?? true);
    setBrand(purchaseOrder?.brand ?? "");
    setSupplierName(purchaseOrder?.supplierName ?? "");
    setPoValue(purchaseOrder ? String(Number(purchaseOrder.poValue)) : "");
    setDpPercentage(
      purchaseOrder ? String(Number(purchaseOrder.dpPercentage)) : "20",
    );
    setSettlementTermDays(String(purchaseOrder?.settlementTermDays ?? 30));
    setProductionLeadDays(String(purchaseOrder?.productionLeadDays ?? 14));
    setMosTargetDate(purchaseOrder?.mosTargetDate ?? "");
    setError(null);
    setLoading(false);
  }, [open, purchaseOrder]);

  const detailsOnly = !canEditDetails && canEditMos;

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
    const cleanSettlement =
      settlementTermDays.trim() === "" ? 0 : Number(settlementTermDays);
    const cleanLeadDays =
      productionLeadDays.trim() === "" ? 0 : Number(productionLeadDays);

    if (canEditDetails) {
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
      if (Number.isNaN(cleanSettlement) || cleanSettlement < 0) {
        fail(new Error("Termin pelunasan (hari) tidak valid."));
        return;
      }
      if (Number.isNaN(cleanLeadDays) || cleanLeadDays < 0) {
        fail(new Error("Lead-time produksi (hari) tidak valid."));
        return;
      }
    }

    setLoading(true);

    const payload: Record<string, unknown> = { budgetItemId: budgetItem.id };

    if (canEditDetails) {
      payload.poNumber = poNumber.trim() === "" ? null : poNumber.trim();
      payload.isForecast = isForecast;
      payload.brand = brand.trim() === "" ? null : brand.trim();
      payload.supplierName =
        supplierName.trim() === "" ? null : supplierName.trim();
      payload.poValue = cleanPoValue;
      payload.dpPercentage = cleanDp;
      payload.settlementTermDays = Math.trunc(cleanSettlement);
      payload.productionLeadDays = Math.trunc(cleanLeadDays);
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
          ? "Target MOS berhasil diperbarui. Milestone dan jadwal pembayaran telah dihitung ulang."
          : purchaseOrder
            ? "Item PO berhasil diperbarui."
            : "Item PO berhasil ditambahkan.",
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={title}
      description={
        detailsOnly
          ? "Role LAPANGAN hanya diizinkan mengubah tanggal target MOS."
          : "Milestone dan jadwal cash out dihitung otomatis saat target MOS disimpan. Setelah PO tersimpan, termin pembayaran fleksibel dapat diatur pada bagian Termin Pembayaran."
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

        {canEditDetails ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Status PO">
              <Select
                value={isForecast ? "FORECAST" : "RESMI"}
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
                onChange={(event) => setBrand(event.target.value)}
              />
            </Field>
            <Field
              label="Supplier"
              error={fieldErrorMessage(error, "supplierName")}
            >
              <Input
                value={supplierName}
                onChange={(event) => setSupplierName(event.target.value)}
              />
            </Field>
            <Field
              label="Nilai PO (Rp)"
              required
              hint="Contoh: 15000000"
              error={fieldErrorMessage(error, "poValue")}
            >
              <Input
                value={poValue}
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
                onChange={(event) => setDpPercentage(event.target.value)}
                inputMode="decimal"
              />
            </Field>
            <Field
              label="Termin Pelunasan (hari)"
              error={fieldErrorMessage(error, "settlementTermDays")}
            >
              <Input
                type="number"
                min={0}
                max={365}
                value={settlementTermDays}
                onChange={(event) => setSettlementTermDays(event.target.value)}
              />
            </Field>
            <Field
              label="Lead-Time Produksi (hari)"
              error={fieldErrorMessage(error, "productionLeadDays")}
            >
              <Input
                type="number"
                min={0}
                max={365}
                value={productionLeadDays}
                onChange={(event) => setProductionLeadDays(event.target.value)}
              />
            </Field>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Target MOS (tanggal material siap)"
            hint={
              canEditMos
                ? "Menentukan 5 milestone backward scheduling."
                : "Hanya role LAPANGAN/ADMIN yang dapat mengubah tanggal ini."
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
          {purchaseOrder ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
              <p className="font-semibold text-slate-700">Milestone saat ini</p>
              <p className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5">
                <span>
                  Approval:{" "}
                  {formatDate(purchaseOrder.milestones.maxApprovalDate)}
                </span>
                <span>
                  PO: {formatDate(purchaseOrder.milestones.maxPoDate)}
                </span>
                <span>
                  DP: {formatDate(purchaseOrder.milestones.dpDueDate)}
                </span>
                <span>
                  Giro: {formatDate(purchaseOrder.milestones.giroDate)}
                </span>
                <span className="col-span-2">
                  Pelunasan:{" "}
                  {formatDate(purchaseOrder.milestones.settlementDueDate)}
                </span>
              </p>
            </div>
          ) : null}
        </div>

        {purchaseOrder && canEditDetails ? (
          <PoPaymentTermsEditor
            projectId={projectId}
            purchaseOrder={purchaseOrder}
            onSaved={onSaved}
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
  );
}
