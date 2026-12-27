'use client';

import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage } from '@/lib/api';
import type {
  FpbSourceItemDTO,
  PurchasingPoDTO,
  PurchasingPoPageDTO,
  PurchasingProjectOptionDTO,
} from '@/lib/dto';
import { PoConfirmDialog, type PoConfirmRequest } from './po-confirm-dialog';
import {
  draftFromPurchasingPo,
  emptyPurchasingPoDraft,
  newDraftLine,
  type PurchasingPoDraft,
  type PurchasingPoDraftLine,
} from './purchasing-po-draft';
import { PurchasingPoEditor } from './purchasing-po-editor';
import { PurchasingPoFpbModal } from './purchasing-po-fpb-modal';
import {
  PurchasingPoList,
  type PurchasingPoFilters,
} from './purchasing-po-list';

interface PendingConfirm extends PoConfirmRequest {
  action: () => void;
}

const EMPTY_FILTERS: PurchasingPoFilters = { q: '', status: 'ALL', projectId: '' };

export function PurchasingPoWorkspace({
  initialPage,
  projectOptions,
  role,
}: {
  initialPage: PurchasingPoPageDTO;
  projectOptions: PurchasingProjectOptionDTO[];
  role: string;
}) {
  const { toast } = useToast();
  const [pageData, setPageData] = useState(initialPage);
  const [filters, setFilters] = useState<PurchasingPoFilters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<PurchasingPoFilters>(EMPTY_FILTERS);
  const [currentPage, setCurrentPage] = useState(initialPage.page);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PurchasingPoDTO | null>(null);
  const [draft, setDraft] = useState<PurchasingPoDraft | null>(null);
  const [mode, setMode] = useState<'CREATE' | 'UPDATE'>('UPDATE');
  const [saving, setSaving] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [fpbOpen, setFpbOpen] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  const canManage = role === 'ADMIN' || role === 'PURCHASING';

  const loadPage = async (
    nextFilters: PurchasingPoFilters = appliedFilters,
    page = currentPage,
  ) => {
    const params = new URLSearchParams();
    if (nextFilters.q.trim()) params.set('q', nextFilters.q.trim());
    if (nextFilters.status !== 'ALL') params.set('status', nextFilters.status);
    if (nextFilters.projectId) params.set('projectId', nextFilters.projectId);
    params.set('page', String(page));

    try {
      const response = await apiRequest<{ page: PurchasingPoPageDTO }>(
        `/api/purchasing/po?${params.toString()}`,
      );
      setPageData(response.page);
      setCurrentPage(response.page.page);
      setAppliedFilters(nextFilters);
    } catch (error) {
      toast('danger', errorMessage(error));
    }
  };

  const selectPo = async (id: string) => {
    setLoadingDetail(true);
    setSelectedId(id);

    try {
      const response = await apiRequest<{ po: PurchasingPoDTO }>(`/api/purchasing/po/${id}`);
      setDetail(response.po);
      setDraft(draftFromPurchasingPo(response.po));
      setMode('UPDATE');
    } catch (error) {
      toast('danger', errorMessage(error));
    } finally {
      setLoadingDetail(false);
    }
  };

  const createPo = () => {
    setSelectedId(null);
    setDetail(null);
    setDraft(emptyPurchasingPoDraft(projectOptions[0]?.id ?? ''));
    setMode('CREATE');
  };

  const updateDraft = (patch: Partial<PurchasingPoDraft>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));

  const updateLine = (key: string, patch: Partial<PurchasingPoDraftLine>) =>
    setDraft((current) =>
      current
        ? {
            ...current,
            lines: current.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)),
          }
        : current,
    );

  const deleteLine = (key: string) =>
    setDraft((current) =>
      current ? { ...current, lines: current.lines.filter((line) => line.key !== key) } : current,
    );

  const addFromFpb = (items: FpbSourceItemDTO[]) => {
    if (items.length === 0) return;

    setDraft((current) =>
      current
        ? {
            ...current,
            lines: [
              ...current.lines.filter((line) => line.materialName.trim() !== ''),
              ...items.map((item) =>
                newDraftLine({
                  materialRequestItemId: item.materialRequestItemId,
                  budgetFpbItemId: item.budgetFpbItemId,
                  materialMasterId: item.materialMasterId,
                  materialName: item.materialName,
                  specification: item.specification ?? '',
                  uom: item.uom,
                  qty: item.remainingQty,
                  unitPrice: '0',
                  budgetUnitPrice: item.budgetUnitPrice,
                  budgetKind: item.budgetKind,
                  fpbRemaining: item.remainingQty,
                }),
              ),
            ],
          }
        : current,
    );
    toast('success', `${items.length} material dari FPB ditambahkan.`);
  };

  const validateDraft = (current: PurchasingPoDraft): string | null => {
    if (!current.projectId) return 'Proyek wajib dipilih.';
    if (!current.poDate) return 'Tanggal PO wajib diisi.';
    if (!current.supplierName.trim()) return 'Supplier wajib dipilih.';
    if (!current.brand.trim()) return 'Brand wajib diisi.';
    if (current.lines.length === 0) return 'PO minimal memiliki satu baris material.';
    if (current.lines.some((line) => !line.materialName.trim())) {
      return 'Nama material pada setiap baris wajib diisi.';
    }
    return null;
  };

  const save = async () => {
    if (!draft || saving) return;

    const invalid = validateDraft(draft);
    if (invalid) {
      toast('warning', invalid);
      return;
    }

    setSaving(true);

    const payload = {
      projectId: draft.projectId,
      poType: draft.poType,
      poDate: draft.poDate,
      supplierName: draft.supplierName,
      brand: draft.brand,
      note: draft.note,
      disc1Type: draft.disc1Type,
      disc1Value: draft.disc1Value,
      disc2Type: draft.disc2Type,
      disc2Value: draft.disc2Value,
      disc3Type: draft.disc3Type,
      disc3Value: draft.disc3Value,
      taxMode: draft.taxMode,
      taxPercent: draft.taxPercent,
      lines: draft.lines.map((line) => ({
        materialRequestItemId: line.materialRequestItemId,
        budgetFpbItemId: line.budgetFpbItemId,
        materialMasterId: line.materialMasterId,
        materialName: line.materialName,
        specification: line.specification || null,
        uom: line.uom,
        qty: line.qty,
        unitPrice: line.unitPrice,
        discountAmount: line.discountAmount || '0',
        budgetUnitPrice: line.budgetUnitPrice,
        budgetKind: line.budgetKind,
      })),
    };

    try {
      const response =
        mode === 'CREATE'
          ? await apiRequest<{ po: PurchasingPoDTO }>('/api/purchasing/po', {
              method: 'POST',
              body: JSON.stringify(payload),
            })
          : await apiRequest<{ po: PurchasingPoDTO }>(`/api/purchasing/po/${draft.id}`, {
              method: 'PATCH',
              body: JSON.stringify(payload),
            });

      setDetail(response.po);
      setDraft(draftFromPurchasingPo(response.po));
      setSelectedId(response.po.id);
      setMode('UPDATE');
      toast('success', `PO ${response.po.poNumber} tersimpan.`);
      await loadPage(appliedFilters, currentPage);
    } catch (error) {
      toast('danger', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (
    action: 'submit' | 'approve' | 'reject' | 'resetDraft',
    reason?: string,
    successMessage?: string,
  ) => {
    if (!detail || saving) return;

    setSaving(true);

    try {
      const response = await apiRequest<{ po: PurchasingPoDTO }>(
        `/api/purchasing/po/${detail.id}/action`,
        { method: 'POST', body: JSON.stringify({ action, reason }) },
      );
      setDetail(response.po);
      setDraft(draftFromPurchasingPo(response.po));
      toast('success', successMessage ?? 'Aksi PO berhasil.');
      window.dispatchEvent(new Event('f2m:approvals-changed'));
      await loadPage(appliedFilters, currentPage);
    } catch (error) {
      toast('danger', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const requestDelete = () => {
    if (!detail) return;

    setPendingConfirm({
      title: 'Hapus Purchase Order',
      message: `Hapus ${detail.poNumber}? PO hanya bisa dihapus saat DRAFT/DITOLAK dan belum tertaut ke F2M.`,
      confirmLabel: 'Hapus PO',
      tone: 'danger',
      action: async () => {
        try {
          await apiRequest(`/api/purchasing/po/${detail.id}`, { method: 'DELETE' });
          setDetail(null);
          setDraft(null);
          setSelectedId(null);
          toast('success', 'PO dihapus.');
          await loadPage(appliedFilters, currentPage);
        } catch (error) {
          toast('danger', errorMessage(error));
        }
      },
    });
  };

  const cancel = () => {
    if (!draft) return;

    setPendingConfirm({
      title: 'Batalkan perubahan',
      message: 'Perubahan yang belum disimpan akan dibuang.',
      confirmLabel: 'Batalkan Perubahan',
      tone: 'danger',
      action: () => {
        if (detail) {
          setDraft(draftFromPurchasingPo(detail));
          setMode('UPDATE');
        } else {
          setDraft(null);
          setSelectedId(null);
        }
        toast('info', 'Perubahan dibatalkan.');
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Purchasing • Purchase Order
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            PO Master per proyek dengan approval Direksi, lalu ditautkan ke item PO F2M.
          </p>
        </div>
        <Badge tone="info">{role}</Badge>
      </div>

      <Alert tone="info" title="Alur PO">
        Buat PO (DRAFT) → ajukan → Direksi setujui → PO muncul di pilihan F2M. Saat ditautkan,
        nilai PO disalin penuh dan terkunci; MOS serta termin tetap dikelola di proyek F2M.
      </Alert>

      <div className="grid gap-4 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-5">
          <PurchasingPoList
            rows={pageData.rows}
            filters={filters}
            selectedId={selectedId}
            projectOptions={projectOptions}
            page={pageData.page}
            totalPages={pageData.totalPages}
            total={pageData.total}
            onFilterChange={(patch) => setFilters((current) => ({ ...current, ...patch }))}
            onFind={() => loadPage(filters, 1)}
            onReset={() => {
              setFilters(EMPTY_FILTERS);
              loadPage(EMPTY_FILTERS, 1);
            }}
            onSelect={selectPo}
            onCreate={createPo}
            onPrev={() => loadPage(appliedFilters, currentPage - 1)}
            onNext={() => loadPage(appliedFilters, currentPage + 1)}
          />
        </div>

        <div className="min-w-0 xl:col-span-7">
          {loadingDetail ? (
            <Alert tone="info" title="Memuat PO">
              Mengambil detail PO…
            </Alert>
          ) : draft ? (
            <PurchasingPoEditor
              draft={draft}
              detail={detail}
              mode={mode}
              role={role}
              projectOptions={projectOptions}
              saving={saving}
              onChange={updateDraft}
              onLineChange={updateLine}
              onDeleteLine={deleteLine}
              onAddFromFpb={() => setFpbOpen(true)}
              onSave={save}
              onSubmit={() => runAction('submit', undefined, 'PO diajukan ke Direksi.')}
              onApprove={() => runAction('approve', undefined, 'PO disetujui Direksi.')}
              onReject={(reason) => runAction('reject', reason, 'PO ditolak dan dapat direvisi.')}
              onResetDraft={(reason) =>
                runAction('resetDraft', reason, 'PO dikembalikan ke draft oleh ADMIN.')
              }
              onDelete={requestDelete}
              onCancel={cancel}
            />
          ) : (
            <Alert tone="info" title="Belum ada PO dipilih">
              Pilih PO dari daftar di kiri{canManage ? ' atau buat PO baru' : ''}.
            </Alert>
          )}
        </div>
      </div>

      <PurchasingPoFpbModal
        open={fpbOpen}
        projectId={draft?.projectId ?? ''}
        poType={draft?.poType ?? 'PROJECT'}
        onClose={() => setFpbOpen(false)}
        onConfirm={addFromFpb}
      />

      <PoConfirmDialog
        request={pendingConfirm}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          const action = pendingConfirm?.action;
          setPendingConfirm(null);
          action?.();
        }}
      />
    </div>
  );
}
