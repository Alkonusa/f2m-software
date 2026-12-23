import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listApprovedPurchaseOrderOptions } from '@/server/services';

/** GET /api/purchasing/po/options?projectId= — PO disetujui yang belum tertaut ke F2M. */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get('projectId') ?? '';

    const options = await listApprovedPurchaseOrderOptions(user.id, projectId);

    return Response.json({ options });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/purchasing/po/options',
      method: 'GET',
      userId,
    });
  }
}
