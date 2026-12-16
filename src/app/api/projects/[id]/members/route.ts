import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

import { requireAuth } from '@/server/auth';
import {
  ConflictError,
  ValidationError,
  isAppError,
  logRouteError,
  zodFieldErrors,
} from '@/server/errors';
import { upsertProjectMember } from '@/server/services';
import type { ProjectMemberInput } from '@/server/validation';

const DUPLICATE_MEMBER_MESSAGE =
  'Pengguna ini sudah terdaftar sebagai anggota pada proyek ini.';

function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): NextResponse {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details === undefined ? {} : { details }),
      },
    },
    { status },
  );
}

/** Menormalkan `projectRole` kosong menjadi `null` (memakai role global pengguna). */
function normalizeMemberBody(body: unknown): unknown {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return body;
  }

  const record = body as Record<string, unknown>;
  const role = record.projectRole;

  if (typeof role === 'string' && role.trim() === '') {
    return { ...record, projectRole: null };
  }

  if (role === undefined && 'projectRole' in record) {
    return { ...record, projectRole: null };
  }

  return record;
}

function prismaErrorCode(error: unknown): string | undefined {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code;
  }

  if (
    error !== null &&
    typeof error === 'object' &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code;
  }

  return undefined;
}

/** POST /api/projects/[id]/members — tambah anggota proyek (ADMIN). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    const body: unknown = await request.json().catch(() => null);
    const member = await upsertProjectMember(
      user.id,
      id,
      normalizeMemberBody(body) as ProjectMemberInput,
    );

    return NextResponse.json({ member }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return jsonError(
        400,
        'VALIDATION_ERROR',
        'Data yang dikirim tidak valid. Periksa kembali isian Anda.',
        { fieldErrors: zodFieldErrors(error) },
      );
    }

    if (error instanceof ValidationError) {
      return jsonError(400, 'VALIDATION_ERROR', error.message, error.details);
    }

    if (prismaErrorCode(error) === 'P2002') {
      return jsonError(409, 'CONFLICT', DUPLICATE_MEMBER_MESSAGE);
    }

    if (error instanceof ConflictError) {
      return jsonError(409, 'CONFLICT', error.message, error.details);
    }

    if (isAppError(error)) {
      return jsonError(error.status, error.code, error.message, error.details);
    }

    logRouteError(error, {
      route: '/api/projects/[id]/members',
      method: 'POST',
      userId,
    });

    return jsonError(
      500,
      'INTERNAL_ERROR',
      'Terjadi kesalahan pada server saat memproses anggota proyek.',
    );
  }
}
