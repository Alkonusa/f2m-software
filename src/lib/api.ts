export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const API_REQUEST_TIMEOUT_MS = 15_000;

function fallbackHttpMessage(status: number): string {
  switch (status) {
    case 400:
      return 'Permintaan tidak valid. Periksa kembali data yang dikirim.';
    case 401:
      return 'Sesi Anda sudah berakhir. Silakan login kembali.';
    case 403:
      return 'Anda tidak memiliki hak akses untuk melakukan operasi ini.';
    case 404:
      return 'Data yang diminta tidak ditemukan.';
    case 408:
      return 'Waktu permintaan habis. Silakan coba lagi.';
    case 409:
      return 'Operasi tidak dapat dilakukan karena konflik data.';
    case 422:
      return 'Data yang dikirim tidak valid. Periksa kembali isian Anda.';
    case 429:
      return 'Terlalu banyak permintaan. Tunggu beberapa saat lalu coba lagi.';
    case 500:
      return 'Terjadi kesalahan internal pada server. Silakan coba lagi.';
    case 502:
      return 'Server sedang tidak dapat dijangkau (HTTP 502). Silakan coba beberapa saat lagi.';
    case 503:
      return 'Layanan sedang tidak tersedia (HTTP 503). Silakan coba beberapa saat lagi.';
    case 504:
      return 'Server tidak merespons tepat waktu (HTTP 504). Silakan coba beberapa saat lagi.';
    default:
      return `Terjadi kesalahan saat memproses permintaan (HTTP ${status}).`;
  }
}

function fallbackHttpCode(status: number): string {
  switch (status) {
    case 401:
      return 'UNAUTHORIZED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 408:
      return 'REQUEST_TIMEOUT';
    case 409:
      return 'CONFLICT';
    case 422:
      return 'VALIDATION_ERROR';
    case 502:
      return 'BAD_GATEWAY';
    case 503:
      return 'SERVICE_UNAVAILABLE';
    case 504:
      return 'GATEWAY_TIMEOUT';
    default:
      return 'INTERNAL_ERROR';
  }
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.name === 'TimeoutError')
  );
}

function isNetworkError(error: unknown): boolean {
  if (error instanceof TypeError) {
    return true;
  }

  return (
    error instanceof Error &&
    /failed to fetch|networkerror|network request failed|load failed/i.test(error.message)
  );
}

/** Pemanggil API internal dengan normalisasi error baku dari `toErrorResponse`. */
export async function apiRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const externalSignal = init.signal ?? null;
  let timedOut = false;

  const onExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, API_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        ...(init.headers ?? {}),
      },
    });

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();
    let body: unknown = null;
    let parseFailed = false;

    if (text.length > 0) {
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
        parseFailed = true;
      }
    }

    if (!response.ok) {
      const payload = (body ?? {}) as ApiErrorBody;
      const serverMessage =
        typeof payload.error?.message === 'string' && payload.error.message.trim() !== ''
          ? payload.error.message
          : null;
      const message = serverMessage ?? fallbackHttpMessage(response.status);

      throw new ApiClientError(
        message,
        response.status,
        payload.error?.code ?? fallbackHttpCode(response.status),
        payload.error?.details,
      );
    }

    if (parseFailed) {
      throw new ApiClientError(
        'Respons server tidak dapat dibaca (bukan JSON yang valid). Silakan coba lagi.',
        response.status,
        'INVALID_RESPONSE',
      );
    }

    return body as T;
  } catch (error) {
    if (error instanceof ApiClientError) {
      throw error;
    }

    if (timedOut) {
      throw new ApiClientError(
        'Waktu permintaan habis (15 detik). Server tidak merespons, silakan coba lagi.',
        408,
        'REQUEST_TIMEOUT',
      );
    }

    if (isAbortError(error)) {
      throw new ApiClientError(
        'Permintaan dibatalkan sebelum selesai. Silakan coba lagi.',
        499,
        'REQUEST_ABORTED',
      );
    }

    if (isNetworkError(error)) {
      throw new ApiClientError(
        'Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.',
        0,
        'NETWORK_ERROR',
      );
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);

    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/** Mengambil pesan field error zod (422) bila ada. */
export function fieldErrorMessage(error: unknown, field: string): string | undefined {
  if (!(error instanceof ApiClientError)) {
    return undefined;
  }

  const details = error.details as { fieldErrors?: Record<string, string[]> } | undefined;
  const messages = details?.fieldErrors?.[field];

  return messages?.[0];
}

/** Ringkasan pesan error siap tampil di UI (selalu berbahasa Indonesia & tidak kosong). */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    return error.message.trim() || 'Terjadi kesalahan saat memproses permintaan.';
  }

  if (error instanceof Error) {
    if (error.name === 'AbortError' || error.name === 'TimeoutError') {
      return 'Permintaan dibatalkan atau melewati batas waktu. Silakan coba lagi.';
    }

    if (isNetworkError(error)) {
      return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.';
    }

    const message = error.message.trim();
    if (message) {
      return message;
    }
  }

  if (typeof error === 'string' && error.trim() !== '') {
    return error;
  }

  return 'Terjadi kesalahan yang tidak diketahui.';
}
