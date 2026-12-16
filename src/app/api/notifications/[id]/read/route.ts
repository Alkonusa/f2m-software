import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { markNotificationRead } from '@/server/services';


/** PATCH /api/notifications/[id]/read — tandai satu notifikasi milik user sebagai dibaca. */
export async function PATCH(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;

    const result = await markNotificationRead(user.id, id);

    return Response.json({ notification: result });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/notifications/[id]/read',
      method: 'PATCH',
      userId,
    });
  }
}
