import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  normalizeError,
} from '../errors';

describe('normalizeError', () => {
  it('memetakan AppError sesuai status dan kode', () => {
    expect(normalizeError(new UnauthorizedError())).toMatchObject({
      status: 401,
      body: { error: { code: 'UNAUTHORIZED' } },
    });

    expect(normalizeError(new ForbiddenError('Akses ditolak'))).toMatchObject({
      status: 403,
      body: { error: { code: 'FORBIDDEN', message: 'Akses ditolak' } },
    });

    expect(normalizeError(new NotFoundError())).toMatchObject({
      status: 404,
      body: { error: { code: 'NOT_FOUND' } },
    });

    expect(normalizeError(new ConflictError())).toMatchObject({
      status: 409,
      body: { error: { code: 'CONFLICT' } },
    });
  });

  it('memetakan ZodError menjadi 422 dengan fieldErrors', () => {
    const schema = z.object({
      email: z.email('Format email tidak valid.'),
      poValue: z.string().min(1, 'Nilai PO wajib diisi.'),
    });

    let caught: unknown;

    try {
      schema.parse({ email: 'bukan-email', poValue: '' });
    } catch (error) {
      caught = error;
    }

    const result = normalizeError(caught);

    expect(result.status).toBe(422);
    expect(result.body.error.code).toBe('VALIDATION_ERROR');
    expect(result.body.error.details).toMatchObject({
      fieldErrors: {
        email: ['Format email tidak valid.'],
        poValue: ['Nilai PO wajib diisi.'],
      },
    });
  });

  it('memetakan Prisma P2002 menjadi 409 dan P2025 menjadi 404', () => {
    const uniqueError = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '6.19.3',
      meta: { target: ['code'] },
    });

    expect(normalizeError(uniqueError)).toMatchObject({
      status: 409,
      body: { error: { code: 'CONFLICT' } },
    });

    const missingError = new Prisma.PrismaClientKnownRequestError('Record not found', {
      code: 'P2025',
      clientVersion: '6.19.3',
    });

    expect(normalizeError(missingError)).toMatchObject({
      status: 404,
      body: { error: { code: 'NOT_FOUND' } },
    });
  });

  it('memetakan RangeError/TypeError engine menjadi 422', () => {
    expect(normalizeError(new RangeError('Progres kumulatif menurun'))).toMatchObject({
      status: 422,
      body: { error: { code: 'VALIDATION_ERROR', message: 'Progres kumulatif menurun' } },
    });
  });

  it('error tak dikenal menjadi 500 tanpa membocorkan stack', () => {
    const result = normalizeError(new Error('detail internal'));

    expect(result.status).toBe(500);
    expect(result.body.error.code).toBe('INTERNAL_ERROR');
    expect(result.body.error).not.toHaveProperty('stack');
  });
});
