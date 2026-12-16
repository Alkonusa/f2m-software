import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listAssignableUsers } from '@/server/services';

/** GET /api/users — daftar pengguna aktif untuk keanggotaan proyek (ADMIN). */
export async function GET(): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;

    return Response.json({ users: await listAssignableUsers(user.id) });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/users', method: 'GET', userId });
  }
}
