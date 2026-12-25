'use client';

import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage } from '@/lib/api';
import type { PurchasingPoDTO, PurchasingPoPageDTO, PurchasingProjectOptionDTO } from '@/lib/dto';
import { DireksiPoDetailModal } from './direksi-po-detail-modal';
import { DireksiPoList } from './direksi-po-list';
import { PoConfirmDialog, type PoConfirmRequest } from './po-confirm-dialog';
import { PoRejectDialog } from './po-reject-dialog';
import type { PurchasingPoFilters } from './purchasing-po-list';

interface PendingConfirm extends PoConfirmRequest {
  action: () => void;
}

const EMPTY_FILTERS: PurchasingPoFilters = { q: '', status: 'ALL', projectId: '' };

export function DireksiPoWorkspace({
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
  const [selectedPo, setSelectedPo] = useState<PurchasingPoDTO | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PurchasingPoDTO | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadPage = async (
    nextFilters: PurchasingPoFilters = appliedFilters,
    page = currentPage,
  ) => {
    const params = new URLSearchParams();
    if (nextFilters.q.trim()) params.set('q', nextFilters.q.trim());
    if (nextFilters.status !== 'ALL') params.set('status', nextFilters.status);
    if (nextFilters.projectId) params.set('projectId', nextFilters.projectId);
    params.set('page', String(page));
    params.set('view', 'summary');

    try {
      const response = await apiRequest<{ page: PurchasingPoPageDTO }>(
        `/api/purchasing/po?${params.toString()}`,
      );
      setPageData(response.page);
      setCurrentPage(response.page.page);
      setAppliedFilters(nextFilters);
      setSelectedPo((current) => {
        if (!current) return current;
        return response.page.rows.find((row) => row.id === current.id) ?? null;
      });
    } catch (error) {
      toast('danger', errorMessage(error));
    }
  };

  const runAction = async (
    po: PurchasingPoDTO,
    action: 'approve' | 'reject',
    reason?: string,
  ) => {
    if (busyId) return;
    setBusyId(po.id);
    setActionError(null);

    try {
      const response = await apiRequest<{ po: PurchasingPoDTO }>(
        `/api/purchasing/po/${po.id}/action?view=summary`,
        { method: 'POST', body: JSON.stringify({ action, reason }) },
      );
      toast(
        'success',
        action === 'approve' ? 'PO disetujui Direksi.' : 'PO ditolak dan dapat direvisi.',
      );
      window.dispatchEvent(new Event('f2m:approvals-changed'));
      setSelectedPo((current) => (current?.id === po.id ? response.po : current));
      setRejectTarget((current) => (current?.id === po.id ? null : current));
      await loadPage(appliedFilters, currentPage);
    } catch (error) {
      const message = errorMessage(error);
      setActionError(message);
      toast('danger', message);
    } finally {
      setBusyId(null);
    }
  };

  const requestApprove = (po: PurchasingPoDTO) => {
    if (busyId) return;
    setActionError(null);
    setPendingConfirm({
      title: 'Setujui Purchase Order',
      message: `Setujui ${po.poNumber}? PO akan berstatus DISETUJUI dan dapat ditautkan ke item PO F2M.`,
      confirmLabel: 'Setujui PO',
      tone: 'primary',
      action: () => void runAction(po, 'approve'),
    });
  };

  const requestReject = (po: PurchasingPoDTO) => {
    if (busyId) return;
    setActionError(null);
    setRejectTarget(po);
  };

  const closeDetail = () => {
    if (busyId) return;
    setSelectedPo(null);
    setActionError(null);
  };

  const cancelReject = () => {
    if (busyId) return;
    setRejectTarget(null);
    setActionError(null);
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
        Lihat detail PO lalu setujui atau tolak pengajuan. Material dimuat 10 baris per halaman saat
        scroll.
      </Alert>

      <DireksiPoList
        rows={pageData.rows}
        filters={filters}
        projectOptions={projectOptions}
        page={pageData.page}
        totalPages={pageData.totalPages}
        total={pageData.total}
        busyId={busyId}
        onFilterChange={(patch) => setFilters((current) => ({ ...current, ...patch }))}
        onFind={() => loadPage(filters, 1)}
        onReset={() => {
          setFilters(EMPTY_FILTERS);
          loadPage(EMPTY_FILTERS, 1);
        }}
        onView={(po) => {
          if (busyId) return;
          setActionError(null);
          setSelectedPo(po);
        }}
        onApprove={requestApprove}
        onReject={requestReject}
        onPrev={() => loadPage(appliedFilters, currentPage - 1)}
        onNext={() => loadPage(appliedFilters, currentPage + 1)}
      />

      <DireksiPoDetailModal
        open={selectedPo !== null}
        po={selectedPo}
        role={role}
        saving={busyId !== null}
        actionError={actionError}
        onClose={closeDetail}
        onApprove={() => selectedPo && requestApprove(selectedPo)}
        onReject={() => selectedPo && requestReject(selectedPo)}
      />

      <PoRejectDialog
        open={rejectTarget !== null}
        poNumber={rejectTarget?.poNumber ?? null}
        saving={busyId !== null}
        error={actionError}
        onCancel={cancelReject}
        onConfirm={(reason) => rejectTarget && void runAction(rejectTarget, 'reject', reason)}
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
