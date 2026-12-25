'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { apiRequest, errorMessage } from '@/lib/api';
import type { PurchasingPoDTO, PurchasingPoLineDTO, PurchasingPoLinesPageDTO } from '@/lib/dto';
import { formatCurrency, formatDate, formatDecimal } from '@/lib/format';
import { PURCHASING_STATUS_LABELS, PURCHASING_STATUS_TONE } from './purchasing-po-list';

const LINES_PAGE_SIZE = 10;

function SkeletonRows({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <tr key={index} data-testid="lines-skeleton-row" className="border-t border-slate-100">
          <td className="px-2.5 py-2" colSpan={8}>
            <div className="h-4 w-full animate-pulse rounded bg-slate-200" />
          </td>
        </tr>
      ))}
    </>
  );
}

export function DireksiPoDetailModal({
  open,
  po,
  role,
  saving,
  actionError,
  onClose,
  onApprove,
  onReject,
}: {
  open: boolean;
  po: PurchasingPoDTO | null;
  role: string;
  saving: boolean;
  actionError: string | null;
  onClose: () => void;
  onApprove: () => void;
  onReject: () => void;
}) {
  const [lines, setLines] = useState<PurchasingPoLineDTO[]>([]);
  const [loadedPage, setLoadedPage] = useState(0);
  const [totalLines, setTotalLines] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const requestTokenRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const fetchPage = useCallback(
    async (page: number) => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(LINES_PAGE_SIZE),
      });
      return apiRequest<PurchasingPoLinesPageDTO>(
        `/api/purchasing/po/${po?.id}/lines?${params.toString()}`,
      );
    },
    [po?.id],
  );

  const loadInitial = useCallback(async () => {
    if (!po?.id) return;
    const token = ++requestTokenRef.current;
    setLoadingInitial(true);
    setError(null);
    setLoadMoreError(null);
    setLines([]);
    setLoadedPage(0);
    setTotalLines(0);
    setHasMore(false);
    try {
      const response = await fetchPage(1);
      if (requestTokenRef.current !== token) return;
      setLines(response.lines);
      setLoadedPage(response.page);
      setTotalLines(response.total);
      setHasMore(response.hasMore);
    } catch (caught) {
      if (requestTokenRef.current !== token) return;
      setError(errorMessage(caught));
    } finally {
      if (requestTokenRef.current === token) setLoadingInitial(false);
    }
  }, [fetchPage, po?.id]);

  useEffect(() => {
    if (open && po?.id) {
      void loadInitial();
    }
    return () => {
      requestTokenRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, po?.id]);

  const loadMore = useCallback(async () => {
    if (!po?.id || loadingMoreRef.current || loadingInitial || !hasMore) return;
    const nextPage = loadedPage + 1;
    const token = requestTokenRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const response = await fetchPage(nextPage);
      if (requestTokenRef.current !== token) return;
      setLines((current) => {
        const seen = new Set(current.map((line) => line.id));
        return [...current, ...response.lines.filter((line) => !seen.has(line.id))];
      });
      setLoadedPage(response.page);
      setTotalLines(response.total);
      setHasMore(response.hasMore);
    } catch (caught) {
      if (requestTokenRef.current !== token) return;
      setLoadMoreError(errorMessage(caught));
    } finally {
      loadingMoreRef.current = false;
      if (requestTokenRef.current === token) setLoadingMore(false);
    }
  }, [fetchPage, hasMore, loadedPage, loadingInitial, po?.id]);

  useEffect(() => {
    if (!open) return;
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMore();
        }
      },
      { root, rootMargin: '120px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [open, loadMore]);

  const canDecide = role === 'DIREKSI' && po?.status === 'DIAJUKAN';
  const busy = saving || loadingInitial || loadingMore;

  return (
    <Modal
      open={open && po !== null}
      onClose={onClose}
      title={po ? `PO ${po.poNumber}` : 'Detail PO'}
      description={po ? `${po.supplierName} • ${po.brand}` : undefined}
      size="xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Tutup
          </Button>
          {canDecide ? (
            <>
              <Button onClick={onApprove} disabled={busy}>
                Setujui
              </Button>
              <Button variant="danger" onClick={onReject} disabled={busy}>
                Tolak
              </Button>
            </>
          ) : null}
        </>
      }
    >
      {po ? (
        <div className="space-y-4">
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Tanggal</p>
              <p className="font-medium text-slate-900">{formatDate(po.poDate)}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Proyek</p>
              <p className="font-medium text-slate-900">
                {po.projectCode} — {po.projectName}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Status</p>
              <Badge tone={PURCHASING_STATUS_TONE[po.status]}>
                {PURCHASING_STATUS_LABELS[po.status]}
              </Badge>{' '}
              <Badge tone={po.poType === 'PROJECT' ? 'indigo' : 'violet'}>
                {po.poType === 'PROJECT' ? 'Project' : 'Non Project'}
              </Badge>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Supplier</p>
              <p className="font-medium text-slate-900">{po.supplierName}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Brand</p>
              <p className="font-medium text-slate-900">{po.brand}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Total</p>
              <p className="font-medium text-slate-900">{formatCurrency(po.totalAmount)}</p>
            </div>
          </div>

          {po.note ? <p className="text-sm text-slate-600">{po.note}</p> : null}

          {po.status === 'DITOLAK' && po.rejectedReason ? (
            <Alert tone="danger" title="PO ditolak Direksi">
              {po.rejectedReason}
            </Alert>
          ) : null}

          {actionError ? (
            <Alert tone="danger" title="Aksi gagal">
              {actionError}
            </Alert>
          ) : null}

          <div>
            <h4 className="mb-2 text-sm font-semibold text-slate-900">
              Material ({lines.length} dari {totalLines || po.lineCount})
            </h4>

            {error ? (
              <div className="space-y-2">
                <Alert tone="danger" title="Gagal memuat material">
                  {error}
                </Alert>
                <Button size="sm" variant="outline" onClick={() => void loadInitial()}>
                  Coba lagi
                </Button>
              </div>
            ) : (
              <div ref={scrollRef} className="max-h-[360px] overflow-y-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
                    <tr>
                      <th scope="col" className="px-2.5 py-2 font-semibold">No</th>
                      <th scope="col" className="px-2.5 py-2 font-semibold">Material</th>
                      <th scope="col" className="px-2.5 py-2 text-right font-semibold">Qty</th>
                      <th scope="col" className="px-2.5 py-2 font-semibold">UOM</th>
                      <th scope="col" className="px-2.5 py-2 text-right font-semibold">Harga</th>
                      <th scope="col" className="px-2.5 py-2 text-right font-semibold">Diskon</th>
                      <th scope="col" className="px-2.5 py-2 text-right font-semibold">Total</th>
                      <th scope="col" className="px-2.5 py-2 font-semibold">Peringatan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingInitial ? (
                      <SkeletonRows count={10} />
                    ) : lines.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-3 py-8 text-center text-sm text-slate-500">
                          Belum ada material.
                        </td>
                      </tr>
                    ) : (
                      <>
                        {lines.map((line, index) => (
                          <tr key={line.id} className="border-t border-slate-100">
                            <td className="px-2.5 py-2 text-slate-500">{index + 1}</td>
                            <td className="px-2.5 py-2">
                              <span className="font-medium text-slate-900">{line.materialName}</span>
                              {line.specification ? (
                                <span className="block text-slate-500">{line.specification}</span>
                              ) : null}
                            </td>
                            <td className="px-2.5 py-2 text-right tabular-nums">{formatDecimal(line.qty)}</td>
                            <td className="px-2.5 py-2">{line.uom}</td>
                            <td className="px-2.5 py-2 text-right tabular-nums">{formatCurrency(line.unitPrice)}</td>
                            <td className="px-2.5 py-2 text-right tabular-nums">{formatCurrency(line.discountAmount)}</td>
                            <td className="px-2.5 py-2 text-right tabular-nums">{formatCurrency(line.lineTotal)}</td>
                            <td className="px-2.5 py-2">
                              {line.budgetWarning ? (
                                <Badge tone="warning">
                                  {line.budgetWarning === 'PRICE_OVER_BUDGET' ? 'Harga over budget' : 'Qty over budget'}
                                </Badge>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                        {loadingMore ? <SkeletonRows count={3} /> : null}
                      </>
                    )}
                  </tbody>
                </table>
                {hasMore || loadingMore ? <div ref={sentinelRef} className="h-1" /> : null}
                {loadingMore ? (
                  <p className="px-3 py-2 text-center text-xs text-slate-500">Memuat material berikutnya...</p>
                ) : null}
              </div>
            )}

            {loadMoreError ? (
              <div className="mt-2 space-y-2">
                <Alert tone="warning" title="Gagal memuat baris berikutnya">
                  {loadMoreError}
                </Alert>
                <Button size="sm" variant="outline" onClick={() => void loadMore()} disabled={loadingMore}>
                  Coba lagi
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
