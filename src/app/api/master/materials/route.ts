import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { createMaterial, listMaterials } from '@/server/services';
import { masterListQuerySchema, type MaterialCreateInput } from '@/server/validation';

/**
 * GET  /api/master/materials — daftar master material umum (khusus ADMIN).
 * POST /api/master/materials — tambah material (kategori UTAMA/BANTU).
 */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);
    const query = masterListQuerySchema.parse({
      q: searchParams.get('q') ?? undefined,
      category: searchParams.get('category') ?? undefined,
      page: searchParams.get('page') ?? undefined,
      pageSize: searchParams.get('pageSize') ?? undefined,
    });

    return Response.json({ page: await listMaterials(user.id, query) });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/master/materials', method: 'GET', userId });
  }
}

export async function POST(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const body: unknown = await request.json().catch(() => null);
    const material = await createMaterial(user.id, body as MaterialCreateInput);

    return Response.json({ material }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/master/materials', method: 'POST', userId });
  }
}
