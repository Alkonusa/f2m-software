import { afterEach, describe, expect, it, vi } from 'vitest';

import { API_REQUEST_TIMEOUT_MS, ApiClientError, apiRequest, errorMessage, fieldErrorMessage } from '../api';

function mockResponse(status: number, text: string): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => text,
  } as Response;
}

describe('apiRequest & errorMessage', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('mengembalikan body JSON pada respons sukses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(mockResponse(200, JSON.stringify({ ok: true }))),
    );

    await expect(apiRequest<{ ok: boolean }>('/api/contoh')).resolves.toEqual({ ok: true });
  });

  it('mengembalikan undefined untuk respons 204', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse(204, '')));

    await expect(apiRequest('/api/contoh', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('menormalkan kegagalan jaringan (TypeError Failed to fetch) menjadi NETWORK_ERROR', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    );

    let caught: unknown;
    try {
      await apiRequest('/api/contoh');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiClientError);
    expect(caught).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
    expect(errorMessage(caught)).toContain('Tidak dapat terhubung ke server');
    expect(errorMessage(caught)).not.toContain('Failed to fetch');
  });

  it('menormalkan timeout AbortError menjadi 408 REQUEST_TIMEOUT', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const error = new Error('Aborted');
              error.name = 'AbortError';
              reject(error);
            });
          }),
      ),
    );

    const pending = apiRequest('/api/contoh');
    const assertion = expect(pending).rejects.toMatchObject({
      status: 408,
      code: 'REQUEST_TIMEOUT',
    });

    await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);
    await assertion;
  });

  it('menormalkan pembatalan eksternal (AbortController) menjadi 499 REQUEST_ABORTED', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const error = new Error('The operation was aborted.');
              error.name = 'AbortError';
              reject(error);
            });
          }),
      ),
    );

    const controller = new AbortController();
    const pending = apiRequest('/api/contoh', { signal: controller.signal });
    const assertion = expect(pending).rejects.toMatchObject({
      status: 499,
      code: 'REQUEST_ABORTED',
    });

    controller.abort();
    await assertion;
  });

  it.each([
    [502, 'BAD_GATEWAY', '502'],
    [503, 'SERVICE_UNAVAILABLE', '503'],
    [504, 'GATEWAY_TIMEOUT', '504'],
  ])('respons non-JSON %i menghasilkan pesan Indonesia yang informatif', async (status, code, hint) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(mockResponse(status, '<html>Bad Gateway</html>')),
    );

    let caught: unknown;
    try {
      await apiRequest('/api/contoh');
    } catch (error) {
      caught = error;
    }

    expect(caught).toMatchObject({ status, code });
    expect(errorMessage(caught)).toContain(hint);
    expect(errorMessage(caught)).not.toContain('<html>');
    expect(errorMessage(caught)).not.toContain('Unexpected token');
  });

  it('memberi pesan default Indonesia untuk 401/403 tanpa body JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse(401, '')));
    await expect(apiRequest('/api/contoh')).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
      message: expect.stringContaining('Sesi Anda sudah berakhir'),
    });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse(403, 'Forbidden')));
    await expect(apiRequest('/api/contoh')).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
      message: expect.stringContaining('tidak memiliki hak akses'),
    });
  });

  it('mengambil pesan field error zod (422) melalui fieldErrorMessage', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockResponse(
          422,
          JSON.stringify({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Data tidak valid.',
              details: { fieldErrors: { poValue: ['Nilai PO wajib diisi.'] } },
            },
          }),
        ),
      ),
    );

    let caught: unknown;
    try {
      await apiRequest('/api/contoh');
    } catch (error) {
      caught = error;
    }

    expect(fieldErrorMessage(caught, 'poValue')).toBe('Nilai PO wajib diisi.');
    expect(fieldErrorMessage(caught, 'lainnya')).toBeUndefined();
    expect(fieldErrorMessage(new Error('bukan api'), 'poValue')).toBeUndefined();
  });

  it('menolak respons 2xx yang bukan JSON valid', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse(200, 'OK')));

    await expect(apiRequest('/api/contoh')).rejects.toMatchObject({
      status: 200,
      code: 'INVALID_RESPONSE',
      message: expect.stringContaining('bukan JSON'),
    });
  });

  it('errorMessage selalu mengembalikan pesan Indonesia yang tidak kosong', () => {
    expect(errorMessage(null)).toBe('Terjadi kesalahan yang tidak diketahui.');
    expect(errorMessage(undefined)).toBe('Terjadi kesalahan yang tidak diketahui.');
    expect(errorMessage('')).toBe('Terjadi kesalahan yang tidak diketahui.');
    expect(errorMessage(new Error(''))).toBe('Terjadi kesalahan yang tidak diketahui.');

    const abortError = new Error('aborted');
    abortError.name = 'AbortError';
    expect(errorMessage(abortError)).toContain('dibatalkan');

    expect(errorMessage(new TypeError('Failed to fetch'))).toContain(
      'Tidak dapat terhubung ke server',
    );
  });
});
