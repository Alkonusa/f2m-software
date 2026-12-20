import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import {
  deleteMaterialRequest,
  getMaterialRequest,
  updateMaterialRequest,
} from '@/server/services';
import type { MaterialRequestUpdateInput } from '@/server/validation';

/**
 * GET    /api/operasional/fpb/[id] — detail FPB.
 * PATCH  /api/operasional/fpb/[id] — ubah item FPB DRAFT (ADMIN).
 * DELETE /api/operasional/fpb/[id] — hapus FPB DRAFT (ADMIN).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;

    return Response.json({ materialRequest: await getMaterialRequest(user.id, id) });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/fpb/[id]',
      method: 'GET',
      userId,
    });
  }
}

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
    const materialRequest = await updateMaterialRequest(
      user.id,
      id,
      body as MaterialRequestUpdateInput,
    );

    return Response.json({ materialRequest }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/fpb/[id]',
      method: 'PATCH',
      userId,
    });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    await deleteMaterialRequest(user.id, id);

    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/fpb/[id]',
      method: 'DELETE',
      userId,
    });
  }
}
