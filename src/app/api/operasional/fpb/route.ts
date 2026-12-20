import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { createMaterialRequest, listMaterialRequests } from '@/server/services';
import {
  materialRequestListQuerySchema,
  type MaterialRequestCreateInput,
} from '@/server/validation';

/**
 * GET  /api/operasional/fpb — daftar FPB (ADMIN & DIREKSI).
 * POST /api/operasional/fpb — buat FPB baru (ADMIN).
 */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);
    const query = materialRequestListQuerySchema.parse({
      q: searchParams.get('q') ?? undefined,
      type: searchParams.get('type') ?? undefined,
      status: searchParams.get('status') ?? undefined,
      projectId: searchParams.get('projectId') ?? undefined,
      page: searchParams.get('page') ?? undefined,
      pageSize: searchParams.get('pageSize') ?? undefined,
    });

    return Response.json(await listMaterialRequests(user.id, query));
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/fpb',
      method: 'GET',
      userId,
    });
  }
}

export async function POST(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const body: unknown = await request.json().catch(() => null);
    const materialRequest = await createMaterialRequest(
      user.id,
      body as MaterialRequestCreateInput,
    );

    return Response.json({ materialRequest }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/fpb',
      method: 'POST',
      userId,
    });
  }
}
