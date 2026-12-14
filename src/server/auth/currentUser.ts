import { cache } from 'react';
import type { SystemRole } from '@prisma/client';

import { db } from '../db';
import { ForbiddenError, UnauthorizedError } from '../errors';
import { readSessionToken, verifySessionToken } from './session';

export interface AuthUser {
  id: string;
  username: string;
  email: string | null;
  name: string;
  role: SystemRole;
}

/**
 * Mengembalikan pengguna dari cookie sesi (atau `null`).
 * Di-cache per request agar tidak query berulang di Server Component.
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const token = await readSessionToken();
  const payload = await verifySessionToken(token);

  if (!payload) {
    return null;
  }

  const user = await db.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, username: true, email: true, name: true, role: true, isActive: true },
  });

  if (!user || !user.isActive) {
    return null;
  }

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    name: user.name,
    role: user.role,
  };
});

/** Wajib login; melempar 401 bila sesi tidak valid. */
export async function requireAuth(): Promise<AuthUser> {
  const user = await getCurrentUser();

  if (!user) {
    throw new UnauthorizedError();
  }

  return user;
}

/** Wajib login dengan salah satu role yang diizinkan; selain itu 403. */
export async function requireRole(...roles: SystemRole[]): Promise<AuthUser> {
  const user = await requireAuth();

  if (roles.length > 0 && !roles.includes(user.role)) {
    throw new ForbiddenError(
      `Role ${user.role} tidak memiliki hak akses untuk operasi ini.`,
      { roles, role: user.role },
    );
  }

  return user;
}
