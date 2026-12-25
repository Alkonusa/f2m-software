import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listPurchasingPoLines } from '@/server/services';

/** GET /api/purchasing/po/[id]/lines?page=1&pageSize=10 — baris material terpaginasi (maks 10). */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const result = await listPurchasingPoLines(user.id, id, {
      page: searchParams.get('page') ?? undefined,
      pageSize: searchParams.get('pageSize') ?? undefined,
    });

    return Response.json(result);
  } catch (error) {
    return toErrorResponse(error, { route: '/api/purchasing/po/[id]/lines', method: 'GET', userId });
  }
}
