// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider, useToast } from '../toast';

function ToastHarness() {
  const { toast } = useToast();

  return (
    <div>
      <button type="button" onClick={() => toast('success', 'Data berhasil disimpan.')}>
        Sukses
      </button>
      <button type="button" onClick={() => toast('danger', 'Akses ditolak oleh server.')}>
        Gagal
      </button>
      <button type="button" onClick={() => toast('warning', 'Periode ini sudah ditutup.')}>
        Peringatan
      </button>
      <button
        type="button"
        onClick={() => toast('success', 'Pesan khusus.', { title: 'Tersimpan', durationMs: 1200 })}
      >
        Kustom
      </button>
    </div>
  );
}

function renderWithProvider() {
  return render(
    <ToastProvider>
      <ToastHarness />
    </ToastProvider>,
  );
}

describe('ToastProvider & Toast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('menampilkan toast sukses (hijau), gagal (merah, role alert), dan peringatan (kuning)', () => {
    renderWithProvider();

    fireEvent.click(screen.getByRole('button', { name: 'Sukses' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gagal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Peringatan' }));

    const successText = screen.getByText('Data berhasil disimpan.');
    const successToast = successText.closest('.toast-enter');
    expect(successToast).toHaveClass('bg-emerald-50');
    expect(successText.closest('[role="status"]')).toBeInTheDocument();
    expect(screen.getByText('Berhasil')).toBeInTheDocument();

    const dangerToast = screen.getByRole('alert');
    expect(dangerToast).toHaveTextContent('Gagal');
    expect(dangerToast).toHaveTextContent('Akses ditolak oleh server.');
    expect(dangerToast).toHaveClass('bg-rose-50');

    const warningToast = screen.getByText('Periode ini sudah ditutup.').closest('.toast-enter');
    expect(warningToast).toHaveClass('bg-amber-50');
    expect(warningToast).toHaveTextContent('Perhatian');
  });

  it('mendukung judul & durasi kustom serta tombol Tutup manual', () => {
    renderWithProvider();

    fireEvent.click(screen.getByRole('button', { name: 'Kustom' }));
    expect(screen.getByText('Tersimpan')).toBeInTheDocument();
    expect(screen.getByText('Pesan khusus.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tutup' }));
    expect(screen.queryByText('Pesan khusus.')).not.toBeInTheDocument();
  });

  it('menutup otomatis sesuai durasi tiap tone', () => {
    vi.useFakeTimers();
    renderWithProvider();

    fireEvent.click(screen.getByRole('button', { name: 'Sukses' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gagal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Peringatan' }));

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByText('Data berhasil disimpan.')).not.toBeInTheDocument();
    expect(screen.getByText('Akses ditolak oleh server.')).toBeInTheDocument();
    expect(screen.getByText('Periode ini sudah ditutup.')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByText('Periode ini sudah ditutup.')).not.toBeInTheDocument();
    expect(screen.getByText('Akses ditolak oleh server.')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByText('Akses ditolak oleh server.')).not.toBeInTheDocument();
  });

  it('menumpuk beberapa toast dan dapat ditutup satu per satu', () => {
    renderWithProvider();

    fireEvent.click(screen.getByRole('button', { name: 'Sukses' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gagal' }));
    expect(screen.getAllByRole('button', { name: 'Tutup' })).toHaveLength(2);

    fireEvent.click(screen.getAllByRole('button', { name: 'Tutup' })[0]);
    expect(screen.queryByText('Data berhasil disimpan.')).not.toBeInTheDocument();
    expect(screen.getByText('Akses ditolak oleh server.')).toBeInTheDocument();
  });

  it('useToast aman (no-op) saat dirender di luar provider', () => {
    render(<ToastHarness />);

    expect(() =>
      fireEvent.click(screen.getByRole('button', { name: 'Sukses' })),
    ).not.toThrow();
    expect(screen.queryByText('Data berhasil disimpan.')).not.toBeInTheDocument();
  });
});
