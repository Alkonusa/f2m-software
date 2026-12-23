import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listReceiptSources } from '@/server/services';

/**
 * GET /api/lapangan/ttm/[projectId]/sources
 * PO berstatus DISETUJUI beserta sisa qty tiap baris yang masih bisa diterima.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId } = await params;

    return Response.json({ sources: await listReceiptSources(user.id, projectId) });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/ttm/[projectId]/sources',
      method: 'GET',
      userId,
    });
  }
}
