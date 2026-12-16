import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  normalizeError,
  toErrorResponse,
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
    expect(result.body.error.message).not.toContain('detail internal');
  });

  it('memetakan P2003 menjadi 409 dan TypeError menjadi 422 dengan pesan generik', () => {
    const fkError = new Prisma.PrismaClientKnownRequestError('Foreign key failed', {
      code: 'P2003',
      clientVersion: '6.19.3',
      meta: { field_name: 'projectId' },
    });

    expect(normalizeError(fkError)).toMatchObject({
      status: 409,
      body: { error: { code: 'CONFLICT' } },
    });

    const typeError = normalizeError(new TypeError("Cannot read properties of undefined (reading 'x')"));
    expect(typeError.status).toBe(422);
    expect(typeError.body.error.code).toBe('VALIDATION_ERROR');
    expect(typeError.body.error.message).not.toContain('Cannot read properties');
  });

  it('kode Prisma tidak dikenal menjadi 500 dengan pesan Indonesia', () => {
    const unknownPrisma = new Prisma.PrismaClientKnownRequestError('Unknown', {
      code: 'P2999',
      clientVersion: '6.19.3',
    });

    const result = normalizeError(unknownPrisma);
    expect(result.status).toBe(500);
    expect(result.body.error.code).toBe('INTERNAL_ERROR');
    expect(result.body.error.message).toContain('database');
    expect(result.body.error.details).toMatchObject({ prismaCode: 'P2999' });
  });
});

describe('toErrorResponse', () => {
  it('mengembalikan JSON konsisten untuk P2002 (409) dan P2025 (404)', async () => {
    const uniqueError = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '6.19.3',
      meta: { target: ['code'] },
    });
    const uniqueResponse = toErrorResponse(uniqueError, {
      route: '/api/projects',
      method: 'POST',
      userId: 'user-1',
    });
    expect(uniqueResponse.status).toBe(409);
    await expect(uniqueResponse.json()).resolves.toMatchObject({
      error: { code: 'CONFLICT', message: 'Data dengan nilai unik yang sama sudah ada.' },
    });

    const missingError = new Prisma.PrismaClientKnownRequestError('Record not found', {
      code: 'P2025',
      clientVersion: '6.19.3',
    });
    const missingResponse = toErrorResponse(missingError, {
      route: '/api/projects/[id]',
      method: 'DELETE',
    });
    expect(missingResponse.status).toBe(404);
    await expect(missingResponse.json()).resolves.toMatchObject({
      error: { code: 'NOT_FOUND', message: 'Data yang ingin diubah atau dihapus tidak ditemukan.' },
    });
  });

  it('mencatat error 500 secara terstruktur dengan route, method, userId, dan error', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = toErrorResponse(new Error('koneksi putus'), {
      route: '/api/projects/[id]/cashflow',
      method: 'POST',
      userId: 'user-9',
    });

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'INTERNAL_ERROR' },
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[0]).toBe('[api-error]');
    expect(errorSpy.mock.calls[0]?.[1]).toMatchObject({
      route: '/api/projects/[id]/cashflow',
      method: 'POST',
      userId: 'user-9',
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'koneksi putus',
    });

    errorSpy.mockRestore();
  });

  it('tidak mencatat console.error untuk error 4xx yang sudah terpetakan', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = toErrorResponse(new ForbiddenError('Akses ditolak'), {
      route: '/api/admin/users',
      method: 'POST',
      userId: 'user-2',
    });

    expect(response.status).toBe(403);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
