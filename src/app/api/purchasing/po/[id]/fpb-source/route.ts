import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { getPurchasingPo, listFpbSourceItems } from '@/server/services';

/** GET /api/purchasing/po/[id]/fpb-source — item FPB disetujui yang masih punya sisa qty. */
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
    const items = await listFpbSourceItems(user.id, po.projectId, po.poType);

    return Response.json({ items });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/purchasing/po/[id]/fpb-source',
      method: 'GET',
      userId,
    });
  }
}
