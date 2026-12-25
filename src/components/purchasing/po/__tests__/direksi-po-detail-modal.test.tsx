// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiRequest } from '@/lib/api';
import { DireksiPoDetailModal } from '../direksi-po-detail-modal';
import { makeLine, makePo } from './direksi-po-test-fixtures';

vi.mock('@/lib/api', () => ({
  apiRequest: vi.fn(),
  errorMessage: (error: unknown) => (error instanceof Error ? error.message : 'error'),
}));

const apiRequestMock = vi.mocked(apiRequest);

let intersectionCallback: IntersectionObserverCallback | null = null;

class IntersectionObserverStub {
  constructor(callback: IntersectionObserverCallback) {
    intersectionCallback = callback;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

function triggerIntersect() {
  intersectionCallback?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderModal(po = makePo()) {
  const handlers = { onClose: vi.fn(), onApprove: vi.fn(), onReject: vi.fn() };
  render(
    <DireksiPoDetailModal
      open
      po={po}
      role="DIREKSI"
      saving={false}
      actionError={null}
      {...handlers}
    />,
  );
  return handlers;
}

describe('DireksiPoDetailModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    intersectionCallback = null;
    vi.stubGlobal('IntersectionObserver', IntersectionObserverStub);
  });

  it('menampilkan 10 skeleton row saat memuat halaman pertama lalu baris material', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValueOnce(pending.promise as never);

    renderModal();
    expect(screen.getAllByTestId('lines-skeleton-row')).toHaveLength(10);
    expect(apiRequestMock).toHaveBeenCalledWith(
      '/api/purchasing/po/po-1/lines?page=1&pageSize=10',
    );

    pending.resolve({
      lines: [makeLine('line-1')],
      page: 1,
      pageSize: 10,
      total: 1,
      totalPages: 1,
      hasMore: false,
    });

    expect(await screen.findByText('Material line-1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Setujui' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tolak' })).toBeInTheDocument();
  });

  it('memuat halaman berikutnya saat sentinel teramati dan dedupe berdasarkan id', async () => {
    apiRequestMock
      .mockResolvedValueOnce({
        lines: Array.from({ length: 10 }, (_, i) => makeLine(`line-${i + 1}`)),
        page: 1,
        pageSize: 10,
        total: 25,
        totalPages: 3,
        hasMore: true,
      } as never)
      .mockResolvedValueOnce({
        lines: [makeLine('line-1'), makeLine('line-11')],
        page: 2,
        pageSize: 10,
        total: 25,
        totalPages: 3,
        hasMore: true,
      } as never);

    renderModal();
    expect(await screen.findByText('Material line-10')).toBeInTheDocument();

    triggerIntersect();

    await waitFor(() =>
      expect(apiRequestMock).toHaveBeenCalledWith('/api/purchasing/po/po-1/lines?page=2&pageSize=10'),
    );
    expect(await screen.findByText('Material line-11')).toBeInTheDocument();
    expect(screen.getAllByText('Material line-1')).toHaveLength(1);
  });

  it('tidak menampilkan tombol keputusan untuk PO DISETUJUI', async () => {
    apiRequestMock.mockResolvedValueOnce({
      lines: [],
      page: 1,
      pageSize: 10,
      total: 0,
      totalPages: 1,
      hasMore: false,
    } as never);

    renderModal(makePo({ status: 'DISETUJUI', lineCount: 0 }));
    expect(await screen.findByText('Belum ada material.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Setujui' })).not.toBeInTheDocument();
  });

  it('menampilkan error halaman pertama dan bisa dicoba lagi', async () => {
    const user = userEvent.setup();
    apiRequestMock
      .mockRejectedValueOnce(new Error('Gagal jaringan'))
      .mockResolvedValueOnce({
        lines: [makeLine('line-1')],
        page: 1,
        pageSize: 10,
        total: 1,
        totalPages: 1,
        hasMore: false,
      } as never);

    renderModal();
    expect(await screen.findByText('Gagal jaringan')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByText('Material line-1')).toBeInTheDocument();
  });
});
