import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { createPurchasingPo, listPurchasingPos } from '@/server/services';

/** GET /api/purchasing/po — daftar PO Master (dengan filter & pagination). */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);
    const summaryOnly = searchParams.get('view') === 'summary';
    const page = await listPurchasingPos(user.id, {
      q: searchParams.get('q') ?? undefined,
      status: searchParams.get('status') ?? undefined,
      projectId: searchParams.get('projectId') ?? undefined,
      page: searchParams.get('page') ?? undefined,
      pageSize: searchParams.get('pageSize') ?? undefined,
    }, { summaryOnly });

    return Response.json({ page });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/purchasing/po', method: 'GET', userId });
  }
}

/** POST /api/purchasing/po — buat PO Master baru (nomor otomatis). */
export async function POST(request: Request): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;
    const body: unknown = await request.json().catch(() => null);
    const po = await createPurchasingPo(user.id, body);

    return Response.json({ po }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/purchasing/po', method: 'POST', userId });
  }
}
