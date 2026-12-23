'use client';

import { ExternalLink, Plus, Printer, RotateCcw, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { formatDate } from '@/lib/format';
import {
  PO_PREVIEW_STATUS_LABELS,
  PO_PREVIEW_STATUS_ORDER,
  type PoPreviewHeader,
  type PoPreviewStatus,
} from './po-types';

interface PoFilters {
  dateFrom: string;
  dateTo: string;
  poNumber: string;
  projectCode: string;
  supplier: string;
  status: 'ALL' | PoPreviewStatus;
}

const EMPTY_FILTERS: PoFilters = {
  dateFrom: '',
  dateTo: '',
  poNumber: '',
  projectCode: '',
  supplier: '',
  status: 'ALL',
};

const STATUS_TONE: Record<PoPreviewStatus, 'neutral' | 'info' | 'success' | 'warning'> = {
  DRAFT: 'neutral',
  DIAJUKAN: 'info',
  DISETUJUI: 'success',
  REVISI: 'warning',
};

export function POListPanel({
  pos,
  selectedId,
  onSelect,
  onCreate,
  onPrint,
}: {
  pos: readonly PoPreviewHeader[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onPrint: (po: PoPreviewHeader) => void;
}) {
  const [draftFilters, setDraftFilters] = useState<PoFilters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<PoFilters>(EMPTY_FILTERS);

  const filtered = useMemo(() => {
    const poNumber = appliedFilters.poNumber.trim().toLowerCase();
    const projectCode = appliedFilters.projectCode.trim().toLowerCase();
    const supplier = appliedFilters.supplier.trim().toLowerCase();

    return pos.filter((po) => {
      if (appliedFilters.dateFrom && po.poDate < appliedFilters.dateFrom) return false;
      if (appliedFilters.dateTo && po.poDate > appliedFilters.dateTo) return false;
      if (poNumber && !po.poNumber.toLowerCase().includes(poNumber)) return false;
      if (projectCode && !po.projectCode.toLowerCase().includes(projectCode)) return false;
      if (supplier && !po.supplier.toLowerCase().includes(supplier)) return false;
      if (appliedFilters.status !== 'ALL' && po.status !== appliedFilters.status) return false;
      return true;
    });
  }, [pos, appliedFilters]);

  const patchFilters = (patch: Partial<PoFilters>) =>
    setDraftFilters((current) => ({ ...current, ...patch }));

  const applyFilters = () => setAppliedFilters(draftFilters);

  const resetFilters = () => {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
  };

  const isFilterActive = appliedFilters !== EMPTY_FILTERS;

  return (
    <Card className="flex min-h-0 flex-col">
      <CardHeader
        title="Daftar Purchase Order"
        description="Pilih baris untuk memuat PO ke form di sebelah kanan."
        action={
          <Button size="sm" leadingIcon={<Plus className="size-4" />} onClick={onCreate}>
            PO Baru
          </Button>
        }
      />
      <CardBody className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Field label="PO Date dari" className="col-span-1">
            <Input
              type="date"
              value={draftFilters.dateFrom}
              onChange={(event) => patchFilters({ dateFrom: event.target.value })}
            />
          </Field>
          <Field label="sampai" className="col-span-1">
            <Input
              type="date"
              value={draftFilters.dateTo}
              onChange={(event) => patchFilters({ dateTo: event.target.value })}
            />
          </Field>
          <Field label="PO No" className="col-span-2">
            <Input
              placeholder="Cari nomor PO"
              value={draftFilters.poNumber}
              onChange={(event) => patchFilters({ poNumber: event.target.value })}
            />
          </Field>
          <Field label="Kode Proyek">
            <Input
              placeholder="CTR"
              value={draftFilters.projectCode}
              onChange={(event) => patchFilters({ projectCode: event.target.value })}
            />
          </Field>
          <Field label="Status">
            <Select
              value={draftFilters.status}
              onChange={(event) =>
                patchFilters({ status: event.target.value as PoFilters['status'] })
              }
            >
              <option value="ALL">ALL</option>
              {PO_PREVIEW_STATUS_ORDER.map((status) => (
                <option key={status} value={status}>
                  {PO_PREVIEW_STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Supplier" className="col-span-2">
            <Input
              placeholder="Nama supplier"
              value={draftFilters.supplier}
              onChange={(event) => patchFilters({ supplier: event.target.value })}
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" leadingIcon={<Search className="size-4" />} onClick={applyFilters}>
            Find
          </Button>
          <Button
            size="sm"
            variant="outline"
            leadingIcon={<RotateCcw className="size-4" />}
            onClick={resetFilters}
          >
            View All
          </Button>
          <span className="text-xs text-slate-500">
            {filtered.length} dari {pos.length} PO
            {isFilterActive ? ' (terfilter)' : ''}
          </span>
        </div>

        <div className="max-h-[460px] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
              <tr>
                <th scope="col" className="px-2.5 py-2 font-semibold">PO No</th>
                <th scope="col" className="px-2.5 py-2 font-semibold">PO Date</th>
                <th scope="col" className="px-2.5 py-2 font-semibold">Supplier</th>
                <th scope="col" className="px-2.5 py-2 font-semibold">Status</th>
                <th scope="col" className="px-2 py-2 text-center font-semibold">Rev</th>
                <th scope="col" className="px-2 py-2 text-center font-semibold">TTM</th>
                <th scope="col" className="px-2.5 py-2 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-500">
                    Tidak ada PO yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                filtered.map((po) => {
                  const selected = po.id === selectedId;

                  return (
                    <tr
                      key={po.id}
                      tabIndex={0}
                      aria-selected={selected}
                      onClick={() => onSelect(po.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onSelect(po.id);
                        }
                      }}
                      className={[
                        'cursor-pointer border-t border-slate-100 align-top transition-colors',
                        selected ? 'bg-indigo-50' : 'hover:bg-slate-50',
                      ].join(' ')}
                    >
                      <td className="px-2.5 py-2 font-semibold text-slate-900">{po.poNumber || '—'}</td>
                      <td className="px-2.5 py-2 whitespace-nowrap text-slate-700">
                        {formatDate(po.poDate)}
                      </td>
                      <td className="max-w-[160px] px-2.5 py-2 text-slate-700">{po.supplier || '—'}</td>
                      <td className="px-2.5 py-2">
                        <Badge tone={STATUS_TONE[po.status]}>{PO_PREVIEW_STATUS_LABELS[po.status]}</Badge>
                      </td>
                      <td className="px-2 py-2 text-center font-semibold">
                        {po.revision ? <Badge tone="warning">Y</Badge> : <span className="text-slate-400">N</span>}
                      </td>
                      <td className="px-2 py-2 text-center">
                        {po.ttm ? <Badge tone="violet">TTM</Badge> : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="flex justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Cetak ${po.poNumber || 'PO'}`}
                            title="Cetak PO"
                            leadingIcon={<Printer className="size-3.5" />}
                            onClick={(event) => {
                              event.stopPropagation();
                              onPrint(po);
                            }}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Buka ${po.poNumber || 'PO'}`}
                            leadingIcon={<ExternalLink className="size-3.5" />}
                            onClick={(event) => {
                              event.stopPropagation();
                              onSelect(po.id);
                            }}
                          >
                            Open
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </CardBody>
    </Card>
  );
}
