import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { resetUserPassword } from '@/server/services';

/**
 * POST /api/admin/users/[userId]/reset-password
 * Reset password 1-klik menjadi password sementara (khusus ADMIN).
 * Password sementara dikembalikan sekali pada respons agar dapat disalin Admin.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ userId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { userId: targetUserId } = await params;
    const result = await resetUserPassword(user.id, targetUserId);

    return Response.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/admin/users/[userId]/reset-password', method: 'POST', userId });
  }
}
