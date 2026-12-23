'use client';

import { LockOpen, Plus, RefreshCw, Trash2 } from 'lucide-react';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import type { PoLineIssue, PoSummary } from '@/core/engine/poTotals';
import { sanitizeDecimalInput } from '@/lib/decimal-input';
import { formatCurrency } from '@/lib/format';
import type { PoPreviewLine } from './po-types';

const CELL_INPUT =
  'h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500';

const ISSUE_LABELS: Record<PoLineIssue, { label: string; tone: 'danger' | 'warning' }> = {
  OVER_BUDGET: { label: 'Over budget', tone: 'danger' },
  ZERO_QTY: { label: 'Qty 0', tone: 'warning' },
  ZERO_PRICE: { label: 'Harga 0', tone: 'warning' },
  INVALID_DISCOUNT: { label: 'Diskon anomali', tone: 'danger' },
};

function money(value: { toFixed: (digits: number) => string }): string {
  return formatCurrency(value.toFixed(2));
}

function IssueBadges({ issues }: { issues: readonly PoLineIssue[] }) {
  if (issues.length === 0) {
    return <span className="text-xs text-slate-400">—</span>;
  }

  return (
    <span className="flex flex-wrap gap-1">
      {issues.map((issue) => (
        <Badge key={issue} tone={ISSUE_LABELS[issue].tone}>
          {ISSUE_LABELS[issue].label}
        </Badge>
      ))}
    </span>
  );
}

