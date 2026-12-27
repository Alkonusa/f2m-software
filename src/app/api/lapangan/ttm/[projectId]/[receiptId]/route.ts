import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import {
  actOnMaterialReceipt,
  deleteMaterialReceipt,
  getMaterialReceipt,
  updateMaterialReceipt,
} from '@/server/services';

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

/** PUT — revisi TTM draft/ditolak. POST — submit/approve/reject/post/resetDraft. */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ projectId: string; receiptId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId, receiptId } = await params;
    const body: unknown = await request.json().catch(() => null);
    return Response.json({
      materialReceipt: await updateMaterialReceipt(user.id, projectId, receiptId, body as never),
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/ttm/[projectId]/[receiptId]',
      method: 'PUT',
      userId,
    });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string; receiptId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId, receiptId } = await params;
    const body: unknown = await request.json().catch(() => null);
    return Response.json({
      materialReceipt: await actOnMaterialReceipt(user.id, projectId, receiptId, body),
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/ttm/[projectId]/[receiptId]',
      method: 'POST',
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
