import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { linkPurchaseOrderToItem } from '@/server/services';

/** POST /api/projects/[id]/procurement/[poId]/link-master — tautkan item PO ke PO Master (1:1). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; poId: string }> },
): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;
    const { id, poId } = await params;
    const body: unknown = await request.json().catch(() => null);
    const result = await linkPurchaseOrderToItem(user.id, id, poId, body);

    return Response.json(result);
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/projects/[id]/procurement/[poId]/link-master',
      method: 'POST',
      userId,
    });
  }
}
