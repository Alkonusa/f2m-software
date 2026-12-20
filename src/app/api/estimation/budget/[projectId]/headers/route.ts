import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { createEstimationHeader } from '@/server/services';
import type { EstimationHeaderCreateInput } from '@/server/validation';

/** POST /api/estimation/budget/[projectId]/headers — tambah Kode Budget (auto increment). */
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
    const header = await createEstimationHeader(
      user.id,
      projectId,
      body as EstimationHeaderCreateInput,
    );

    return Response.json({ header }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/estimation/budget/[projectId]/headers',
      method: 'POST',
      userId,
    });
  }
}
