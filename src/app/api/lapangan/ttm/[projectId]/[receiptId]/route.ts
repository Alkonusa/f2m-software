import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { deleteMaterialReceipt, getMaterialReceipt } from '@/server/services';

/**
 * GET    /api/lapangan/ttm/[projectId]/[receiptId] — detail TTM.
 * DELETE /api/lapangan/ttm/[projectId]/[receiptId] — hapus TTM dan balikkan stok.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string; receiptId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId, receiptId } = await params;

    return Response.json({
      materialReceipt: await getMaterialReceipt(user.id, projectId, receiptId),
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/ttm/[projectId]/[receiptId]',
      method: 'GET',
      userId,
    });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ projectId: string; receiptId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId, receiptId } = await params;
    await deleteMaterialReceipt(user.id, projectId, receiptId);

    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/ttm/[projectId]/[receiptId]',
      method: 'DELETE',
      userId,
    });
  }
}
