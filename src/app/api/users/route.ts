import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listAssignableUsers } from '@/server/services';

/** GET /api/users — daftar pengguna aktif untuk keanggotaan proyek (ADMIN). */
export async function GET(): Promise<Response> {
  try {
    const user = await requireAuth();

    return Response.json({ users: await listAssignableUsers(user.id) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
