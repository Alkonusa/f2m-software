import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listMaterialRequestMaterialSources } from '@/server/services';
import { materialRequestMaterialSourceQuerySchema } from '@/server/validation';

/**
 * GET /api/operasional/fpb/source/materials?q=&scope=BANTU|ALL
 * Master Material (maksimal 15 hasil): BANTU untuk FPB-MB, ALL untuk FPB-NP.
 */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);
    const query = materialRequestMaterialSourceQuerySchema.parse({
      q: searchParams.get('q') ?? undefined,
      scope: searchParams.get('scope') ?? undefined,
    });

    return Response.json({
      materials: await listMaterialRequestMaterialSources(user.id, query),
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/fpb/source/materials',
      method: 'GET',
      userId,
    });
  }
}
