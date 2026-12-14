import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';

export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'VALIDATION_ERROR'
  | 'INTERNAL_ERROR'
  | 'SERVICE_UNAVAILABLE';

export interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

export interface AppErrorOptions {
  status?: number;
  code?: ErrorCode;
  details?: unknown;
  cause?: unknown;
}

/** Kesalahan domain yang membawa status HTTP dan kode error yang stabil. */
export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(message: string, options: AppErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.status = options.status ?? 500;
    this.code = options.code ?? 'INTERNAL_ERROR';
    this.details = options.details;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Sesi tidak valid atau sudah berakhir. Silakan login kembali.', details?: unknown) {
    super(message, { status: 401, code: 'UNAUTHORIZED', details });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Anda tidak memiliki hak akses untuk operasi ini.', details?: unknown) {
    super(message, { status: 403, code: 'FORBIDDEN', details });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Data yang diminta tidak ditemukan.', details?: unknown) {
    super(message, { status: 404, code: 'NOT_FOUND', details });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Operasi tidak dapat dilakukan karena konflik data.', details?: unknown) {
    super(message, { status: 409, code: 'CONFLICT', details });
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Data yang dikirim tidak valid.', details?: unknown) {
    super(message, { status: 422, code: 'VALIDATION_ERROR', details });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'Layanan sedang tidak tersedia. Coba beberapa saat lagi.', details?: unknown) {
    super(message, { status: 503, code: 'SERVICE_UNAVAILABLE', details });
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function zodFieldErrors(error: ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const field = issue.path.length > 0 ? issue.path.join('.') : '_form';
    const existing = fieldErrors[field] ?? [];
    existing.push(issue.message);
    fieldErrors[field] = existing;
  }

  return fieldErrors;
}

export interface NormalizedError {
  status: number;
  body: ErrorBody;
}

/** Memetakan error apa pun menjadi status HTTP + body JSON yang aman. */
export function normalizeError(error: unknown): NormalizedError {
  if (isAppError(error)) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      },
    };
  }

  if (error instanceof ZodError) {
    const fieldErrors = zodFieldErrors(error);

    return {
      status: 422,
      body: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Data yang dikirim tidak valid. Periksa kembali isian Anda.',
          details: { fieldErrors },
        },
      },
    };
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      return {
        status: 409,
        body: {
          error: {
            code: 'CONFLICT',
            message: 'Data dengan nilai unik yang sama sudah ada.',
            details: { prismaCode: error.code, target: error.meta?.target },
          },
        },
      };
    }

    if (error.code === 'P2025') {
      return {
        status: 404,
        body: {
          error: {
            code: 'NOT_FOUND',
            message: 'Data yang ingin diubah atau dihapus tidak ditemukan.',
            details: { prismaCode: error.code },
          },
        },
      };
    }

    if (error.code === 'P2003') {
      return {
        status: 409,
        body: {
          error: {
            code: 'CONFLICT',
            message: 'Data masih direferensikan oleh data lain sehingga tidak dapat diproses.',
            details: { prismaCode: error.code, field: error.meta?.field_name },
          },
        },
      };
    }
  }

  if (error instanceof Prisma.PrismaClientInitializationError) {
    return {
      status: 503,
      body: {
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Koneksi ke database gagal. Periksa konfigurasi DATABASE_URL.',
        },
      },
    };
  }

  if (error instanceof RangeError || error instanceof TypeError) {
    return {
      status: 422,
      body: {
        error: {
          code: 'VALIDATION_ERROR',
          message: error.message,
        },
      },
    };
  }

  const isProduction = process.env.NODE_ENV === 'production';

  return {
    status: 500,
    body: {
      error: {
        code: 'INTERNAL_ERROR',
        message: isProduction
          ? 'Terjadi kesalahan internal pada server.'
          : error instanceof Error
            ? error.message
            : 'Terjadi kesalahan internal pada server.',
      },
    },
  };
}

/** Response JSON baku untuk Route Handler. */
export function toErrorResponse(error: unknown): Response {
  const { status, body } = normalizeError(error);

  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}
