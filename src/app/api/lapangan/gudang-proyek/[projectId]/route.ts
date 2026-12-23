import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { getProjectWarehouse } from '@/server/services';
import { projectStockQuerySchema } from '@/server/validation';

/**
 * GET /api/lapangan/gudang-proyek/[projectId]
 * Saldo stok gudang proyek (masuk TTM − keluar FPMP) beserta mutasi terakhir.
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
    const query = projectStockQuerySchema.parse({
      q: searchParams.get('q') ?? undefined,
      movementLimit: searchParams.get('movementLimit') ?? undefined,
    });

    return Response.json(await getProjectWarehouse(user.id, projectId, query));
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/gudang-proyek/[projectId]',
      method: 'GET',
      userId,
    });
  }
}
