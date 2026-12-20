import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { updateSubcontractor } from '@/server/services';
import type { SubcontractorUpdateInput } from '@/server/validation';

/** PATCH /api/master/subcontractors/[id] — ubah subkon / status aktif (ADMIN). */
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
    const subcontractor = await updateSubcontractor(user.id, id, body as SubcontractorUpdateInput);

    return Response.json({ subcontractor }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/master/subcontractors/[id]',
      method: 'PATCH',
      userId,
    });
  }
}
