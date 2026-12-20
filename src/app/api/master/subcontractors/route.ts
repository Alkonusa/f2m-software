import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { createSubcontractor, listSubcontractors } from '@/server/services';
import { masterListQuerySchema, type SubcontractorCreateInput } from '@/server/validation';

/**
 * GET  /api/master/subcontractors — daftar master subkon (khusus ADMIN).
 * POST /api/master/subcontractors — tambah subkon baru.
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
      page: searchParams.get('page') ?? undefined,
      pageSize: searchParams.get('pageSize') ?? undefined,
    });

    return Response.json({ page: await listSubcontractors(user.id, query) });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/master/subcontractors', method: 'GET', userId });
  }
}

export async function POST(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const body: unknown = await request.json().catch(() => null);
    const subcontractor = await createSubcontractor(user.id, body as SubcontractorCreateInput);

    return Response.json({ subcontractor }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/master/subcontractors', method: 'POST', userId });
  }
}
