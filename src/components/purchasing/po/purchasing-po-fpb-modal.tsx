'use client';

import { useEffect, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { apiRequest, errorMessage } from '@/lib/api';
import type { FpbSourceItemDTO } from '@/lib/dto';
import { formatCurrency, formatDecimal } from '@/lib/format';

const BUDGET_LABEL: Record<string, string> = {
  KONTRAK: 'Kontrak',
  ADDENDUM: 'Addendum',
  OVERBUDGET: 'Overbudget',
};

export function PurchasingPoFpbModal({
  open,
  projectId,
  poType,
  onClose,
  onConfirm,
}: {
  open: boolean;
  projectId: string;
  poType: 'PROJECT' | 'NON_PROJECT';
  onClose: () => void;
  onConfirm: (items: FpbSourceItemDTO[]) => void;
}) {
  const [items, setItems] = useState<FpbSourceItemDTO[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setLoading(true);
    setError(null);
    setSelected(new Set());

    const params = new URLSearchParams({ projectId, poType });

    apiRequest<{ items: FpbSourceItemDTO[] }>(`/api/purchasing/fpb-source?${params.toString()}`)
      .then((response) => {
        if (!cancelled) setItems(response.items);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, projectId, poType]);

  const toggle = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const confirm = () => {
    onConfirm(items.filter((item) => selected.has(item.materialRequestItemId)));
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add From FPB"
      description={
        poType === 'PROJECT'
          ? 'Sumber: FPB Utama dan FPB Bantu yang sudah disetujui.'
          : 'Sumber: FPB Non Project yang sudah disetujui.'
      }
      size="xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button onClick={confirm} disabled={selected.size === 0 || loading}>
            Tambah {selected.size > 0 ? `(${selected.size})` : ''}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? (
          <Alert tone="danger" title="Gagal memuat FPB">
            {errorMessage(error)}
          </Alert>
        ) : null}

        {loading ? (
          <p className="py-8 text-center text-sm text-slate-500">Memuat item FPB…</p>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Tidak ada item FPB disetujui yang masih memiliki sisa qty.
          </p>
        ) : (
          <div className="max-h-[420px] overflow-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
                <tr>
                  <th scope="col" className="w-10 px-2 py-2 text-center font-semibold">Pilih</th>
                  <th scope="col" className="px-2 py-2 font-semibold">FPB</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Material</th>
                  <th scope="col" className="px-2 py-2 text-right font-semibold">Disetujui</th>
                  <th scope="col" className="px-2 py-2 text-right font-semibold">Terpakai</th>
                  <th scope="col" className="px-2 py-2 text-right font-semibold">Sisa</th>
                  <th scope="col" className="px-2 py-2 text-right font-semibold">Harga Budget</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Pool</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.materialRequestItemId} className="border-t border-slate-100">
                    <td className="px-2 py-2 text-center">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${item.materialName}`}
                        checked={selected.has(item.materialRequestItemId)}
                        onChange={() => toggle(item.materialRequestItemId)}
                        className="size-4 rounded border-slate-300 text-indigo-600"
                      />
                    </td>
                    <td className="px-2 py-2 font-medium text-slate-700">{item.requestNumber}</td>
                    <td className="px-2 py-2">
                      <p className="font-semibold text-slate-900">{item.materialName}</p>
                      <p className="text-[11px] text-slate-500">
                        {item.specification || '—'} • {item.uom}
                      </p>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {formatDecimal(item.approvedQty)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{formatDecimal(item.usedQty)}</td>
                    <td className="px-2 py-2 text-right font-semibold tabular-nums text-emerald-700">
                      {formatDecimal(item.remainingQty)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {item.budgetUnitPrice ? formatCurrency(item.budgetUnitPrice) : '—'}
                    </td>
                    <td className="px-2 py-2">
                      {item.budgetKind ? (
                        <Badge
                          tone={
                            item.budgetKind === 'KONTRAK'
                              ? 'info'
                              : item.budgetKind === 'ADDENDUM'
                                ? 'violet'
                                : 'warning'
                          }
                        >
                          {BUDGET_LABEL[item.budgetKind]}
                        </Badge>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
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
