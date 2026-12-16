import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { createUser, listAllUsers } from '@/server/services';
import type { UserCreateInput } from '@/server/validation';

/**
 * GET  /api/admin/users — daftar seluruh pengguna + proyek yang diikuti.
 * POST /api/admin/users — tambah anggota baru (khusus ADMIN).
 */
export async function GET(): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;

    return Response.json({ users: await listAllUsers(user.id) });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/admin/users', method: 'GET', userId });
  }
}

export async function POST(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const body: unknown = await request.json().catch(() => null);
    // Payload divalidasi ulang oleh skema zod di dalam service.
    const created = await createUser(user.id, body as UserCreateInput);

    return Response.json({ user: created }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/admin/users', method: 'POST', userId });
  }
}
