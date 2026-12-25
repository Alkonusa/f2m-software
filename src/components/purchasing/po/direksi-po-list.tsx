'use client';

import { RotateCcw, Search } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import type { PurchasingPoDTO, PurchasingProjectOptionDTO } from '@/lib/dto';
import { formatCurrency, formatDate } from '@/lib/format';
import {
  PURCHASING_STATUS_LABELS,
  PURCHASING_STATUS_TONE,
  type PurchasingPoFilters,
  type PurchasingPoStatusFilter,
} from './purchasing-po-list';

export function DireksiPoList({
  rows,
  filters,
  projectOptions,
  page,
  totalPages,
  total,
  busyId,
  onFilterChange,
  onFind,
  onReset,
  onView,
  onApprove,
  onReject,
  onPrev,
  onNext,
}: {
  rows: readonly PurchasingPoDTO[];
  filters: PurchasingPoFilters;
  projectOptions: readonly PurchasingProjectOptionDTO[];
  page: number;
  totalPages: number;
  total: number;
  busyId: string | null;
  onFilterChange: (patch: Partial<PurchasingPoFilters>) => void;
  onFind: () => void;
  onReset: () => void;
  onView: (po: PurchasingPoDTO) => void;
  onApprove: (po: PurchasingPoDTO) => void;
  onReject: (po: PurchasingPoDTO) => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <Card>
      <CardHeader
        title="Daftar Purchase Order"
        description="Tinjau PO lalu setujui atau tolak pengajuan."
      />
      <CardBody className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Pencarian" className="sm:col-span-2">
            <Input
              placeholder="Nomor PO, supplier, brand, proyek"
              value={filters.q}
              onChange={(event) => onFilterChange({ q: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === 'Enter') onFind();
              }}
            />
          </Field>
          <Field label="Proyek">
            <Select
              value={filters.projectId}
              onChange={(event) => onFilterChange({ projectId: event.target.value })}
            >
              <option value="">Semua proyek</option>
              {projectOptions.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} — {project.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select
              value={filters.status}
              onChange={(event) =>
                onFilterChange({ status: event.target.value as PurchasingPoStatusFilter })
              }
            >
              <option value="ALL">Semua status</option>
              <option value="DRAFT">Draft</option>
              <option value="DIAJUKAN">Diajukan</option>
              <option value="DISETUJUI">Disetujui</option>
              <option value="DITOLAK">Ditolak</option>
            </Select>
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" leadingIcon={<Search className="size-4" />} onClick={onFind}>
            Find
          </Button>
          <Button
            size="sm"
            variant="outline"
            leadingIcon={<RotateCcw className="size-4" />}
            onClick={onReset}
          >
            Reset
          </Button>
          <span className="text-xs text-slate-500">
            {rows.length} dari {total} PO
          </span>
        </div>

        <div className="overflow-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[980px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
              <tr>
                <th scope="col" className="px-2.5 py-2 font-semibold">PO No</th>
                <th scope="col" className="px-2.5 py-2 font-semibold">PO Date</th>
                <th scope="col" className="px-2.5 py-2 font-semibold">Proyek</th>
                <th scope="col" className="px-2.5 py-2 font-semibold">Supplier</th>
                <th scope="col" className="px-2.5 py-2 font-semibold">Jenis</th>
                <th scope="col" className="px-2.5 py-2 font-semibold">Status</th>
                <th scope="col" className="px-2.5 py-2 text-right font-semibold">Total</th>
                <th scope="col" className="px-2.5 py-2 text-center font-semibold">Baris</th>
                <th scope="col" className="px-2.5 py-2 text-center font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-sm text-slate-500">
                    Belum ada PO yang cocok.
                  </td>
                </tr>
              ) : (
                rows.map((po) => {
                  const busy = busyId === po.id;
                  return (
                    <tr key={po.id} className="border-t border-slate-100 hover:bg-slate-50">
                      <td className="px-2.5 py-2 font-semibold text-slate-900">{po.poNumber}</td>
                      <td className="px-2.5 py-2 whitespace-nowrap">{formatDate(po.poDate)}</td>
                      <td className="px-2.5 py-2">
                        {po.projectCode} — {po.projectName}
                      </td>
                      <td className="px-2.5 py-2">{po.supplierName}</td>
                      <td className="px-2.5 py-2">
                        <Badge tone={po.poType === 'PROJECT' ? 'indigo' : 'violet'}>
                          {po.poType === 'PROJECT' ? 'Project' : 'Non Project'}
                        </Badge>
                      </td>
                      <td className="px-2.5 py-2">
                        <Badge tone={PURCHASING_STATUS_TONE[po.status]}>
                          {PURCHASING_STATUS_LABELS[po.status]}
                        </Badge>
                      </td>
                      <td className="px-2.5 py-2 text-right tabular-nums">
                        {formatCurrency(po.totalAmount)}
                      </td>
                      <td className="px-2.5 py-2 text-center">{po.lineCount}</td>
                      <td className="px-2.5 py-2">
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => onView(po)} disabled={busy}>
                            Lihat
                          </Button>
                          {po.status === 'DIAJUKAN' ? (
                            <>
                              <Button size="sm" onClick={() => onApprove(po)} disabled={busy}>
                                Setujui
                              </Button>
                              <Button size="sm" variant="danger" onClick={() => onReject(po)} disabled={busy}>
                                Tolak
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            Halaman {page} dari {totalPages}
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={onPrev} disabled={page <= 1}>
              Sebelumnya
            </Button>
            <Button size="sm" variant="outline" onClick={onNext} disabled={page >= totalPages}>
              Berikutnya
            </Button>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
