'use client';

import Decimal from 'decimal.js';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage } from '@/lib/api';
import type { ProcurementBudgetItemDTO } from '@/lib/dto';
import { formatCurrency } from '@/lib/format';

interface SplitRow {
  poNumber: string;
  isForecast: boolean;
  brand: string;
  supplierName: string;
  poValue: string;
  dpPercentage: string;
  settlementTermDays: string;
  productionLeadDays: string;
}

function emptyRow(value: string): SplitRow {
  return {
    poNumber: '',
    isForecast: true,
    brand: '',
    supplierName: '',
    poValue: value,
    dpPercentage: '20',
    settlementTermDays: '30',
    productionLeadDays: '14',
  };
}

export function SplitPoDialog({
  open,
  onClose,
  projectId,
  budgetItem,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  budgetItem: ProcurementBudgetItemDTO;
  onSaved?: (message: string) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const remaining = new Decimal(budgetItem.aggregate.variance);
  const half = remaining.isPositive() ? remaining.dividedBy(2).toDecimalPlaces(2) : new Decimal(0);
  const [rows, setRows] = useState<SplitRow[]>(() => [
    emptyRow(half.toFixed(2)),
    emptyRow(half.toFixed(2)),
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const update = (index: number, key: keyof SplitRow, value: string | boolean) => {
    setRows((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)),
    );
  };

  const total = rows.reduce(
    (accumulator, row) => accumulator.plus(new Decimal(row.poValue === '' ? 0 : row.poValue)),
    new Decimal(0),
  );
  const variance = remaining.minus(total);
  const overAllocated = variance.isNegative();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loading) {
      return;
    }

    if (overAllocated) {
      const overError = new Error('Total nilai Split PO melebihi sisa pagu anggaran item.');
      setError(overError);
      toast('danger', overError.message);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await apiRequest(`/api/projects/${projectId}/procurement/split`, {
        method: 'POST',
        body: JSON.stringify({
          budgetItemId: budgetItem.id,
          purchaseOrders: rows.map((row) => ({
            poNumber: row.poNumber.trim() === '' ? null : row.poNumber.trim(),
            isForecast: row.isForecast,
            brand: row.brand.trim() === '' ? null : row.brand.trim(),
            supplierName: row.supplierName.trim() === '' ? null : row.supplierName.trim(),
            poValue: row.poValue.trim(),
            dpPercentage: row.dpPercentage.trim(),
            settlementTermDays: Number(row.settlementTermDays),
            productionLeadDays: Number(row.productionLeadDays),
          })),
        }),
      });

      onSaved?.(`Split PO "${budgetItem.itemCode}" tersimpan (${rows.length} PO).`);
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
      size="xl"
      title="Split PO — Pecah Satu Anggaran Menjadi Beberapa PO"
      description="Nilai PB tetap dihitung satu kali. Setiap PO baru memiliki milestone dan jadwal pembayaran sendiri."
    >
      <form onSubmit={submit} className="space-y-4">
        {error ? (
          <Alert tone="danger" title="Gagal menyimpan Split PO">
            {errorMessage(error)}
          </Alert>
        ) : null}

        <div className="grid gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 sm:grid-cols-4">
          <p>
            <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600">Pagu PB</span>
            <span className="font-semibold text-slate-800">
              {formatCurrency(budgetItem.pbBudgetValue)}
            </span>
          </p>
          <p>
            <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              PO Terpakai
            </span>
            <span className="font-semibold text-slate-800">
              {formatCurrency(budgetItem.aggregate.totalPoValue)}
            </span>
          </p>
          <p>
            <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Sisa Anggaran
            </span>
            <span className="font-semibold text-slate-800">{formatCurrency(remaining.toFixed(2))}</span>
          </p>
          <p>
            <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Nilai Split Ini
            </span>
            <span
              className={`font-semibold ${overAllocated ? 'text-rose-600' : 'text-emerald-700'}`}
            >
              {formatCurrency(total.toFixed(2))}
            </span>
          </p>
        </div>

        <div className="space-y-3">
          {rows.map((row, index) => (
            <div key={index} className="rounded-lg border border-slate-200 p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  PO #{index + 1}
                </p>
                {rows.length > 1 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
                  >
                    Hapus baris
                  </Button>
                ) : null}
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Status">
                  <Select
                    value={row.isForecast ? 'FORECAST' : 'RESMI'}
                    onChange={(event) =>
                      update(index, 'isForecast', event.target.value === 'FORECAST')
                    }
                  >
                    <option value="FORECAST">FORECAST</option>
                    <option value="RESMI">PO RESMI</option>
                  </Select>
                </Field>
                <Field label="Nomor PO">
                  <Input
                    value={row.poNumber}
                    onChange={(event) => update(index, 'poNumber', event.target.value)}
                  />
                </Field>
                <Field label="Nilai PO (Rp)" required>
                  <Input
                    value={row.poValue}
                    onChange={(event) => update(index, 'poValue', event.target.value)}
                    inputMode="decimal"
                    required
                  />
                </Field>
                <Field label="Merk">
                  <Input
                    value={row.brand}
                    onChange={(event) => update(index, 'brand', event.target.value)}
                  />
                </Field>
                <Field label="Supplier">
                  <Input
                    value={row.supplierName}
                    onChange={(event) => update(index, 'supplierName', event.target.value)}
                  />
                </Field>
                <Field label="DP (%)">
                  <Input
                    value={row.dpPercentage}
                    onChange={(event) => update(index, 'dpPercentage', event.target.value)}
                    inputMode="decimal"
                  />
                </Field>
                <Field label="Termin Pelunasan (hari)">
                  <Input
                    type="number"
                    min={0}
                    max={365}
                    value={row.settlementTermDays}
                    onChange={(event) => update(index, 'settlementTermDays', event.target.value)}
                  />
                </Field>
                <Field label="Lead-Time Produksi (hari)">
                  <Input
                    type="number"
                    min={0}
                    max={365}
                    value={row.productionLeadDays}
                    onChange={(event) => update(index, 'productionLeadDays', event.target.value)}
                  />
                </Field>
                <div className="flex items-end">
                  <p className="text-xs text-slate-600">
                    Sisa setelah baris ini:{' '}
                    <span
                      className={
                        variance.isNegative() ? 'font-semibold text-rose-600' : 'font-semibold'
                      }
                    >
                      {formatCurrency(variance.toFixed(2))}
                    </span>
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setRows((current) => [
              ...current,
              emptyRow(new Decimal(0).toFixed(2)),
            ])
          }
        >
          + Tambah Baris PO
        </Button>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button type="submit" loading={loading} disabled={overAllocated}>
            Simpan Split PO
          </Button>
        </div>
      </form>
    </Modal>
  );
}
