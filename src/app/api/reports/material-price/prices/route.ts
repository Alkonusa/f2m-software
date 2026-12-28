import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listMaterialPrices } from '@/server/services';
import { materialPriceQuerySchema } from '@/server/validation';

/** GET /api/reports/material-price/prices?materialIds=a,b — maks. 10 material, 20 baris harga terbaru. */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);
    const query = materialPriceQuerySchema.parse({
      materialIds: (searchParams.get('materialIds') ?? '').split(',').filter(Boolean),
    });
    return Response.json(await listMaterialPrices(user.id, query));
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/reports/material-price/prices',
      method: 'GET',
      userId,
    });
  }
}
