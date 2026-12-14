import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { updateUser } from '@/server/services';
import type { UserUpdateInput } from '@/server/validation';

/** PATCH /api/admin/users/[userId] — ubah data, role, status, atau password (ADMIN). */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ userId: string }> },
): Promise<Response> {
  try {
    const user = await requireAuth();
    const { userId } = await params;
    const body: unknown = await request.json().catch(() => null);
    const updated = await updateUser(user.id, userId, body as UserUpdateInput);

    return Response.json({ user: updated }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
