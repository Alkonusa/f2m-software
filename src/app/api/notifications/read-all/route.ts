import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { markAllNotificationsRead } from '@/server/services';


/** POST /api/notifications/read-all — tandai seluruh notifikasi milik user sebagai dibaca. */
export async function POST(): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;

    const result = await markAllNotificationsRead(user.id);

    return Response.json(result);
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/notifications/read-all',
      method: 'POST',
      userId,
    });
  }
}
