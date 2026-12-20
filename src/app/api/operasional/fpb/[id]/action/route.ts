import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { actOnMaterialRequest } from '@/server/services';
import type { MaterialRequestActionInput } from '@/server/validation';

/**
 * POST /api/operasional/fpb/[id]/action
 * Aksi workflow: submit (ADMIN), approve/reject (ADMIN & DIREKSI), cancel (ADMIN).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    const body: unknown = await request.json().catch(() => null);
    const materialRequest = await actOnMaterialRequest(
      user.id,
      id,
      body as MaterialRequestActionInput,
    );

    return Response.json({ materialRequest }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/fpb/[id]/action',
      method: 'POST',
      userId,
    });
  }
}
