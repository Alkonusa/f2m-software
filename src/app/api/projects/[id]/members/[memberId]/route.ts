import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { removeProjectMember } from '@/server/services';

/** DELETE /api/projects/[id]/members/[memberId] — keluarkan anggota proyek (ADMIN). */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; memberId: string }> },
): Promise<Response> {
  try {
    const user = await requireAuth();
    const { id, memberId } = await params;

    await removeProjectMember(user.id, id, memberId);

    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
