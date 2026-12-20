import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listSupplierOptions } from '@/server/services';
import { supplierOptionQuerySchema } from '@/server/validation';

/**
 * GET /api/master/suppliers/options?q=... — cari maksimal 5 supplier aktif
 * (ADMIN & PURCHASING) untuk pemilih supplier pada dialog PO.
 */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);
    const query = supplierOptionQuerySchema.parse({
      q: searchParams.get('q') ?? undefined,
    });

    return Response.json({ items: await listSupplierOptions(user.id, query) });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/master/suppliers/options',
      method: 'GET',
      userId,
    });
  }
}
