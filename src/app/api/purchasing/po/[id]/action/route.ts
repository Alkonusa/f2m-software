import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { actOnPurchasingPo } from '@/server/services';

/** POST /api/purchasing/po/[id]/action — submit, approve, atau reject PO Master. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    const body: unknown = await request.json().catch(() => null);
    const summaryOnly = new URL(request.url).searchParams.get('view') === 'summary';
    const po = await actOnPurchasingPo(user.id, id, body, { summaryOnly });

    return Response.json({ po });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/purchasing/po/[id]/action',
      method: 'POST',
      userId,
    });
  }
}
