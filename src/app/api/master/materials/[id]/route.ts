import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { deleteMaterial, updateMaterial } from '@/server/services';
import type { MaterialUpdateInput } from '@/server/validation';

/** PATCH /api/master/materials/[id] — ubah material umum (ADMIN). */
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
    const material = await updateMaterial(user.id, id, body as MaterialUpdateInput);

    return Response.json({ material }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/master/materials/[id]',
      method: 'PATCH',
      userId,
    });
  }
}

/** DELETE /api/master/materials/[id] — hapus material umum (ADMIN). */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    await deleteMaterial(user.id, id);

    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/master/materials/[id]',
      method: 'DELETE',
      userId,
    });
  }
}
