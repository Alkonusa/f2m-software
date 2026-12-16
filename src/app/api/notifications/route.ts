import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listNotifications } from '@/server/services';


/** GET /api/notifications — daftar notifikasi + jumlah belum dibaca untuk lonceng header. */
export async function GET(): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;

    const result = await listNotifications(user.id, user.role);

    return Response.json(result);
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/notifications',
      method: 'GET',
      userId,
    });
  }
}
