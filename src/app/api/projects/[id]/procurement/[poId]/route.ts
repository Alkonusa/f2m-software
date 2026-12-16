import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { deletePurchaseOrderItem, upsertPurchaseOrderItem } from '@/server/services';
import type { PurchaseOrderUpsertInput } from '@/server/validation';

/** PATCH /api/projects/[id]/procurement/[poId] — ubah PO + regenerasi jadwal. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; poId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id, poId } = await params;
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const result = await upsertPurchaseOrderItem(user.id, id, {
      ...(body ?? {}),
      id: poId,
    } as PurchaseOrderUpsertInput);

    return Response.json(result);
  } catch (error) {
    return toErrorResponse(error, { route: '/api/projects/[id]/procurement/[poId]', method: 'PATCH', userId });
  }
}

/** DELETE /api/projects/[id]/procurement/[poId] — hapus satu item PO. */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; poId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id, poId } = await params;

    await deletePurchaseOrderItem(user.id, id, poId);

    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/projects/[id]/procurement/[poId]', method: 'DELETE', userId });
  }
}
