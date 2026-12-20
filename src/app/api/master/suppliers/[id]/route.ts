import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { updateSupplier } from '@/server/services';
import type { SupplierUpdateInput } from '@/server/validation';

/** PATCH /api/master/suppliers/[id] — ubah supplier / status aktif (ADMIN). */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    const body: unknown = await request.json().catch(() => null);
    const supplier = await updateSupplier(user.id, id, body as SupplierUpdateInput);

    return Response.json({ supplier }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/master/suppliers/[id]',
      method: 'PATCH',
      userId,
    });
  }
}
