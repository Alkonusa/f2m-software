'use client';

import { Boxes, Eye, PackageCheck, PackageMinus, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { Alert, EmptyState } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PrintButton } from '@/components/print/print-button';
import { apiRequest, errorMessage } from '@/lib/api';
import type {
  MaterialIssueDTO,
  MaterialIssueListDTO,
  MaterialReceiptDTO,
  MaterialReceiptListDTO,
  ProjectWarehouseDTO,
} from '@/lib/dto';
import { formatDate, formatDecimal } from '@/lib/format';
import { LOGISTICS_WRITE_ROLES, type Role } from '@/lib/roles';
import {
  LogisticsConfirmDialog,
  LogisticsDetailDialog,
  LogisticsIssueDialog,
  LogisticsReceiptDialog,
} from './logistics-dialogs';
import type { NotifyFn } from './project-workspace';

type SubTab = 'ttm' | 'gudang' | 'fpmp';

const SUB_TABS: Array<{ key: SubTab; label: string; caption: string }> = [
  { key: 'ttm', label: 'TTM', caption: 'Material masuk dari PO' },
  { key: 'gudang', label: 'Gudang Proyek', caption: 'Saldo & mutasi stok' },
  { key: 'fpmp', label: 'FPMP', caption: 'Material keluar' },
];

const tableHead =
  'border-b border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-bold uppercase tracking-wide text-slate-600';
const tableCell = 'border-b border-slate-200 px-2.5 py-2 text-sm text-slate-800';
const tableCellRight = `${tableCell} text-right tabular-nums`;

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  DIAJUKAN: 'Diajukan ke Direksi',
  DISETUJUI: 'Disetujui Direksi',
  DITOLAK: 'Ditolak',
  DIPOSTING: 'Diposting',
};

function StatusBadge({ status }: { status: string }) {
  const tone =
    status === 'DIPOSTING' || status === 'DISETUJUI'
      ? 'success'
      : status === 'DITOLAK'
        ? 'danger'
        : status === 'DIAJUKAN'
          ? 'warning'
          : 'neutral';
  return <Badge tone={tone as never}>{STATUS_LABELS[status] ?? status}</Badge>;
}

type LogisticsAction =
  | 'submit'
  | 'approve'
  | 'reject'
  | 'post'
  | 'resetDraft'
  | 'requestRevision'
  | 'approveRevision'
  | 'rejectRevision';

function qtyByUomLabel(entries: Array<{ uom: string; qty: string }>): string {
  if (entries.length === 0) return '—';

  return entries.map((entry) => `${formatDecimal(entry.qty)} ${entry.uom}`).join(' • ');
}

function MiniKpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="num mt-0.5 text-lg font-semibold text-slate-900">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

function LogisticsActionButtons({
  kind,
  id,
  status,
  canWrite,
  isAdmin,
  acting,
  revisionStatus,
  onAction,
  onEdit,
}: {
  kind: 'ttm' | 'fpmp';
  id: string;
  status: string;
  canWrite: boolean;
  isAdmin: boolean;
  acting: boolean;
  revisionStatus?: string | null;
  onAction: (kind: 'ttm' | 'fpmp', id: string, action: LogisticsAction) => void;
  onEdit: (kind: 'ttm' | 'fpmp', id: string) => void;
}) {
  const btn = (label: string, action: LogisticsAction) => (
    <Button
      key={action}
      type="button"
      variant="ghost"
      size="sm"
      disabled={acting}
      onClick={() => onAction(kind, id, action)}
    >
      {label}
    </Button>
  );
  return (
    <>
      {canWrite && status === 'DRAFT' ? (
        <Button type="button" variant="ghost" size="sm" disabled={acting} onClick={() => onEdit(kind, id)}>
          Edit
        </Button>
      ) : null}
      {canWrite && (status === 'DRAFT' || status === 'DIAJUKAN' || status === 'DISETUJUI') ? btn('Posting', 'post') : null}
      {kind === 'fpmp' && status === 'DIPOSTING' && revisionStatus === 'MENUNGGU' ? (
        <span className="inline-flex items-center px-2 text-xs font-medium text-amber-700">
          Menunggu Revisi
        </span>
      ) : null}
      {kind === 'fpmp' && canWrite && !isAdmin && status === 'DIPOSTING' && revisionStatus !== 'MENUNGGU'
        ? btn('Ajukan Revisi', 'requestRevision')
        : null}
      {kind === 'fpmp' && isAdmin && status === 'DIPOSTING' && revisionStatus === 'MENUNGGU' ? (
        <>
          {btn('Setujui Revisi', 'approveRevision')}
          {btn('Tolak Revisi', 'rejectRevision')}
        </>
      ) : null}
      {isAdmin && (status === 'DISETUJUI' || status === 'DIPOSTING') && revisionStatus !== 'MENUNGGU' ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={acting}
          onClick={() => onAction(kind, id, 'resetDraft')}
        >
          {status === 'DIPOSTING' ? 'Unpost & Draft' : 'Kembalikan Draft'}
        </Button>
      ) : null}
    </>
  );
}

