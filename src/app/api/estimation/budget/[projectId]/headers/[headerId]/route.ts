import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { deleteEstimationHeader, saveEstimationHeaderItems } from '@/server/services';
import type { SaveEstimationHeaderInput } from '@/server/validation';

/**
 * PUT    /api/estimation/budget/[projectId]/headers/[headerId] — simpan item satu pekerjaan.
 * DELETE /api/estimation/budget/[projectId]/headers/[headerId] — hapus Kode Budget.
 */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ projectId: string; headerId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId, headerId } = await params;
    const body: unknown = await request.json().catch(() => null);
    const header = await saveEstimationHeaderItems(
      user.id,
      projectId,
      headerId,
      body as SaveEstimationHeaderInput,
    );

    return Response.json({ header }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/estimation/budget/[projectId]/headers/[headerId]',
      method: 'PUT',
      userId,
    });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ projectId: string; headerId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId, headerId } = await params;
    const deleted = await deleteEstimationHeader(user.id, projectId, headerId);

    return Response.json(deleted, { status: 200 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/estimation/budget/[projectId]/headers/[headerId]',
      method: 'DELETE',
      userId,
    });
  }
}
