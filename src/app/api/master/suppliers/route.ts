import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { createSupplier, listSuppliers } from '@/server/services';
import { masterListQuerySchema, type SupplierCreateInput } from '@/server/validation';

/**
 * GET  /api/master/suppliers — daftar master supplier (khusus ADMIN).
 * POST /api/master/suppliers — tambah supplier baru.
 */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);
    const query = masterListQuerySchema.parse({
      q: searchParams.get('q') ?? undefined,
      status: searchParams.get('status') ?? undefined,
      category: searchParams.get('category') ?? undefined,
      page: searchParams.get('page') ?? undefined,
      pageSize: searchParams.get('pageSize') ?? undefined,
    });

    return Response.json({ page: await listSuppliers(user.id, query) });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/master/suppliers', method: 'GET', userId });
  }
}

export async function POST(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const body: unknown = await request.json().catch(() => null);
    const supplier = await createSupplier(user.id, body as SupplierCreateInput);

    return Response.json({ supplier }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/master/suppliers', method: 'POST', userId });
  }
}
