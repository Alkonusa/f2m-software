import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { deletePurchasingPo, getPurchasingPo, updatePurchasingPo } from '@/server/services';

/** GET /api/purchasing/po/[id] — detail PO Master beserta baris material. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    const po = await getPurchasingPo(user.id, id);

    return Response.json({ po });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/purchasing/po/[id]', method: 'GET', userId });
  }
}

/** PATCH /api/purchasing/po/[id] — ubah PO saat masih DRAFT/DITOLAK. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    const body: unknown = await request.json().catch(() => null);
    const po = await updatePurchasingPo(user.id, id, body);

    return Response.json({ po });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/purchasing/po/[id]', method: 'PATCH', userId });
  }
}

/** DELETE /api/purchasing/po/[id] — hapus PO DRAFT/DITOLAK yang belum tertaut. */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    await deletePurchasingPo(user.id, id);

    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/purchasing/po/[id]', method: 'DELETE', userId });
  }
}
