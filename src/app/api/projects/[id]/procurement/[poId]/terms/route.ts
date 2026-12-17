import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import {
  listPurchaseOrderPaymentTerms,
  replacePoPaymentTerms,
} from '@/server/services';

/**
 * GET /api/projects/[id]/procurement/[poId]/terms — daftar termin pembayaran PO.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; poId: string }> },
): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;

    const { id, poId } = await params;
    const terms = await listPurchaseOrderPaymentTerms(user.id, id, poId);

    return Response.json({ terms });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/projects/[id]/procurement/[poId]/terms',
      method: 'GET',
      userId,
    });
  }
}

/**
 * PUT /api/projects/[id]/procurement/[poId]/terms — ganti seluruh termin PO
 * (khusus ADMIN/PURCHASING). Nominal direkonsiliasi CQ = 0 terhadap nilai PO.
 */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string; poId: string }> },
): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;

    const { id, poId } = await params;
    const body = (await request.json().catch(() => null)) as unknown;
    const terms = await replacePoPaymentTerms(user.id, id, poId, body);

    return Response.json({ terms });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/projects/[id]/procurement/[poId]/terms',
      method: 'PUT',
      userId,
    });
  }
}
