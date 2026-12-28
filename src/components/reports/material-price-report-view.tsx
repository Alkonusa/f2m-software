"use client";

import { useState } from "react";
import { BarChart3, Search, Tags } from "lucide-react";

import { Alert, EmptyState } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { apiRequest, errorMessage } from "@/lib/api";
import type {
  MaterialPriceMaterialDTO,
  MaterialPriceRowDTO,
} from "@/server/services/reportService";

const CATEGORY_LABEL: Record<string, string> = {
  UTAMA: "Material Utama",
  BANTU: "Material Bantu",
};

const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});
const tgl = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

type MaterialsResponse = {
  materials: MaterialPriceMaterialDTO[];
  hasMore: boolean;
};
type PricesResponse = { rows: MaterialPriceRowDTO[]; hasMore: boolean };

export function MaterialPriceReportView() {
  const { toast } = useToast();
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [materials, setMaterials] = useState<MaterialPriceMaterialDTO[] | null>(
    null,
  );
  const [materialsHasMore, setMaterialsHasMore] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [prices, setPrices] = useState<PricesResponse | null>(null);
  const [busy, setBusy] = useState<"materials" | "prices" | null>(null);

  const resetBelowFilters = () => {
    setMaterials(null);
    setSelected([]);
    setPrices(null);
  };

  async function cariMaterial() {
    if (busy) return;
    if (!category && !q.trim()) {
      toast("warning", "Isi kategori atau deskripsi material terlebih dahulu.");
      return;
    }
    setBusy("materials");
    resetBelowFilters();
    try {
      const params = new URLSearchParams();
      if (category) params.set("category", category);
      if (q.trim()) params.set("q", q.trim());
      const data = await apiRequest<MaterialsResponse>(
        `/api/reports/material-price/materials?${params}`,
      );
      setMaterials(data.materials);
      setMaterialsHasMore(data.hasMore);
    } catch (error) {
      toast("danger", errorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  async function cariHarga() {
    if (busy || selected.length === 0) return;
    setBusy("prices");
    setPrices(null);
    try {
      const data = await apiRequest<PricesResponse>(
        `/api/reports/material-price/prices?materialIds=${selected.join(",")}`,
      );
      setPrices(data);
    } catch (error) {
      toast("danger", errorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  function toggle(id: string) {
    setPrices(null);
    setSelected((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : [...s, id],
    );
  }

  const materialName = new Map((materials ?? []).map((m) => [m.id, m.name]));

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700 ring-1 ring-sky-200">
          <BarChart3 className="h-3.5 w-3.5" /> Laporan / Material Price
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Laporan Material Price
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Cari harga satuan material dari PO yang sudah disetujui di semua
          proyek yang dapat Anda akses, diurutkan dari tanggal PO terbaru.
        </p>
      </div>

      <Card>
        <CardHeader
          title="Cari Material"
          description="Maksimal 10 material ditampilkan."
        />
        <CardBody>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Kategori Material">
              <Select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  resetBelowFilters();
                }}
              >
                <option value="">Semua Kategori</option>
                <option value="UTAMA">Material Utama</option>
                <option value="BANTU">Material Bantu</option>
              </Select>
            </Field>
            <Field label="Deskripsi Material" className="min-w-64 flex-1">
              <Input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  resetBelowFilters();
                }}
                onKeyDown={(e) => e.key === "Enter" && cariMaterial()}
                placeholder="Nama atau kode material, mis. besi beton"
              />
            </Field>
            <Button
              type="button"
              onClick={cariMaterial}
              loading={busy === "materials"}
              leadingIcon={<Search className="size-4" />}
            >
              Cari Material
            </Button>
          </div>
        </CardBody>
      </Card>

      {materials && (
        <Card>
          <CardHeader
            title="Pilih Material"
            description={`${selected.length} dipilih.`}
            action={
              <Button
                type="button"
                onClick={cariHarga}
                disabled={selected.length === 0}
                loading={busy === "prices"}
                leadingIcon={<Tags className="size-4" />}
              >
                Cari Harga Material
              </Button>
            }
          />
          <CardBody>
            {materials.length === 0 ? (
              <EmptyState
                title="Material tidak ditemukan"
                description="Persempit kategori atau perbaiki deskripsi material."
              />
            ) : (
              <>
                {materialsHasMore && (
                  <Alert tone="warning" title="Hasil dibatasi 10 material">
                    Hanya 10 material pertama yang ditampilkan. Persempit
                    kategori atau deskripsi untuk melihat material lain.
                  </Alert>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-3">Pilih</th>
                        <th className="px-3 py-3">Kode</th>
                        <th className="px-3 py-3">Nama Material</th>
                        <th className="px-3 py-3">Kategori</th>
                        <th className="px-3 py-3">Satuan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {materials.map((m) => (
                        <tr key={m.id} className="border-t border-slate-100">
                          <td className="px-3 py-3">
                            <input
                              type="checkbox"
                              checked={selected.includes(m.id)}
                              onChange={() => toggle(m.id)}
                              aria-label={`Pilih ${m.name}`}
                            />
                          </td>
                          <td className="px-3 py-3">{m.code}</td>
                          <td className="px-3 py-3 font-medium text-slate-900">
                            {m.name}
                          </td>
                          <td className="px-3 py-3">
                            <Badge tone="neutral">
                              {CATEGORY_LABEL[m.category] ?? m.category}
                            </Badge>
                          </td>
                          <td className="px-3 py-3">{m.unit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </CardBody>
        </Card>
      )}

      {prices && (
        <Card>
          <CardHeader
            title="Harga Material"
            description="PO disetujui, tanggal terbaru di atas. Harga satuan sebelum diskon."
          />
          <CardBody>
            {prices.rows.length === 0 ? (
              <EmptyState
                title="Belum ada harga"
                description="Material terpilih belum pernah ada di PO yang disetujui."
              />
            ) : (
              <>
                {prices.hasMore && (
                  <Alert tone="warning" title="Hasil dibatasi 20 baris">
                    Menampilkan 20 harga terbaru. Kurangi material yang dipilih
                    untuk melihat harga lainnya.
                  </Alert>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-3">Material</th>
                        <th className="px-3 py-3">No. PO</th>
                        <th className="px-3 py-3">Tanggal PO</th>
                        <th className="px-3 py-3">Supplier</th>
                        <th className="px-3 py-3">Proyek</th>
                        <th className="px-3 py-3 text-right">Harga Satuan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prices.rows.map((r, i) => (
                        <tr
                          key={`${r.poNumber}-${r.materialId}-${i}`}
                          className="border-t border-slate-100"
                        >
                          <td className="px-3 py-3 font-medium text-slate-900">
                            {materialName.get(r.materialId) ?? r.materialId}
                          </td>
                          <td className="px-3 py-3">{r.poNumber}</td>
                          <td className="px-3 py-3">
                            {tgl.format(new Date(`${r.poDate}T00:00:00Z`))}
                          </td>
                          <td className="px-3 py-3">{r.supplierName}</td>
                          <td className="px-3 py-3">
                            {r.projectCode} — {r.projectName}
                          </td>
                          <td className="px-3 py-3 text-right">
                            {rupiah.format(Number(r.unitPrice))} / {r.uom}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
