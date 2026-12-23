import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { createMaterialReceipt, listMaterialReceipts } from '@/server/services';
import {
  materialReceiptListQuerySchema,
  type MaterialReceiptCreateInput,
} from '@/server/validation';

/**
 * GET  /api/lapangan/ttm/[projectId] — daftar TTM proyek.
 * POST /api/lapangan/ttm/[projectId] — buat TTM (partial diperbolehkan).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId } = await params;
    const { searchParams } = new URL(request.url);
    const query = materialReceiptListQuerySchema.parse({
      q: searchParams.get('q') ?? undefined,
      purchaseOrderId: searchParams.get('purchaseOrderId') ?? undefined,
      page: searchParams.get('page') ?? undefined,
      pageSize: searchParams.get('pageSize') ?? undefined,
    });

    return Response.json(await listMaterialReceipts(user.id, projectId, query));
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/ttm/[projectId]',
      method: 'GET',
      userId,
    });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId } = await params;
    const body: unknown = await request.json().catch(() => null);
    const materialReceipt = await createMaterialReceipt(
      user.id,
      projectId,
      body as MaterialReceiptCreateInput,
    );

    return Response.json({ materialReceipt }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/ttm/[projectId]',
      method: 'POST',
      userId,
    });
  }
}
