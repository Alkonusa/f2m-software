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

/** Pemanggil API internal dengan normalisasi error baku dari `toErrorResponse`. */
export async function apiRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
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

  if (text.length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    const payload = (body ?? {}) as ApiErrorBody;
    const message =
      payload.error?.message ??
      (response.status === 401
        ? 'Sesi Anda sudah berakhir. Silakan login kembali.'
        : 'Terjadi kesalahan saat memproses permintaan.');

    throw new ApiClientError(
      message,
      response.status,
      payload.error?.code ?? 'INTERNAL_ERROR',
      payload.error?.details,
    );
  }

  return body as T;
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

/** Ringkasan pesan error siap tampil di UI. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Terjadi kesalahan yang tidak diketahui.';
}
