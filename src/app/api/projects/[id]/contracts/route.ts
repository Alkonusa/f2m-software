import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { upsertContract } from '@/server/services';
import type { ContractUpsertInput } from '@/server/validation';

/** POST /api/projects/[id]/contracts — tambah kontrak utama/addendum (ADMIN). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const body: unknown = await request.json().catch(() => null);
    const result = await upsertContract(user.id, id, body as ContractUpsertInput);

    return Response.json(result, { status: result.created ? 201 : 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
