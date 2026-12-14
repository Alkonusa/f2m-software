'use client';

import Decimal from 'decimal.js';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { Alert, EmptyState } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { apiRequest, errorMessage } from '@/lib/api';
import type { CashFlowContractDTO, CashFlowDTO, ProjectDetailDTO } from '@/lib/dto';
import {
  formatCurrency,
  formatDate,
  periodKey,
  periodLabel,
  trimNumericString,
} from '@/lib/format';
import { type Role } from '@/lib/roles';
import type { NotifyFn } from './project-workspace';

interface MonthColumn {
  key: string;
  year: number;
  month: number;
  label: string;
}

function buildMonthColumns(cashFlow: CashFlowDTO): MonthColumn[] {
  return cashFlow.months.map((month) => ({
    key: periodKey(month.periodYear, month.periodMonth),
    year: month.periodYear,
    month: month.periodMonth,
    label: periodLabel(month.periodYear, month.periodMonth),
  }));
}

function percentNumber(value: string | null): number {
  return value === null ? 0 : Number(value);
}

export function CashFlowTab({
  project,
  cashFlow,
  effectiveRole,
  notify,
}: {
  project: ProjectDetailDTO;
  cashFlow: CashFlowDTO;
  effectiveRole: Role;
  notify: NotifyFn;
}) {
  const router = useRouter();
  const canManageFinance = effectiveRole === 'ADMIN' || effectiveRole === 'KEUANGAN';
  const columns = useMemo(() => buildMonthColumns(cashFlow), [cashFlow]);

  const monthRows = cashFlow.months;
  const items = cashFlow.items;

  const cashInByContract = useMemo(() => {
    const map = new Map<string, Map<string, CashFlowContractDTO['months'][number]>>();

    for (const contract of cashFlow.contracts) {
      const inner = new Map<string, CashFlowContractDTO['months'][number]>();

      for (const month of contract.months) {
        inner.set(periodKey(month.periodYear, month.periodMonth), month);
      }

      map.set(contract.contractId, inner);
    }

    return map;
  }, [cashFlow.contracts]);

  const cashOutByItem = useMemo(() => {
    const map = new Map<string, Map<string, Decimal>>();

    for (const item of items) {
      const inner = new Map<string, Decimal>();

      for (const period of item.periods) {
        const key = periodKey(period.periodYear, period.periodMonth);
        inner.set(key, (inner.get(key) ?? new Decimal(0)).plus(period.amount));
      }

      map.set(item.purchaseOrderItemId, inner);
    }

    return map;
  }, [items]);

  const initialProgress = useMemo(() => {
    const state: Record<string, Record<string, string>> = {};

    for (const contract of cashFlow.contracts) {
      const row: Record<string, string> = {};
      const source = cashInByContract.get(contract.contractId);

      for (const column of columns) {
        const month = source?.get(column.key);

        row[column.key] =
          month && month.cumulativeProgress !== null
            ? trimNumericString(month.cumulativeProgress)
            : '';
      }

      state[contract.contractId] = row;
    }

    return state;
  }, [cashFlow.contracts, cashInByContract, columns]);

  const [progress, setProgress] = useState<Record<string, Record<string, string>>>(initialProgress);
  const [savingContract, setSavingContract] = useState<string | null>(null);
  const [pendingSchedule, setPendingSchedule] = useState<string | null>(null);

  const setProgressValue = (contractId: string, key: string, value: string) => {
    setProgress((current) => ({
      ...current,
      [contractId]: { ...(current[contractId] ?? {}), [key]: value },
    }));
  };

  const saveProgress = async (contract: CashFlowContractDTO) => {
    const row = progress[contract.contractId] ?? {};
    const plans = columns
      .filter((column) => (row[column.key] ?? '').trim() !== '')
      .map((column) => ({
        periodYear: column.year,
        periodMonth: column.month,
        cumulativeProgress: (row[column.key] ?? '').trim(),
      }));

    if (plans.length === 0) {
      notify('danger', 'Isi minimal satu bulan progres sebelum menyimpan.');
      return;
    }

    setSavingContract(contract.contractId);

    try {
      await apiRequest(`/api/projects/${project.id}/cashflow`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'save-progress',
          payload: {
            contractId: contract.contractId,
            plans,
            replaceMissing: true,
          },
        }),
      });

      notify('success', `Rencana progres "${contract.contractName}" tersimpan.`);
      router.refresh();
    } catch (error) {
      notify('danger', errorMessage(error));
    } finally {
      setSavingContract(null);
    }
  };

  const togglePaid = async (scheduleId: string, isPaid: boolean) => {
    setPendingSchedule(scheduleId);

    try {
      await apiRequest(`/api/projects/${project.id}/cashflow`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'set-paid',
          scheduleId,
          payload: { isPaid },
        }),
      });

      notify('success', isPaid ? 'Pembayaran ditandai lunas.' : 'Status lunas dibatalkan.');
      router.refresh();
    } catch (error) {
      notify('danger', errorMessage(error));
    } finally {
      setPendingSchedule(null);
    }
  };

  const cellClass =
    'border-b border-slate-100 px-2 py-1.5 text-right tabular-nums whitespace-nowrap';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600 shadow-sm">
        <Badge tone={cashFlow.reconciliation.isBalanced ? 'success' : 'danger'}>
          {cashFlow.reconciliation.isBalanced
            ? 'Rekonsiliasi CQ = 0'
            : `CQ ≠ 0 · ${cashFlow.reconciliation.unbalancedCount} item`}
        </Badge>
        <Badge tone={cashFlow.progress.isComplete ? 'success' : 'warning'}>
          {cashFlow.progress.isComplete ? 'Progres 100% lengkap' : 'Progres belum lengkap'}
        </Badge>
        {cashFlow.firstDeficitPeriod ? (
          <Badge tone="warning">
            Defisit pertama: {periodLabel(cashFlow.firstDeficitPeriod.periodYear, cashFlow.firstDeficitPeriod.periodMonth, 'long')}
          </Badge>
        ) : (
          <Badge tone="success">Tidak ada defisit</Badge>
        )}
        <span className="mx-1 h-3 w-px bg-slate-200" />
        <span>
          Cash In {formatCurrency(cashFlow.totals.totalCashIn)} • Cash Out{' '}
          {formatCurrency(cashFlow.totals.totalCashOut)} • Saldo{' '}
          {formatCurrency(cashFlow.totals.closingCashBalance)}
        </span>
        {canManageFinance ? <Badge tone="violet">Kolom progres & lunas dapat diedit</Badge> : null}
      </div>

      {cashFlow.warnings.length > 0 ? (
        <Alert tone="warning" title="Peringatan arus kas">
          <ul className="list-inside list-disc space-y-0.5">
            {cashFlow.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <Card>
        <CardHeader
          title="Matriks Cash Flow Bulanan"
          description="Cash In dari termin kontrak, Cash Out dari jadwal pembayaran PO. Geser horizontal untuk melihat seluruh periode."
          action={<Badge tone="neutral">{columns.length} bulan</Badge>}
        />
        <CardBody className="p-0">
          <div className="max-h-[620px] overflow-auto">
            <table className="border-collapse text-[11px]">
              <thead>
                <tr>
                  <th className="sticky left-0 top-0 z-30 min-w-[220px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                    Komponen
                  </th>
                  {columns.map((column) => (
                    <th
                      key={column.key}
                      className="sticky top-0 z-20 min-w-[92px] border-b border-slate-200 bg-slate-50 px-2 py-2 text-right text-[10px] font-semibold text-slate-600"
                    >
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="bg-white">
                  <td
                    colSpan={columns.length + 1}
                    className="sticky left-0 border-b border-slate-200 bg-white px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700"
                  >
                    Cash In — Penerimaan Termin Kontrak
                  </td>
                </tr>

                {cashFlow.contracts.map((contract) => {
                  const source = cashInByContract.get(contract.contractId);

                  return (
                    <tr key={contract.contractId} className="hover:bg-emerald-50/40">
                      <td className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-3 py-1.5">
                        <span className="block font-medium text-slate-700">
                          {contract.contractName}
                        </span>
                        <span className="block text-[10px] text-slate-400">
                          {contract.contractType} • DP {Number(contract.dpPercentage)}% • Retensi{' '}
                          {Number(contract.retentionPercentage)}%
                        </span>
                      </td>
                      {columns.map((column) => {
                        const month = source?.get(column.key);
                        const value = month?.totalCashIn ?? '0';

                        return (
                          <td
                            key={column.key}
                            className={`${cellClass} ${
                              Number(value) > 0 ? 'text-emerald-700' : 'text-slate-300'
                            }`}
                          >
                            {Number(value) > 0 ? formatCurrency(value) : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}

                <tr className="bg-emerald-50/60 font-semibold text-emerald-800">
                  <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-emerald-50 px-3 py-1.5">
                    Total Cash In
                  </td>
                  {monthRows.map((month) => (
                    <td
                      key={periodKey(month.periodYear, month.periodMonth)}
                      className={cellClass}
                    >
                      {formatCurrency(month.totalCashIn)}
                    </td>
                  ))}
                </tr>

                <tr className="bg-white">
                  <td
                    colSpan={columns.length + 1}
                    className="sticky left-0 border-b border-slate-200 bg-white px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700"
                  >
                    Cash Out — Jadwal Pembayaran PO
                  </td>
                </tr>

                {items.map((item) => {
                  const source = cashOutByItem.get(item.purchaseOrderItemId);

                  return (
                    <tr key={item.purchaseOrderItemId} className="hover:bg-rose-50/30">
                      <td className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-3 py-1.5">
                        <span className="block font-medium text-slate-700">
                          {item.itemCode} · {item.poNumber ?? 'PO tanpa nomor'}
                        </span>
                        <span className="block text-[10px] text-slate-400">
                          {item.divisionCode} • {item.isForecast ? 'FORECAST' : 'PO RESMI'} •{' '}
                          {formatCurrency(item.poValue)}
                        </span>
                      </td>
                      {columns.map((column) => {
                        const value = source?.get(column.key);

                        return (
                          <td
                            key={column.key}
                            className={`${cellClass} ${
                              value && value.gt(0) ? 'text-rose-700' : 'text-slate-300'
                            }`}
                          >
                            {value && value.gt(0) ? formatCurrency(value.toFixed(2)) : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}

                {items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={columns.length + 1}
                      className="sticky left-0 px-3 py-4 text-center text-[11px] text-slate-400"
                    >
                      Belum ada jadwal pembayaran PO.
                    </td>
                  </tr>
                ) : null}

                <tr className="bg-rose-50/60 font-semibold text-rose-800">
                  <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-rose-50 px-3 py-1.5">
                    Total Cash Out
                  </td>
                  {monthRows.map((month) => (
                    <td
                      key={periodKey(month.periodYear, month.periodMonth)}
                      className={cellClass}
                    >
                      {formatCurrency(month.totalCashOut)}
                    </td>
                  ))}
                </tr>

                <tr className="bg-slate-100/80 font-semibold text-slate-800">
                  <td className="sticky left-0 z-10 border-r border-slate-200 bg-slate-100 px-3 py-1.5">
                    Nett Cash Flow
                  </td>
                  {monthRows.map((month) => (
                    <td
                      key={periodKey(month.periodYear, month.periodMonth)}
                      className={`${cellClass} ${
                        month.hasNegativeNett ? 'text-rose-600' : 'text-slate-800'
                      }`}
                    >
                      {formatCurrency(month.nettCashFlow)}
                    </td>
                  ))}
                </tr>

                <tr className="bg-indigo-50/70 font-semibold text-indigo-900">
                  <td className="sticky bottom-0 left-0 z-10 border-r border-slate-200 bg-indigo-50 px-3 py-1.5">
                    Cumulative Cash Balance
                  </td>
                  {monthRows.map((month) => (
                    <td
                      key={periodKey(month.periodYear, month.periodMonth)}
                      className={`${cellClass} ${
                        month.isCumulativeDeficit ? 'bg-rose-100/70 text-rose-700' : ''
                      }`}
                    >
                      {formatCurrency(month.cumulativeCashBalance)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Rincian Cash In per Kontrak"
            description="Bruto termin dipotong DP proporsional dan retensi; DP awal diterima pada bulan DP."
          />
          <CardBody className="space-y-4">
            {cashFlow.contracts.length === 0 ? (
              <EmptyState title="Belum ada kontrak" description="Tambahkan kontrak pada tab Master." />
            ) : (
              cashFlow.contracts.map((contract) => (
                <div key={contract.contractId} className="rounded-lg border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-emerald-50/40 px-3 py-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-800">
                        {contract.contractName}{' '}
                        <Badge tone={contract.contractType === 'UTAMA' ? 'indigo' : 'info'}>
                          {contract.contractType}
                        </Badge>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Nilai {formatCurrency(contract.contractValue)} • DP awal{' '}
                        {formatCurrency(contract.dpInitialTotal)}
                        {contract.dpPaymentPeriod
                          ? ` (${periodLabel(contract.dpPaymentPeriod.periodYear, contract.dpPaymentPeriod.periodMonth, 'long')})`
                          : ' (belum dijadwalkan)'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">
                        Total Cash In
                      </p>
                      <p className="text-sm font-semibold tabular-nums text-emerald-700">
                        {formatCurrency(contract.totalCashIn)}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-200 text-left text-[10px] uppercase tracking-wide text-slate-500">
                          <th className="px-3 py-1.5 font-semibold">Periode</th>
                          <th className="px-2 py-1.5 text-right font-semibold">Kumulatif</th>
                          <th className="px-2 py-1.5 text-right font-semibold">Delta</th>
                          <th className="px-2 py-1.5 text-right font-semibold">Bruto</th>
                          <th className="px-2 py-1.5 text-right font-semibold">Pot. DP</th>
                          <th className="px-2 py-1.5 text-right font-semibold">Retensi</th>
                          <th className="px-2 py-1.5 text-right font-semibold">Netto</th>
                          <th className="px-3 py-1.5 text-right font-semibold">Cash In</th>
                        </tr>
                      </thead>
                      <tbody>
                        {contract.months.map((month) => (
                          <tr
                            key={periodKey(month.periodYear, month.periodMonth)}
                            className="border-b border-slate-100 last:border-0"
                          >
                            <td className="px-3 py-1.5 text-slate-700">
                              {periodLabel(month.periodYear, month.periodMonth, 'long')}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">
                              {month.cumulativeProgress === null
                                ? '—'
                                : `${percentNumber(month.cumulativeProgress)}%`}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">
                              {percentNumber(month.deltaProgress)}%
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">
                              {formatCurrency(month.grossProgressAmount)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">
                              {formatCurrency(month.dpRecoveryAmount)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">
                              {formatCurrency(month.retentionAmount)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-slate-700">
                              {formatCurrency(month.netProgressAmount)}
                            </td>
                            <td className="px-3 py-1.5 text-right font-semibold tabular-nums text-emerald-700">
                              {formatCurrency(month.totalCashIn)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50 text-[10px] font-semibold text-slate-700">
                          <td className="px-3 py-1.5" colSpan={3}>
                            Total
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {formatCurrency(contract.totalGrossProgress)}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {formatCurrency(contract.totalDpRecovery)}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {formatCurrency(contract.totalRetention)}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {formatCurrency(contract.totalNetProgress)}
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums">
                            {formatCurrency(contract.totalCashIn)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              ))
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Rencana Progres Kumulatif"
            description={
              canManageFinance
                ? 'Isi persentase kumulatif per bulan, lalu simpan. Nilai kosong menghapus rencana bulan tersebut.'
                : 'Hanya ADMIN/KEUANGAN yang dapat mengubah rencana progres.'
            }
          />
          <CardBody className="space-y-4">
            {cashFlow.contracts.length === 0 ? (
              <EmptyState title="Belum ada kontrak" description="Tambahkan kontrak untuk mengisi progres." />
            ) : (
              cashFlow.contracts.map((contract) => (
                <div key={contract.contractId} className="rounded-lg border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-800">{contract.contractName}</p>
                      <p className="text-[11px] text-slate-500">
                        {contract.monthCount} bulan tercatat • progres akhir{' '}
                        {contract.months.length > 0
                          ? `${percentNumber(
                              [...contract.months]
                                .reverse()
                                .find((month) => month.cumulativeProgress !== null)
                                ?.cumulativeProgress ?? '0',
                            )}%`
                          : '—'}
                      </p>
                    </div>
                    {canManageFinance ? (
                      <Button
                        size="sm"
                        loading={savingContract === contract.contractId}
                        onClick={() => saveProgress(contract)}
                      >
                        Simpan Progres
                      </Button>
                    ) : null}
                  </div>
                  <div className="overflow-x-auto p-2">
                    <table className="border-collapse text-[11px]">
                      <thead>
                        <tr>
                          <th className="sticky left-0 z-10 bg-white px-2 py-1 text-left text-[10px] font-semibold text-slate-500">
                            Bulan
                          </th>
                          {columns.map((column) => (
                            <th
                              key={column.key}
                              className="min-w-[78px] px-1 py-1 text-center text-[10px] font-semibold text-slate-500"
                            >
                              {column.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="sticky left-0 z-10 bg-white px-2 py-1 text-[10px] text-slate-500">
                            Kumulatif %
                          </td>
                          {columns.map((column) => (
                            <td key={column.key} className="px-0.5 py-1">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step="0.01"
                                value={progress[contract.contractId]?.[column.key] ?? ''}
                                onChange={(event) =>
                                  setProgressValue(contract.contractId, column.key, event.target.value)
                                }
                                disabled={!canManageFinance}
                                className="h-7 w-[72px] rounded border border-slate-300 px-1.5 text-right text-[11px] tabular-nums text-slate-800 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-100 disabled:bg-slate-50 disabled:text-slate-500"
                                placeholder="—"
                              />
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Rincian Cash Out per Item PO"
          description={
            canManageFinance
              ? 'Tandai jadwal yang sudah dibayar. Perubahan langsung memengaruhi saldo kas.'
              : 'Verifikasi status pembayaran hanya dapat dilakukan ADMIN/KEUANGAN.'
          }
          action={
            <Badge tone={cashFlow.reconciliation.isBalanced ? 'success' : 'danger'}>
              {cashFlow.reconciliation.isBalanced ? 'CQ = 0' : 'CQ ≠ 0'}
            </Badge>
          }
        />
        <CardBody className="space-y-3">
          {items.length === 0 ? (
            <EmptyState
              title="Belum ada jadwal pembayaran"
              description="Buat item PO dengan target MOS agar jadwal DP dan pelunasan terbentuk."
            />
          ) : (
            items.map((item) => (
              <div key={item.purchaseOrderItemId} className="rounded-lg border border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <span className="font-mono text-[10px] text-slate-500">{item.itemCode}</span>
                      {item.poNumber ?? 'PO tanpa nomor'}
                      <Badge tone={item.isForecast ? 'info' : 'success'}>
                        {item.isForecast ? 'FORECAST' : 'PO RESMI'}
                      </Badge>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {item.divisionCode} • {item.description} • PO{' '}
                      {formatCurrency(item.poValue)} • DP {formatCurrency(item.dpAmount)} • Pelunasan{' '}
                      {formatCurrency(item.settlementAmount)}
                    </p>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Target MOS {formatDate(item.mosTargetDate)}
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-[10px] uppercase tracking-wide text-slate-500">
                        <th className="px-3 py-1.5 font-semibold">Termin</th>
                        <th className="px-2 py-1.5 font-semibold">Periode</th>
                        <th className="px-2 py-1.5 font-semibold">Jatuh Tempo</th>
                        <th className="px-2 py-1.5 text-right font-semibold">Nominal</th>
                        <th className="px-3 py-1.5 text-right font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {item.periods.map((period) => (
                        <tr key={period.scheduleId} className="border-b border-slate-100 last:border-0">
                          <td className="px-3 py-1.5">
                            <Badge tone={period.paymentType === 'DP' ? 'info' : 'violet'}>
                              {period.paymentType}
                            </Badge>
                          </td>
                          <td className="px-2 py-1.5 text-slate-600">
                            {periodLabel(period.periodYear, period.periodMonth, 'long')}
                          </td>
                          <td className="px-2 py-1.5 text-slate-600">{formatDate(period.dueDate)}</td>
                          <td className="px-2 py-1.5 text-right font-medium tabular-nums text-slate-800">
                            {formatCurrency(period.amount)}
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            {canManageFinance ? (
                              <Button
                                size="sm"
                                variant={period.isPaid ? 'success' : 'outline'}
                                loading={pendingSchedule === period.scheduleId}
                                onClick={() => togglePaid(period.scheduleId, !period.isPaid)}
                              >
                                {period.isPaid ? 'Lunas ✓' : 'Tandai Lunas'}
                              </Button>
                            ) : (
                              <Badge tone={period.isPaid ? 'success' : 'warning'}>
                                {period.isPaid ? 'Lunas' : 'Belum dibayar'}
                              </Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
}
