import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listFpbSourceItems } from '@/server/services';

/** GET /api/purchasing/fpb-source?projectId=&poType= — item FPB disetujui dengan sisa qty. */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get('projectId') ?? '';
    const poType = searchParams.get('poType') === 'NON_PROJECT' ? 'NON_PROJECT' : 'PROJECT';
    const items = await listFpbSourceItems(user.id, projectId, poType);

    return Response.json({ items });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/purchasing/fpb-source',
      method: 'GET',
      userId,
    });
  }
}
