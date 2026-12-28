import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { searchMaterialPriceMaterials } from '@/server/services';
import { materialPriceSearchSchema } from '@/server/validation';

/** GET /api/reports/material-price/materials?category=UTAMA&q=besi — maks. 10 material. */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);
    const query = materialPriceSearchSchema.parse({
      category: searchParams.get('category') ?? undefined,
      q: searchParams.get('q') ?? undefined,
    });
    return Response.json(await searchMaterialPriceMaterials(user.id, query));
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/reports/material-price/materials',
      method: 'GET',
      userId,
    });
  }
}
