import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { deleteContract } from '@/server/services';

/** DELETE /api/projects/[id]/contracts/[contractId] — hapus kontrak (ADMIN). */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; contractId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id, contractId } = await params;

    await deleteContract(user.id, id, contractId);

    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/projects/[id]/contracts/[contractId]', method: 'DELETE', userId });
  }
}