export function PODetailGrid({
  lines,
  summary,
  readOnly,
  onLineChange,
  onDeleteLine,
  onAddLine,
  onUpdateDetail,
  onUnlock,
}: {
  lines: readonly PoPreviewLine[];
  summary: PoSummary;
  readOnly: boolean;
  onLineChange: (id: string, patch: Partial<PoPreviewLine>) => void;
  onDeleteLine: (id: string) => void;
  onAddLine: () => void;
  onUpdateDetail: () => void;
  onUnlock: () => void;
}) {
  return (
    <Card>
      <CardHeader
        title="Purchase Order Detail"
        description="Grid editable dengan kontrol budget. Nilai kuning/merah menandakan baris yang perlu diperiksa."
        action={
          <Button
            size="sm"
            variant="outline"
            leadingIcon={<Plus className="size-4" />}
            onClick={onAddLine}
            disabled={readOnly}
          >
            Tambah Baris
          </Button>
        }
      />
      <CardBody className="space-y-3">
        {summary.overBudgetLineCount > 0 || summary.issueLineCount > 0 ? (
          <Alert
            tone="warning"
            title={`${summary.overBudgetLineCount} baris melebihi harga budget • ${summary.issueLineCount} baris memiliki anomali`}
          >
            Periksa baris berlatar kuning (selisih negatif / saldo budget minus) dan merah
            (qty, harga, atau diskon tidak valid) sebelum menyimpan PO.
          </Alert>
        ) : (
          <Alert tone="success" title="Semua baris dalam batas budget">
            Tidak ada selisih negatif maupun anomali harga/diskon pada PO ini.
          </Alert>
        )}

        <div className="max-h-[560px] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[2200px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600 shadow-sm">
              <tr>
                <th scope="col" className="w-10 px-2 py-2 text-center font-semibold">No.</th>
                <th scope="col" className="min-w-[120px] px-2 py-2 font-semibold">FPB No.</th>
                <th scope="col" className="min-w-[80px] px-2 py-2 font-semibold">Budget No</th>
                <th scope="col" className="min-w-[180px] px-2 py-2 font-semibold">Uraian Pes</th>
                <th scope="col" className="min-w-[150px] px-2 py-2 font-semibold">Material</th>
                <th scope="col" className="w-20 px-2 py-2 text-right font-semibold">Qty</th>
                <th scope="col" className="w-16 px-2 py-2 font-semibold">Unit</th>
                <th scope="col" className="w-28 px-2 py-2 text-right font-semibold">Price/Item</th>
                <th scope="col" className="w-32 px-2 py-2 font-semibold">Disc Type</th>
                <th scope="col" className="w-24 px-2 py-2 text-right font-semibold">Disc/Item</th>
                <th scope="col" className="w-28 px-2 py-2 text-right font-semibold">Amt Disc</th>
                <th scope="col" className="w-28 px-2 py-2 text-right font-semibold">Netto Unit</th>
                <th scope="col" className="w-28 px-2 py-2 text-right font-semibold">Harga Budget</th>
                <th scope="col" className="w-32 px-2 py-2 text-right font-semibold">Netto Total</th>
                <th scope="col" className="w-32 px-2 py-2 text-right font-semibold">Budget Max</th>
                <th scope="col" className="w-28 px-2 py-2 text-right font-semibold">Selisih</th>
                <th scope="col" className="min-w-[140px] px-2 py-2 font-semibold">Validasi</th>
                <th scope="col" className="w-28 px-2 py-2 text-right font-semibold">Sika Sblm</th>
                <th scope="col" className="w-28 px-2 py-2 text-right font-semibold">Sika Stlh</th>
                <th scope="col" className="min-w-[120px] px-2 py-2 font-semibold">Note</th>
                <th scope="col" className="w-12 px-2 py-2 text-center font-semibold">Hapus</th>
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={21} className="px-3 py-10 text-center text-sm text-slate-500">
                    Belum ada baris detail. Tambahkan baris atau muat dari FPB.
                  </td>
                </tr>
              ) : (
                lines.map((source, index) => {
                  const line = summary.lines[index];
                  if (!line) return null;

                  const anomaly = line.issues.some((issue) => issue !== 'OVER_BUDGET');
                  const highlight = anomaly
                    ? 'bg-rose-50'
                    : line.isOverBudget || line.isPoolOverspend
                      ? 'bg-amber-50'
                      : index % 2 === 0
                        ? 'bg-white'
                        : 'bg-slate-50/60';

                  return (
                    <tr
                      key={source.id}
                      data-over-budget={line.isOverBudget ? 'true' : 'false'}
                      className={`border-t border-slate-100 align-middle ${highlight}`}
                    >
                      <td className="px-2 py-1.5 text-center font-semibold text-slate-600">
                        {index + 1}
                      </td>
                      {[
                        ['fpbNo', 'FPB No'],
                        ['budgetNo', 'Budget No'],
                        ['description', 'Uraian'],
                        ['material', 'Material'],
                      ].map(([key, label]) => (
                        <td key={key} className="px-2 py-1.5">
                          <input
                            aria-label={`${label} baris ${index + 1}`}
                            className={CELL_INPUT}
                            value={source[key as keyof typeof source] as string}
                            disabled={readOnly}
                            onChange={(event) =>
                              onLineChange(source.id, { [key]: event.target.value })
                            }
                          />
                        </td>
                      ))}
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Qty baris ${index + 1}`}
                          inputMode="decimal"
                          className={`${CELL_INPUT} text-right`}
                          value={source.qty}
                          disabled={readOnly}
                          onChange={(event) =>
                            onLineChange(source.id, { qty: sanitizeDecimalInput(event.target.value) })
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Unit baris ${index + 1}`}
                          className={CELL_INPUT}
                          value={source.unit}
                          disabled={readOnly}
                          onChange={(event) => onLineChange(source.id, { unit: event.target.value })}
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Harga baris ${index + 1}`}
                          inputMode="decimal"
                          className={`${CELL_INPUT} text-right`}
                          value={source.price}
                          disabled={readOnly}
                          onChange={(event) =>
                            onLineChange(source.id, {
                              price: sanitizeDecimalInput(event.target.value),
                            })
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <select
                          aria-label={`Tipe diskon baris ${index + 1}`}
                          className={CELL_INPUT}
                          value={source.discType}
                          disabled={readOnly}
                          onChange={(event) =>
                            onLineChange(source.id, {
                              discType: event.target.value as PoPreviewLine['discType'],
                            })
                          }
                        >
                          <option value="PERCENTAGE">PERCENTAGE</option>
                          <option value="AMOUNT">AMOUNT</option>
                        </select>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Diskon baris ${index + 1}`}
                          inputMode="decimal"
                          className={`${CELL_INPUT} text-right`}
                          value={source.discValue}
                          disabled={readOnly}
                          onChange={(event) =>
                            onLineChange(source.id, {
                              discValue: sanitizeDecimalInput(event.target.value),
                            })
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-700">
                        {money(line.discAmount)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-700">
                        {money(line.netUnit)}
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Harga budget baris ${index + 1}`}
                          inputMode="decimal"
                          className={`${CELL_INPUT} text-right`}
                          value={source.budgetPrice}
                          disabled={readOnly}
                          onChange={(event) =>
                            onLineChange(source.id, {
                              budgetPrice: sanitizeDecimalInput(event.target.value),
                            })
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-slate-900">
                        {money(line.netTotal)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-700">
                        {money(line.budgetMaxTotal)}
                      </td>
                      <td
                        className={`px-2 py-1.5 text-right font-semibold tabular-nums ${
                          line.variance.lt(0) ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {money(line.variance)}
                      </td>
                      <td className="px-2 py-1.5">
                        <IssueBadges issues={line.issues} />
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">
                        {money(line.sikaBefore)}
                      </td>
                      <td
                        className={`px-2 py-1.5 text-right font-semibold tabular-nums ${
                          line.sikaAfter.lt(0) ? 'text-rose-700' : 'text-slate-700'
                        }`}
                      >
                        {money(line.sikaAfter)}
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          aria-label={`Catatan baris ${index + 1}`}
                          className={CELL_INPUT}
                          value={source.note}
                          disabled={readOnly}
                          onChange={(event) => onLineChange(source.id, { note: event.target.value })}
                        />
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Hapus baris ${index + 1}`}
                          leadingIcon={<Trash2 className="size-3.5" />}
                          onClick={() => onDeleteLine(source.id)}
                          disabled={readOnly}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span className="text-slate-600">
              Total PO Posting:{' '}
              <span className="num font-semibold text-slate-900">
                {formatCurrency(summary.purchaseAmountNet.toFixed(2))}
              </span>
            </span>
            <span className="text-slate-600">
              Total Budget:{' '}
              <span className="num font-semibold text-slate-900">
                {formatCurrency(summary.totalBudgetMax.toFixed(2))}
              </span>
            </span>
            <span className="text-slate-600">
              Sisa Budget Pool:{' '}
              <span
                className={`num font-semibold ${
                  summary.budgetRemaining.lt(0) ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {formatCurrency(summary.budgetRemaining.toFixed(2))}
              </span>
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              leadingIcon={<LockOpen className="size-4" />}
              onClick={onUnlock}
              disabled={readOnly}
            >
              Unlock
            </Button>
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<RefreshCw className="size-4" />}
              onClick={onUpdateDetail}
              disabled={readOnly}
            >
              Update Detail
            </Button>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
