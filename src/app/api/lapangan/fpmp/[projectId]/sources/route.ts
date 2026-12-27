import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listFpmpSourceItems } from '@/server/services';
import { fpmpSourceQuerySchema } from '@/server/validation';

export async function GET(request: Request, { params }: { params: Promise<{ projectId: string }> }): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId } = await params;
    const sp = new URL(request.url).searchParams;
    const query = fpmpSourceQuerySchema.parse({ q: sp.get('q') ?? undefined, mode: sp.get('mode') ?? undefined, page: sp.get('page') ?? undefined, pageSize: sp.get('pageSize') ?? undefined });
    return Response.json(await listFpmpSourceItems(user.id, projectId, query));
  } catch (error) {
    return toErrorResponse(error, { route: '/api/lapangan/fpmp/[projectId]/sources', method: 'GET', userId });
  }
}