export function LogisticsTab({
  project,
  effectiveRole,
  notify,
}: {
  project: { id: string };
  effectiveRole: Role;
  notify: NotifyFn;
}) {
  const canWrite = LOGISTICS_WRITE_ROLES.includes(effectiveRole);

  const [sub, setSub] = useState<SubTab>('ttm');
  const [receipts, setReceipts] = useState<MaterialReceiptListDTO | null>(null);
  const [issues, setIssues] = useState<MaterialIssueListDTO | null>(null);
  const [warehouse, setWarehouse] = useState<ProjectWarehouseDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [receiptDialogOpen, setReceiptDialogOpen] = useState(false);
  const [issueDialogOpen, setIssueDialogOpen] = useState(false);
  const [receiptDetail, setReceiptDetail] = useState<MaterialReceiptDTO | null>(null);
  const [issueDetail, setIssueDetail] = useState<MaterialIssueDTO | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'ttm' | 'fpmp';
    id: string;
    number: string;
    status?: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);
  const [editingReceipt, setEditingReceipt] = useState<MaterialReceiptDTO | null>(null);
  const [editingIssue, setEditingIssue] = useState<MaterialIssueDTO | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [stockVersion, setStockVersion] = useState(0);
  const bumpStock = () => setStockVersion((v) => v + 1);
  const [receiptPage, setReceiptPage] = useState(1);
  const [issuePage, setIssuePage] = useState(1);
  const isAdmin = effectiveRole === 'ADMIN';

  // shortcut: alasan reject/reset via prompt; upgrade ke dialog bila volume aksi membesar.
  const runLogisticsAction = async (
    kind: 'ttm' | 'fpmp',
    id: string,
    action: LogisticsAction,
  ) => {
    if (actingId) return;
    let reason: string | undefined;
    if (
      action === 'reject' ||
      action === 'resetDraft' ||
      action === 'requestRevision' ||
      action === 'rejectRevision'
    ) {
      const promptText =
        action === 'reject'
          ? 'Alasan penolakan (wajib):'
          : action === 'requestRevision'
            ? 'Alasan pengajuan revisi FPMP terposting (wajib):'
            : action === 'rejectRevision'
              ? 'Alasan penolakan revisi (wajib):'
              : 'Alasan pengembalian ke draft oleh ADMIN (wajib):';
      const entered = window.prompt(promptText);
      if (!entered?.trim()) return;
      reason = entered.trim();
    } else if (
      action === 'post' &&
      !window.confirm('Posting sekarang? Stok gudang akan langsung bergerak.')
    ) {
      return;
    } else if (
      action === 'approveRevision' &&
      !window.confirm('Setujui revisi? FPMP akan dikembalikan ke draft dan stok gudang dibalik.')
    ) {
      return;
    }
    setActingId(id);
    setError(null);
    try {
      const path =
        kind === 'ttm'
          ? `/api/lapangan/ttm/${project.id}/${id}`
          : `/api/lapangan/fpmp/${project.id}/${id}`;
      await apiRequest(path, {
        method: 'POST',
        body: JSON.stringify({ action, reason }),
      });
      notify('success', `Aksi ${action} berhasil dijalankan.`);
      bumpStock();
      void loadReceipts();
      void loadIssues();
      void loadWarehouse();
    } catch (actionError) {
      setError(actionError);
    } finally {
      setActingId(null);
    }
  };

  const loadReceipts = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      setReceipts(await apiRequest<MaterialReceiptListDTO>(`/api/lapangan/ttm/${project.id}?page=${receiptPage}&pageSize=10`));
    } catch (loadError) {
      setError(loadError);
    } finally {
      setLoading(false);
    }
  }, [project.id, receiptPage]);

  const loadIssues = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      setIssues(await apiRequest<MaterialIssueListDTO>(`/api/lapangan/fpmp/${project.id}?page=${issuePage}&pageSize=10`));
    } catch (loadError) {
      setError(loadError);
    } finally {
      setLoading(false);
    }
  }, [project.id, issuePage]);

  const loadWarehouse = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      setWarehouse(
        await apiRequest<ProjectWarehouseDTO>(
          `/api/lapangan/gudang-proyek/${project.id}?movementLimit=100`,
        ),
      );
    } catch (loadError) {
      setError(loadError);
    } finally {
      setLoading(false);
    }
  }, [project.id]);

  useEffect(() => {
    if (sub === 'ttm') void loadReceipts();
    else if (sub === 'gudang') void loadWarehouse();
    else void loadIssues();
  }, [sub, loadReceipts, loadWarehouse, loadIssues]);

  const openReceiptDetail = async (id: string) => {
    if (detailLoading) return;
    setDetailLoading(true);
    setError(null);

    try {
      const body = await apiRequest<{ materialReceipt: MaterialReceiptDTO }>(
        `/api/lapangan/ttm/${project.id}/${id}`,
      );
      setReceiptDetail(body.materialReceipt);
    } catch (detailError) {
      setError(detailError);
    } finally {
      setDetailLoading(false);
    }
  };

  const openIssueDetail = async (id: string) => {
    if (detailLoading) return;
    setDetailLoading(true);
    setError(null);

    try {
      const body = await apiRequest<{ materialIssue: MaterialIssueDTO }>(
        `/api/lapangan/fpmp/${project.id}/${id}`,
      );
      setIssueDetail(body.materialIssue);
    } catch (detailError) {
      setError(detailError);
    } finally {
      setDetailLoading(false);
    }
  };

  const openReceiptForEdit = async (id: string) => {
    try {
      const body = await apiRequest<{ materialReceipt: MaterialReceiptDTO }>(
        `/api/lapangan/ttm/${project.id}/${id}`,
      );
      setEditingReceipt(body.materialReceipt);
      setReceiptDialogOpen(true);
    } catch (editError) {
      setError(editError);
    }
  };

  const openIssueForEdit = async (id: string) => {
    try {
      const body = await apiRequest<{ materialIssue: MaterialIssueDTO }>(
        `/api/lapangan/fpmp/${project.id}/${id}`,
      );
      setEditingIssue(body.materialIssue);
      setIssueDialogOpen(true);
    } catch (editError) {
      setError(editError);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      const path =
        deleteTarget.kind === 'ttm'
          ? `/api/lapangan/ttm/${project.id}/${deleteTarget.id}`
          : `/api/lapangan/fpmp/${project.id}/${deleteTarget.id}`;
      await apiRequest(path, { method: 'DELETE' });
      notify(
        'success',
        `${deleteTarget.kind === 'ttm' ? 'TTM' : 'FPMP'} ${deleteTarget.number} berhasil dihapus.`,
      );
      setDeleteTarget(null);
      bumpStock();
      void loadReceipts();
      void loadIssues();
      void loadWarehouse();
    } catch (deleteFailure) {
      setDeleteError(deleteFailure);
    } finally {
      setDeleting(false);
    }
  };

  const pager = (page: number, totalPages: number, set: (n: number) => void) => (
    <div className="flex items-center justify-between text-sm text-slate-600"><span>Halaman {page}/{totalPages}</span><span className="flex gap-2"><Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => set(page - 1)}>Sebelumnya</Button><Button type="button" variant="outline" size="sm" disabled={page >= totalPages} onClick={() => set(page + 1)}>Berikutnya</Button></span></div>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1.5">
        {SUB_TABS.map((item) => {
          const active = sub === item.key;

          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              onClick={() => setSub(item.key)}
              className={`flex-1 cursor-pointer rounded-md px-3 py-2 text-left transition sm:flex-none ${
                active
                  ? 'bg-white text-indigo-900 shadow-sm ring-1 ring-slate-200'
                  : 'text-slate-700 hover:bg-white/70'
              }`}
            >
              <span className="block text-sm font-semibold">{item.label}</span>
              <span className="block text-xs text-slate-500">{item.caption}</span>
            </button>
          );
        })}
      </div>

      {error ? (
        <Alert tone="danger" title="Gagal memuat data logistik">
          {errorMessage(error)}
        </Alert>
      ) : null}

      {sub === 'ttm' ? (
        <section className="space-y-3" aria-label="TTM">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Tanda Terima Material</h3>
              <p className="text-sm text-slate-600">
                {receipts ? `${receipts.total} TTM tercatat` : 'Memuat TTM…'}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void loadReceipts()}
                loading={loading}
                leadingIcon={<RefreshCw aria-hidden className="size-4" />}
              >
                Muat Ulang
              </Button>
              {canWrite ? (
                <Button
                  type="button"
                  onClick={() => setReceiptDialogOpen(true)}
                  leadingIcon={<Plus aria-hidden className="size-4" />}
                >
                  Buat TTM
                </Button>
              ) : null}
            </div>
          </div>

          {!receipts || receipts.receipts.length === 0 ? (
            <EmptyState
              title="Belum ada TTM"
              description="TTM mencatat material datang berdasarkan PO yang sudah disetujui Direksi."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full min-w-[860px] border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={tableHead}>No. Formulir TTM</th>
                    <th className={tableHead}>Tanggal</th>
                    <th className={tableHead}>PO / Supplier</th>
                    <th className={`${tableHead} text-right`}>Item</th>
                    <th className={tableHead}>Qty per UOM</th>
                    <th className={tableHead}>Penerima</th>
                    <th className={tableHead}>Status</th>
                    <th className={`${tableHead} text-right`}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.receipts.map((receipt) => (
                    <tr key={receipt.id} className="hover:bg-slate-50">
                      <td className={`${tableCell} font-mono text-xs`}>
                        <span className="block font-semibold text-slate-900">
                          {receipt.formNumber ?? receipt.receiptNumber}
                        </span>
                        <span className="block text-[11px] text-slate-500">
                          {receipt.receiptNumber}
                        </span>
                      </td>
                      <td className={tableCell}>{formatDate(receipt.receivedDate)}</td>
                      <td className={tableCell}>
                        <span className="font-medium">{receipt.poNumber}</span>
                        <span className="block text-xs text-slate-500">{receipt.supplierName}</span>
                      </td>
                      <td className={tableCellRight}>{receipt.itemCount}</td>
                      <td className={tableCell}>{qtyByUomLabel(receipt.qtyByUom)}</td>
                      <td className={tableCell}>{receipt.receivedBy.name}</td>
                      <td className={tableCell}>
                        <StatusBadge status={receipt.status} />
                        {receipt.hasActiveNotaBeli ? (
                          <span className="block text-[11px] text-slate-500">Ada Nota Beli</span>
                        ) : null}
                      </td>
                      <td className={`${tableCell} text-right`}>
                        <span className="inline-flex gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void openReceiptDetail(receipt.id)}
                            disabled={detailLoading}
                            leadingIcon={<Eye aria-hidden className="size-4" />}
                          >
                            Lihat
                          </Button>
                          <PrintButton
                            href={`/print/ttm/${receipt.projectId}/${receipt.id}`}
                            variant="ghost"
                          />
                          <LogisticsActionButtons
                            kind="ttm"
                            id={receipt.id}
                            status={receipt.status}
                            canWrite={canWrite}
                            
                            isAdmin={isAdmin}
                            acting={actingId === receipt.id}
                            onAction={(k, i, a) => void runLogisticsAction(k, i, a)}
                            onEdit={(k, i) => void openReceiptForEdit(i)}
                          />
                          {canWrite && (receipt.status === 'DRAFT' || receipt.status === 'DITOLAK') ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'ttm',
                                  id: receipt.id,
                                  number: receipt.formNumber ?? receipt.receiptNumber,
                                })
                              }
                              leadingIcon={<Trash2 aria-hidden className="size-4" />}
                            >
                              Hapus
                            </Button>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {receipts ? pager(receipts.page, receipts.totalPages, setReceiptPage) : null}
        </section>
      ) : null}

      {sub === 'gudang' ? (
        <section className="space-y-3" aria-label="Gudang proyek">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Gudang Proyek</h3>
              <p className="text-sm text-slate-600">Saldo = material masuk (TTM) − keluar (FPMP).</p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => void loadWarehouse()}
              loading={loading}
              leadingIcon={<RefreshCw aria-hidden className="size-4" />}
            >
              Muat Ulang
            </Button>
          </div>

          {warehouse ? (
            <>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <MiniKpi
                  label="Jenis Material"
                  value={String(warehouse.totals.materialCount)}
                  hint="Baris stok per material + UOM"
                />
                {warehouse.totals.qtyByUom.map((entry) => (
                  <MiniKpi
                    key={entry.uom}
                    label={`Saldo ${entry.uom}`}
                    value={formatDecimal(entry.onHand)}
                    hint={`Masuk ${formatDecimal(entry.qtyIn)} • Keluar ${formatDecimal(entry.qtyOut)}`}
                  />
                ))}
              </div>

              {warehouse.stocks.length === 0 ? (
                <EmptyState
                  title="Gudang masih kosong"
                  description="Stok akan muncul setelah TTM disimpan."
                />
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                  <table className="w-full min-w-[640px] border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className={tableHead}>Material</th>
                        <th className={tableHead}>UOM</th>
                        <th className={`${tableHead} text-right`}>Masuk</th>
                        <th className={`${tableHead} text-right`}>Keluar</th>
                        <th className={`${tableHead} text-right`}>Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {warehouse.stocks.map((stock) => (
                        <tr key={stock.id} className="hover:bg-slate-50">
                          <td className={`${tableCell} font-medium`}>{stock.materialName}</td>
                          <td className={tableCell}>{stock.uom}</td>
                          <td className={tableCellRight}>{formatDecimal(stock.qtyIn)}</td>
                          <td className={tableCellRight}>{formatDecimal(stock.qtyOut)}</td>
                          <td className={`${tableCellRight} font-semibold`}>
                            {formatDecimal(stock.qtyOnHand)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div>
                <h4 className="mb-2 text-sm font-semibold text-slate-800">Mutasi Terakhir</h4>
                {warehouse.movements.length === 0 ? (
                  <p className="text-sm text-slate-600">Belum ada mutasi stok.</p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                    <table className="w-full min-w-[720px] border-collapse text-sm">
                      <thead>
                        <tr>
                          <th className={tableHead}>Tanggal</th>
                          <th className={tableHead}>Dokumen</th>
                          <th className={tableHead}>Material</th>
                          <th className={tableHead}>UOM</th>
                          <th className={`${tableHead} text-right`}>Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {warehouse.movements.map((movement) => (
                          <tr key={movement.id} className="hover:bg-slate-50">
                            <td className={tableCell}>{formatDate(movement.movementDate)}</td>
                            <td className={tableCell}>
                              <span className="inline-flex items-center gap-1.5">
                                <Badge tone={movement.source === 'TTM' ? 'success' : 'warning'}>
                                  {movement.source}
                                </Badge>
                                <span className="font-mono text-xs">{movement.sourceNumber}</span>
                              </span>
                            </td>
                            <td className={tableCell}>{movement.materialName}</td>
                            <td className={tableCell}>{movement.uom}</td>
                            <td
                              className={`${tableCellRight} font-semibold ${
                                Number(movement.qty) < 0 ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {Number(movement.qty) > 0 ? '+' : ''}
                              {formatDecimal(movement.qty)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-600">Memuat gudang proyek…</p>
          )}
        </section>
      ) : null}

      {sub === 'fpmp' ? (
        <section className="space-y-3" aria-label="FPMP">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Form Pengeluaran Material Proyek
              </h3>
              <p className="text-sm text-slate-600">
                {issues ? `${issues.total} FPMP tercatat` : 'Memuat FPMP…'}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void loadIssues()}
                loading={loading}
                leadingIcon={<RefreshCw aria-hidden className="size-4" />}
              >
                Muat Ulang
              </Button>
              {canWrite ? (
                <Button
                  type="button"
                  onClick={() => setIssueDialogOpen(true)}
                  leadingIcon={<Plus aria-hidden className="size-4" />}
                >
                  Buat FPMP
                </Button>
              ) : null}
            </div>
          </div>

          {!issues || issues.issues.length === 0 ? (
            <EmptyState
              title="Belum ada FPMP"
              description="FPMP mencatat material keluar dari gudang proyek."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={tableHead}>No. Formulir FPMP</th>
                    <th className={tableHead}>Tanggal</th>
                    <th className={`${tableHead} text-right`}>Item</th>
                    <th className={tableHead}>Qty per UOM</th>
                    <th className={tableHead}>Dibuat Oleh</th>
                    <th className={tableHead}>Status</th>
                    <th className={`${tableHead} text-right`}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {issues.issues.map((issue) => (
                    <tr key={issue.id} className="hover:bg-slate-50">
                      <td className={`${tableCell} font-mono text-xs`}>
                        <span className="block font-semibold text-slate-900">
                          {issue.formNumber ?? issue.issueNumber}
                        </span>
                        <span className="block text-[11px] text-slate-500">{issue.issueNumber}</span>
                      </td>
                      <td className={tableCell}>{formatDate(issue.issueDate)}</td>
                      <td className={tableCellRight}>{issue.itemCount}</td>
                      <td className={tableCell}>{qtyByUomLabel(issue.qtyByUom)}</td>
                      <td className={tableCell}>{issue.issuedBy.name}</td>
                      <td className={tableCell}>
                        <StatusBadge status={issue.status} />
                      </td>
                      <td className={`${tableCell} text-right`}>
                        <span className="inline-flex gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void openIssueDetail(issue.id)}
                            disabled={detailLoading}
                            leadingIcon={<Eye aria-hidden className="size-4" />}
                          >
                            Lihat
                          </Button>
                          <LogisticsActionButtons
                            kind="fpmp"
                            id={issue.id}
                            status={issue.status}
                            canWrite={canWrite}
                            
                            isAdmin={isAdmin}
                            acting={actingId === issue.id}
                            revisionStatus={issue.revisionStatus}
                            onAction={(k, i, a) => void runLogisticsAction(k, i, a)}
                            onEdit={(k, i) => void openIssueForEdit(i)}
                          />
                          {canWrite && (issue.status === 'DRAFT' || issue.status === 'DITOLAK') ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'fpmp',
                                  id: issue.id,
                                  number: issue.formNumber ?? issue.issueNumber,
                                  status: issue.status,
                                })
                              }
                              leadingIcon={<Trash2 aria-hidden className="size-4" />}
                            >
                              Hapus
                            </Button>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {issues ? pager(issues.page, issues.totalPages, setIssuePage) : null}
        </section>
      ) : null}

      <LogisticsReceiptDialog
        open={receiptDialogOpen}
        editing={editingReceipt}
        onClose={() => {
          setReceiptDialogOpen(false);
          setEditingReceipt(null);
        }}
        projectId={project.id}
        onSaved={() => {
          notify('success', 'TTM berhasil disimpan sebagai draft. Stok bergerak setelah diposting.');
          void loadReceipts();
          void loadWarehouse();
        }}
      />

      <LogisticsIssueDialog
        open={issueDialogOpen}
        editing={editingIssue}
        onClose={() => {
          setIssueDialogOpen(false);
          setEditingIssue(null);
        }}
        projectId={project.id}
        refreshKey={stockVersion}
        onSaved={() => {
          bumpStock();
          notify('success', 'FPMP berhasil disimpan sebagai draft. Stok bergerak setelah diposting.');
          void loadIssues();
          void loadWarehouse();
        }}
      />

      <LogisticsDetailDialog
        open={receiptDetail !== null}
        onClose={() => setReceiptDetail(null)}
        title={`Detail TTM ${receiptDetail?.formNumber ?? receiptDetail?.receiptNumber ?? ''}`}
        meta={
          receiptDetail
            ? [
                { label: 'Nomor formulir', value: receiptDetail.formNumber ?? '—' },
                { label: 'Nomor sistem', value: receiptDetail.receiptNumber },
                { label: 'Tanggal terima', value: formatDate(receiptDetail.receivedDate) },
                { label: 'PO', value: receiptDetail.poNumber },
                { label: 'Supplier', value: receiptDetail.supplierName },
                { label: 'Penerima', value: receiptDetail.receivedBy.name },
                { label: 'Status', value: STATUS_LABELS[receiptDetail.status] ?? receiptDetail.status },
                ...(receiptDetail.rejectedReason
                  ? [{ label: 'Alasan ditolak', value: receiptDetail.rejectedReason }]
                  : []),
                { label: 'Catatan', value: receiptDetail.notes || '—' },
              ]
            : []
        }
        items={
          receiptDetail?.items.map((item) => ({
            id: item.id,
            materialName: item.materialName,
            uom: item.uom,
            qty: item.qtyReceived,
            note: item.specification ?? undefined,
          })) ?? []
        }
      />

      <LogisticsDetailDialog
        open={issueDetail !== null}
        onClose={() => setIssueDetail(null)}
        title={`Detail FPMP ${issueDetail?.formNumber ?? issueDetail?.issueNumber ?? ''}`}
        meta={
          issueDetail
            ? [
                { label: 'Nomor formulir', value: issueDetail.formNumber ?? '—' },
                { label: 'Nomor sistem', value: issueDetail.issueNumber },
                { label: 'Tanggal keluar', value: formatDate(issueDetail.issueDate) },
                { label: 'Dibuat oleh', value: issueDetail.issuedBy.name },
                { label: 'Status', value: STATUS_LABELS[issueDetail.status] ?? issueDetail.status },
                ...(issueDetail.rejectedReason
                  ? [{ label: 'Alasan ditolak', value: issueDetail.rejectedReason }]
                  : []),
                { label: 'Catatan', value: issueDetail.notes || '—' },
              ]
            : []
        }
        items={
          issueDetail?.items.map((item) => ({
            id: item.id,
            materialName: item.materialName,
            uom: item.uom,
            qty: item.qtyIssued,
          })) ?? []
        }
      />

      <LogisticsConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => void confirmDelete()}
        title="Hapus dokumen logistik"
        description={
          deleteTarget
            ? `Hapus ${deleteTarget.kind === 'ttm' ? 'TTM' : 'FPMP'} ${deleteTarget.number}? Saldo gudang akan disesuaikan kembali.`
            : ''
        }
        loading={deleting}
        error={deleteError}
      />

      <div className="sr-only" aria-live="polite">
        {loading
          ? 'Memuat data logistik…'
          : detailLoading
            ? 'Memuat detail dokumen…'
            : 'Data logistik siap.'}
      </div>

      <div className="flex flex-wrap gap-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1">
          <PackageCheck aria-hidden className="size-3.5" /> TTM menambah stok
        </span>
        <span className="inline-flex items-center gap-1">
          <PackageMinus aria-hidden className="size-3.5" /> FPMP mengurangi stok
        </span>
        <span className="inline-flex items-center gap-1">
          <Boxes aria-hidden className="size-3.5" /> Saldo per material + UOM
        </span>
      </div>
    </div>
  );
}
