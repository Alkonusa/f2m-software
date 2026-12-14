import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { changeOwnPassword } from '@/server/services';
import type { ChangePasswordInput } from '@/server/validation';

/**
 * PATCH /api/auth/password — ganti password akun yang sedang login.
 * Payload: { currentPassword, newPassword }.
 */
export async function PATCH(request: Request): Promise<Response> {
  try {
    const user = await requireAuth();
    const body: unknown = await request.json().catch(() => null);
    await changeOwnPassword(user.id, body as ChangePasswordInput);

    return Response.json({ message: 'Password berhasil diubah.' }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
