'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Alert, EmptyState } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { apiRequest, errorMessage } from '@/lib/api';
import type { ProcurementBudgetItemDTO, ProcurementMatrixDTO, ProjectDetailDTO } from '@/lib/dto';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Role } from '@/lib/roles';
import type { NotifyFn } from './project-workspace';
import { BudgetItemDialog } from './budget-item-dialog';
import { PurchaseOrderDialog } from './purchase-order-dialog';
import { SplitPoDialog } from './split-po-dialog';

export function ProcurementTab({
  project,
  procurement,
  effectiveRole,
  notify,
}: {
  project: ProjectDetailDTO;
  procurement: ProcurementMatrixDTO;
  effectiveRole: Role;
  notify: NotifyFn;
}) {
  const router = useRouter();
  const canManage = effectiveRole === 'ADMIN' || effectiveRole === 'PURCHASING';
  const canEditMos = effectiveRole === 'ADMIN' || effectiveRole === 'LAPANGAN';
  const [budgetDialog, setBudgetDialog] = useState<{
    open: boolean;
    budgetItemId?: string;
    divisionId?: string;
  }>({ open: false });
  const [poDialog, setPoDialog] = useState<{
    open: boolean;
    budgetItemId?: string;
    poId?: string;
  }>({ open: false });
  const [splitDialog, setSplitDialog] = useState<{ open: boolean; budgetItemId?: string }>({
    open: false,
  });

  const activeBudgetItem = procurement.items.find((item) => item.id === poDialog.budgetItemId);
  const editingBudgetItem = procurement.items.find((item) => item.id === budgetDialog.budgetItemId);
  const editingPo = activeBudgetItem?.purchaseOrders.find((order) => order.id === poDialog.poId);
  const splitBudgetItem = procurement.items.find((item) => item.id === splitDialog.budgetItemId);

  const deleteBudgetItem = async (item: ProcurementBudgetItemDTO) => {
    const hasPo = item.purchaseOrders.length > 0;
    const message = hasPo
      ? `Hapus item "${item.itemCode}" beserta ${item.purchaseOrders.length} PO dan seluruh jadwal pembayarannya?`
      : `Hapus item anggaran "${item.itemCode}"?`;

    if (!window.confirm(message)) {
      return;
    }

    try {
      await apiRequest(
        `/api/projects/${project.id}/procurement/budget/${item.id}${hasPo ? '?cascade=true' : ''}`,
        { method: 'DELETE' },
      );
      notify('success', 'Item anggaran dihapus.');
      router.refresh();
    } catch (error) {
      notify('danger', errorMessage(error));
    }
  };

  const deletePo = async (poId: string, label: string) => {
    if (!window.confirm(`Hapus ${label} beserta jadwal pembayarannya?`)) {
      return;
    }

    try {
      await apiRequest(`/api/projects/${project.id}/procurement/${poId}`, { method: 'DELETE' });
      notify('success', 'Item PO dihapus.');
      router.refresh();
    } catch (error) {
      notify('danger', errorMessage(error));
    }
  };

  const grouped = project.divisions.map((division) => ({
    division,
    items: procurement.items.filter((item) => item.divisionId === division.id),
  }));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Total Anggaran PB
          </p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-slate-900">
            {formatCurrency(procurement.totals.totalPbBudgetValue)}
          </p>
          <p className="text-[11px] text-slate-500">{procurement.totals.budgetItemCount} item anggaran</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Total Komitmen PO
          </p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-indigo-700">
            {formatCurrency(procurement.totals.totalPoValue)}
          </p>
          <p className="text-[11px] text-slate-500">{procurement.totals.poCount} item PO (Split PO)</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Selisih PB vs PO
          </p>
          <p
            className={`mt-1 text-sm font-semibold tabular-nums ${
              Number(procurement.totals.totalVariance) < 0 ? 'text-rose-600' : 'text-emerald-700'
            }`}
          >
            {formatCurrency(procurement.totals.totalVariance)}
          </p>
          <p className="text-[11px] text-slate-500">
            {procurement.totals.overBudgetItemCount} item melebihi pagu
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Status PO
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            {procurement.totals.poCount - countForecast(procurement)} resmi •{' '}
            {countForecast(procurement)} forecast
          </p>
          <p className="text-[11px] text-slate-500">PO forecast tidak dihitung sebagai komitmen final</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600 shadow-sm">
        <span className="font-semibold text-slate-700">Keterangan:</span>
        <Badge tone="info">FORECAST</Badge>
        <span>estimasi perencanaan</span>
        <Badge tone="success">PO RESMI</Badge>
        <span>PO bernomor final</span>
        <Badge tone="neutral">Milestone</Badge>
        <span>5 tanggal backward dari target MOS</span>
        {canEditMos ? (
          <>
            <span className="mx-1 h-3 w-px bg-slate-200" />
            <span>Anda dapat mengubah tanggal target MOS.</span>
          </>
        ) : null}
      </div>

      {procurement.warnings.length > 0 ? (
        <Alert tone="warning" title="Catatan pengadaan">
          <ul className="list-inside list-disc space-y-0.5">
            {procurement.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {procurement.items.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState
              title="Belum ada item anggaran"
              description={
                canManage
                  ? 'Tambahkan item anggaran (PB) per divisi, lalu pecah menjadi satu atau beberapa PO.'
                  : 'Purchasing belum membuat item anggaran untuk proyek ini.'
              }
              action={
                canManage ? (
                  <Button onClick={() => setBudgetDialog({ open: true })}>+ Item Anggaran</Button>
                ) : undefined
              }
            />
          </CardBody>
        </Card>
      ) : null}

      {grouped.map(({ division, items }) => (
        <Card key={division.id}>
          <CardHeader
            title={`Divisi ${division.code} — ${division.name}`}
            description={`${items.length} item anggaran • ${items.reduce((total, item) => total + item.purchaseOrders.length, 0)} PO`}
            action={
              canManage ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setBudgetDialog({ open: true, divisionId: division.id })}
                >
                  + Item
                </Button>
              ) : (
                <Badge tone="neutral">Divisi {division.code}</Badge>
              )
            }
          />
          <CardBody className="space-y-3">
            {items.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-[11px] text-slate-400">
                Belum ada item pada divisi ini.
              </p>
            ) : (
              items.map((item) => (
                <div key={item.id} className="rounded-lg border border-slate-200">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-500">{item.itemCode}</span>
                        <span className="text-xs font-semibold text-slate-800">{item.description}</span>
                        {item.aggregate.isOverBudget ? (
                          <Badge tone="danger">Melebihi pagu</Badge>
                        ) : item.aggregate.isFullyAllocated ? (
                          <Badge tone="success">Terpakai penuh</Badge>
                        ) : (
                          <Badge tone="neutral">Sisa anggaran</Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        PB {formatCurrency(item.pbBudgetValue)} • PO{' '}
                        {formatCurrency(item.aggregate.totalPoValue)} • Sisa{' '}
                        <span
                          className={
                            Number(item.aggregate.variance) < 0
                              ? 'font-semibold text-rose-600'
                              : 'font-semibold text-slate-700'
                          }
                        >
                          {formatCurrency(item.aggregate.variance)}
                        </span>
                        {item.specification ? ` • ${item.specification}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canManage ? (
                        <>
                          <Button
                            size="sm"
                            onClick={() =>
                              setPoDialog({ open: true, budgetItemId: item.id })
                            }
                          >
                            + PO
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSplitDialog({ open: true, budgetItemId: item.id })}
                          >
                            Split PO
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setBudgetDialog({ open: true, budgetItemId: item.id })
                            }
                          >
                            Ubah
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => deleteBudgetItem(item)}
                          >
                            Hapus
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>

                  {item.purchaseOrders.length === 0 ? (
                    <p className="px-3 py-4 text-center text-[11px] text-slate-400">
                      Belum ada PO. Nilai PB dihitung sekali meskipun dipecah menjadi beberapa PO.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[1180px] border-collapse text-[11px]">
                        <thead>
                          <tr className="border-b border-slate-200 text-left text-[10px] uppercase tracking-wide text-slate-500">
                            <th className="px-3 py-2 font-semibold">Status / No. PO</th>
                            <th className="px-2 py-2 font-semibold">Merk / Supplier</th>
                            <th className="px-2 py-2 text-right font-semibold">Nilai PO</th>
                            <th className="px-2 py-2 text-right font-semibold">DP / Pelunasan</th>
                            <th className="px-2 py-2 font-semibold">Target MOS</th>
                            <th className="px-2 py-2 font-semibold">Approval</th>
                            <th className="px-2 py-2 font-semibold">Maks. PO</th>
                            <th className="px-2 py-2 font-semibold">DP Due</th>
                            <th className="px-2 py-2 font-semibold">Giro</th>
                            <th className="px-2 py-2 font-semibold">Pelunasan</th>
                            <th className="px-3 py-2 text-right font-semibold">Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {item.purchaseOrders.map((order) => (
                            <tr key={order.id} className="border-b border-slate-100 last:border-0">
                              <td className="px-3 py-2 align-top">
                                <div className="flex flex-col gap-1">
                                  <Badge tone={order.isForecast ? 'info' : 'success'}>
                                    {order.isForecast ? 'FORECAST' : 'PO RESMI'}
                                  </Badge>
                                  <span className="font-mono text-[10px] text-slate-500">
                                    {order.poNumber ?? 'tanpa nomor'}
                                  </span>
                                  {order.heldSchedules.held ? (
                                    <Badge tone="warning">Jadwal ditahan</Badge>
                                  ) : null}
                                </div>
                              </td>
                              <td className="px-2 py-2 align-top text-slate-600">
                                <span className="block">{order.brand ?? '—'}</span>
                                <span className="block text-slate-400">{order.supplierName ?? '—'}</span>
                              </td>
                              <td className="px-2 py-2 text-right align-top font-semibold tabular-nums text-slate-800">
                                {formatCurrency(order.poValue)}
                              </td>
                              <td className="px-2 py-2 text-right align-top tabular-nums text-slate-600">
                                <span className="block">{formatCurrency(order.dpAmount)}</span>
                                <span className="block text-slate-400">
                                  {formatCurrency(order.settlementAmount)}
                                </span>
                              </td>
                              <td className="px-2 py-2 align-top">
                                <span className="block font-medium text-slate-700">
                                  {formatDate(order.mosTargetDate)}
                                </span>
                                <span className="block text-[10px] text-slate-400">
                                  {order.productionLeadDays} hari produksi • TOP{' '}
                                  {order.settlementTermDays} hari
                                </span>
                              </td>
                              <td className="px-2 py-2 align-top text-slate-600">
                                {formatDate(order.milestones.maxApprovalDate)}
                              </td>
                              <td className="px-2 py-2 align-top text-slate-600">
                                {formatDate(order.milestones.maxPoDate)}
                              </td>
                              <td className="px-2 py-2 align-top text-slate-600">
                                {formatDate(order.milestones.dpDueDate)}
                              </td>
                              <td className="px-2 py-2 align-top text-slate-600">
                                {formatDate(order.milestones.giroDate)}
                              </td>
                              <td className="px-2 py-2 align-top text-slate-600">
                                {formatDate(order.milestones.settlementDueDate)}
                              </td>
                              <td className="px-3 py-2 align-top text-right">
                                <div className="flex flex-col items-end gap-1">
                                  {canManage || canEditMos ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        setPoDialog({
                                          open: true,
                                          budgetItemId: item.id,
                                          poId: order.id,
                                        })
                                      }
                                    >
                                      {canManage ? 'Ubah' : 'Atur MOS'}
                                    </Button>
                                  ) : null}
                                  {canManage ? (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() =>
                                        deletePo(order.id, order.poNumber ?? 'PO tanpa nomor')
                                      }
                                    >
                                      Hapus
                                    </Button>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-50 text-[10px] font-semibold text-slate-600">
                            <td className="px-3 py-1.5" colSpan={2}>
                              Total PO item ini
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatCurrency(item.aggregate.totalPoValue)}
                            </td>
                            <td className="px-2 py-1.5 text-right text-slate-400" colSpan={7}>
                              Sisa terhadap PB: {formatCurrency(item.aggregate.variance)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              ))
            )}
          </CardBody>
        </Card>
      ))}

      {canManage ? (
        <>
          <BudgetItemDialog
            key={`budget-${budgetDialog.budgetItemId ?? budgetDialog.divisionId ?? 'new'}-${budgetDialog.open}`}
            open={budgetDialog.open}
            onClose={() => setBudgetDialog({ open: false })}
            projectId={project.id}
            divisions={project.divisions}
            budgetItem={editingBudgetItem}
            defaultDivisionId={budgetDialog.divisionId}
          />
          {activeBudgetItem ? (
            <PurchaseOrderDialog
              key={`po-${poDialog.poId ?? 'new'}-${poDialog.open}`}
              open={poDialog.open}
              onClose={() => setPoDialog({ open: false })}
              projectId={project.id}
              budgetItem={activeBudgetItem}
              purchaseOrder={editingPo}
              canEditDetails
              canEditMos={canEditMos}
            />
          ) : null}
          {splitBudgetItem ? (
            <SplitPoDialog
              key={`split-${splitBudgetItem.id}-${splitDialog.open}`}
              open={splitDialog.open}
              onClose={() => setSplitDialog({ open: false })}
              projectId={project.id}
              budgetItem={splitBudgetItem}
            />
          ) : null}
        </>
      ) : canEditMos ? (
        activeBudgetItem ? (
          <PurchaseOrderDialog
            key={`po-mos-${poDialog.poId ?? 'new'}-${poDialog.open}`}
            open={poDialog.open}
            onClose={() => setPoDialog({ open: false })}
            projectId={project.id}
            budgetItem={activeBudgetItem}
            purchaseOrder={editingPo}
            canEditDetails={false}
            canEditMos
          />
        ) : null
      ) : null}
    </div>
  );
}

function countForecast(procurement: ProcurementMatrixDTO): number {
  return procurement.items.reduce(
    (total, item) => total + item.purchaseOrders.filter((order) => order.isForecast).length,
    0,
  );
}
