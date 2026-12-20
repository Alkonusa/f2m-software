import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listMaterialRequestEstimationSources } from '@/server/services';
import { materialRequestEstimationSourceQuerySchema } from '@/server/validation';

/**
 * GET /api/operasional/fpb/source/estimation?projectId=&q=
 * Item Estimation Budget proyek beserta sisa qty yang masih bisa diminta.
 */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);
    const query = materialRequestEstimationSourceQuerySchema.parse({
      projectId: searchParams.get('projectId') ?? undefined,
      q: searchParams.get('q') ?? undefined,
    });

    return Response.json(await listMaterialRequestEstimationSources(user.id, query));
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/fpb/source/estimation',
      method: 'GET',
      userId,
    });
  }
}
