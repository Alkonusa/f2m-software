"use client";

import Decimal from "decimal.js";
import { ArrowLeftRight } from "lucide-react";
import { useMemo } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { CashFlowDTO } from "@/lib/dto";
import { formatCurrency, periodKey, periodLabel } from "@/lib/format";

const cellClass =
  "border-b border-slate-200 px-2.5 py-2 text-right text-sm tabular-nums whitespace-nowrap";
const headCellClass =
  "matrix-head sticky top-0 z-20 min-w-[112px] border-b border-r border-slate-200 bg-slate-100 px-2.5 py-2 text-right text-xs font-bold text-slate-700";

function safeMoney(value: string | null | undefined): Decimal {
  if (value === null || value === undefined || value === "") {
    return new Decimal(0);
  }

  try {
    const parsed = new Decimal(value);
    return parsed.isFinite() ? parsed : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

function addMoney(map: Map<string, Decimal>, key: string, value: Decimal): void {
  map.set(key, (map.get(key) ?? new Decimal(0)).plus(value));
}

function readCell(map: Map<string, Decimal>, key: string): string | null {
  const value = map.get(key);

  return value !== undefined && value.gt(0) ? formatCurrency(value.toFixed(2)) : null;
}

/**
 * Tabel sementara Matriks Cash Flow Bulanan (Realisasi).
 *
 * Sumber:
 * - Cash In  : `cashFlow.contracts[].months[].realizedCashIn`
 * - Cash Out : `cashFlow.items[].periods[]` berstatus `LUNAS`; baris legacy
 *              tanpa termin memakai `isPaid`.
 *
 * Tidak menampilkan Saldo Kumulatif. Komponen ini terpisah agar mudah dihapus
 * tanpa memengaruhi matriks rencana di atasnya.
 */
export function RealizationMatrix({ cashFlow }: { cashFlow: CashFlowDTO }) {
  const columns = useMemo(
    () =>
      cashFlow.months.map((month) => ({
        key: periodKey(month.periodYear, month.periodMonth),
        label: periodLabel(month.periodYear, month.periodMonth),
      })),
    [cashFlow.months],
  );

  const contractCashIn = useMemo(
    () =>
      cashFlow.contracts.map((contract) => {
        const byPeriod = new Map<string, Decimal>();

        for (const month of contract.months) {
          addMoney(
            byPeriod,
            periodKey(month.periodYear, month.periodMonth),
            safeMoney(month.realizedCashIn),
          );
        }

        return { contract, byPeriod };
      }),
    [cashFlow.contracts],
  );

  const itemCashOut = useMemo(
    () =>
      cashFlow.items
        .map((item) => {
          const byPeriod = new Map<string, Decimal>();

          for (const period of item.periods) {
            const hasTermStatus =
              typeof period.termStatus === "string" && period.termStatus.length > 0;
            // Hanya LUNAS yang dihitung sebagai realisasi Cash Out. Baris legacy
            // tanpa termin memakai status lunas jadwal MOS (`isPaid`).
            const isRealized = hasTermStatus
              ? period.termStatus === "LUNAS"
              : period.isPaid === true;

            if (!isRealized) {
              continue;
            }

            addMoney(
              byPeriod,
              periodKey(period.periodYear, period.periodMonth),
              safeMoney(period.amount),
            );
          }

          return { item, byPeriod };
        })
        .filter((entry) => entry.byPeriod.size > 0),
    [cashFlow.items],
  );

  const totalCashIn = useMemo(() => {
    const map = new Map<string, Decimal>();

    for (const { byPeriod } of contractCashIn) {
      for (const [key, value] of byPeriod) {
        addMoney(map, key, value);
      }
    }

    return map;
  }, [contractCashIn]);

  const totalCashOut = useMemo(() => {
    const map = new Map<string, Decimal>();

    for (const { byPeriod } of itemCashOut) {
      for (const [key, value] of byPeriod) {
        addMoney(map, key, value);
      }
    }

    return map;
  }, [itemCashOut]);

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            Matriks Cash Flow Bulanan (Realisasi)
            <Badge tone="violet">Sementara</Badge>
          </span>
        }
        description="Cash In dari Realisasi Progres Kumulatif, Cash Out dari termin PO berstatus LUNAS."
        action={<Badge tone="neutral">{columns.length} bulan</Badge>}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-full bg-emerald-500" />{" "}
            Cash In Realisasi
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-full bg-rose-500" />{" "}
            Cash Out Realisasi
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
          <ArrowLeftRight aria-hidden className="size-3.5" />
          Geser tabel ke kiri/kanan untuk melihat seluruh bulan
        </span>
      </div>
      <CardBody className="p-0">
        <div className="matrix-scroll max-h-[560px]">
          <table className="w-full min-w-[1180px] border-collapse text-sm">
            <caption className="sr-only">
              Matriks cash flow bulanan realisasi per kontrak dan per item PO
            </caption>
            <thead>
              <tr>
                <th
                  scope="col"
                  className="matrix-head sticky left-0 top-0 z-30 min-w-[300px] border-b border-r border-slate-300 bg-slate-100 px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-slate-700"
                >
                  Komponen / Periode
                </th>
                {columns.map((column) => (
                  <th key={column.key} scope="col" className={headCellClass}>
                    <span className="block">{column.label}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="sticky-col border-b border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold uppercase tracking-wide text-emerald-900">
                  Cash In — Realisasi Progres Kumulatif
                </td>
                <td
                  colSpan={columns.length}
                  className="border-b border-emerald-200 bg-emerald-50/80"
                />
              </tr>

              {contractCashIn.map(({ contract, byPeriod }) => (
                <tr key={contract.contractId} className="bg-white hover:bg-emerald-50/50">
                  <td className="sticky-col border-b border-slate-200 bg-white px-3 py-2.5">
                    <span className="block text-sm font-semibold text-slate-900">
                      {contract.contractName}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-600">
                      {contract.contractType}
                    </span>
                  </td>
                  {columns.map((column) => {
                    const value = readCell(byPeriod, column.key);

                    return (
                      <td
                        key={column.key}
                        className={`${cellClass} ${
                          value ? "font-medium text-emerald-700" : "text-slate-300"
                        }`}
                      >
                        {value ?? "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}

              <tr className="bg-emerald-100/80 font-semibold text-emerald-900">
                <td className="sticky-col border-b border-emerald-200 bg-emerald-100 px-3 py-2">
                  Total Cash In Realisasi
                </td>
                {columns.map((column) => (
                  <td key={column.key} className={cellClass}>
                    {readCell(totalCashIn, column.key) ?? formatCurrency("0")}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="sticky-col border-y border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold uppercase tracking-wide text-rose-900">
                  Cash Out — Termin PO Lunas (Realisasi)
                </td>
                <td
                  colSpan={columns.length}
                  className="border-y border-rose-200 bg-rose-50/80"
                />
              </tr>

              {itemCashOut.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length + 1}
                    className="px-3 py-5 text-center text-sm text-slate-500"
                  >
                    Belum ada Cash Out realisasi (termin LUNAS).
                  </td>
                </tr>
              ) : (
                itemCashOut.map(({ item, byPeriod }) => (
                  <tr key={item.purchaseOrderItemId} className="bg-white hover:bg-rose-50/40">
                    <td className="sticky-col border-b border-slate-200 bg-white px-3 py-2.5">
                      <span className="block text-sm font-semibold text-slate-900">
                        {item.itemCode} · {item.poNumber ?? "PO tanpa nomor"}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-600">
                        {item.divisionCode} • {item.description}
                      </span>
                    </td>
                    {columns.map((column) => {
                      const value = readCell(byPeriod, column.key);

                      return (
                        <td
                          key={column.key}
                          className={`${cellClass} ${
                            value ? "font-medium text-rose-700" : "text-slate-300"
                          }`}
                        >
                          {value ?? "—"}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}

              <tr className="bg-rose-100/80 font-semibold text-rose-900">
                <td className="sticky-col border-b border-rose-200 bg-rose-100 px-3 py-2">
                  Total Cash Out Realisasi
                </td>
                {columns.map((column) => (
                  <td key={column.key} className={cellClass}>
                    {readCell(totalCashOut, column.key) ?? formatCurrency("0")}
                  </td>
                ))}
              </tr>

              <tr className="bg-slate-100 font-semibold text-slate-900">
                <td className="sticky-col border-b border-slate-300 bg-slate-100 px-3 py-2">
                  Nett Cash Flow (Realisasi)
                </td>
                {columns.map((column) => {
                  const cashIn = totalCashIn.get(column.key) ?? new Decimal(0);
                  const cashOut = totalCashOut.get(column.key) ?? new Decimal(0);
                  const nett = cashIn.minus(cashOut);

                  return (
                    <td
                      key={column.key}
                      className={`${cellClass} ${
                        nett.isNegative()
                          ? "bg-rose-50 font-bold text-rose-700"
                          : "text-slate-900"
                      }`}
                    >
                      {formatCurrency(nett.toFixed(2))}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </CardBody>
    </Card>
  );
}
