import Link from 'next/link';
import { ArrowLeft, Boxes, ClipboardList, Layers } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/alert';
import { KpiCard } from '@/components/ui/kpi-card';
import { formatDecimal } from '@/lib/format';
import type { BudgetFpbMaterialSummaryDTO } from '@/lib/dto';
import { BUDGET_FPB_KIND_META, BudgetFpbKindBadge } from './budget-fpb-badges';

export function BudgetFpbSummaryPage({
  kind,
  summary,
}: {
  kind: 'ADDENDUM' | 'OVERBUDGET';
  summary: BudgetFpbMaterialSummaryDTO;
}) {
  const meta = BUDGET_FPB_KIND_META[kind];
  const listHref =
    kind === 'ADDENDUM' ? '/operasional/fpb/addendum' : '/operasional/fpb/overbudget';
  const volume = summary.volumeByUom;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">
            Divisi Operasional Kantor
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Material {meta.shortLabel}
          </h1>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">
            Total qty per material dari seluruh FPB aktif ({meta.label}). Material yang sama
            dari beberapa FPB dijumlahkan menjadi satu baris.
          </p>
          <div className="mt-2">
            <BudgetFpbKindBadge kind={kind} />
          </div>
        </div>
        <Link href={listHref}>
          <Button
            variant="outline"
            type="button"
            leadingIcon={<ArrowLeft aria-hidden className="size-4" />}
          >
            Kembali ke Daftar FPB
          </Button>
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="FPB Aktif"
          value={summary.fpbCount}
          hint="Diajukan + klarifikasi + disetujui"
          tone="info"
          icon={<ClipboardList className="size-4" />}
        />
        <KpiCard
          label="Jenis Material"
          value={summary.materialCount}
          hint="Baris unik material + UOM"
          tone="default"
          icon={<Layers className="size-4" />}
        />
        <KpiCard
          label="Total Baris"
          value={summary.rows.length}
          hint="Siap diaudit ke Master Material"
          tone="default"
          icon={<Boxes className="size-4" />}
        />
        <KpiCard
          label="Volume Total"
          value={
            volume.length === 0
              ? '—'
              : volume.map((row) => `${formatDecimal(row.qty)} ${row.uom}`).join(' · ')
          }
          hint="Per UOM"
          tone="positive"
          icon={<Layers className="size-4" />}
        />
      </div>

      <Card>
        <CardHeader
          title={`Ringkasan Material ${meta.shortLabel}`}
          description="Dikelompokkan per material dan UOM. Nomor FPB asal ditampilkan untuk penelusuran."
        />
        <CardBody>
          {summary.rows.length === 0 ? (
            <EmptyState
              title="Belum ada material"
              description="Ringkasan akan terisi setelah ada FPB aktif pada jenis ini."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-sm">
                <caption className="sr-only">
                  Total qty per material pada FPB {meta.shortLabel}
                </caption>
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                    <th scope="col" className="px-2 py-2.5 font-semibold">Kode</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Material</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">UOM</th>
                    <th scope="col" className="px-2 py-2.5 text-right font-semibold">
                      Total Qty
                    </th>
                    <th scope="col" className="px-2 py-2.5 text-right font-semibold">
                      Jumlah FPB
                    </th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Nomor FPB</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.rows.map((row) => (
                    <tr
                      key={row.key}
                      className="border-b border-slate-100 odd:bg-white even:bg-slate-50/60 last:border-0"
                    >
                      <td className="px-2 py-2.5 font-mono text-xs font-semibold text-slate-900">
                        {row.materialCode || '—'}
                      </td>
                      <td className="px-2 py-2.5 font-medium text-slate-900">
                        {row.materialName}
                      </td>
                      <td className="px-2 py-2.5 text-slate-700">{row.uom}</td>
                      <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                        {formatDecimal(row.totalQty)}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-slate-700">
                        {row.fpbCount}
                      </td>
                      <td className="px-2 py-2.5 text-xs text-slate-600">
                        {row.requestNumbers.join(', ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
