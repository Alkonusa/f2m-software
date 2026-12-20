import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listMaterialOptions } from '@/server/services';
import { materialOptionQuerySchema } from '@/server/validation';

/** GET /api/master/materials/options?q= — pemilih material modul Estimasi (maks. 15 hasil). */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);
    const query = materialOptionQuerySchema.parse({
      q: searchParams.get('q') ?? undefined,
    });

    return Response.json({ materials: await listMaterialOptions(user.id, query) });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/master/materials/options',
      method: 'GET',
      userId,
    });
  }
}
