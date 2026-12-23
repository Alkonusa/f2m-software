import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { createMaterialIssue, listMaterialIssues } from '@/server/services';
import {
  materialIssueListQuerySchema,
  type MaterialIssueCreateInput,
} from '@/server/validation';

/**
 * GET  /api/lapangan/fpmp/[projectId] — daftar FPMP proyek.
 * POST /api/lapangan/fpmp/[projectId] — buat FPMP (mengurangi stok gudang).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId } = await params;
    const { searchParams } = new URL(request.url);
    const query = materialIssueListQuerySchema.parse({
      q: searchParams.get('q') ?? undefined,
      page: searchParams.get('page') ?? undefined,
      pageSize: searchParams.get('pageSize') ?? undefined,
    });

    return Response.json(await listMaterialIssues(user.id, projectId, query));
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/fpmp/[projectId]',
      method: 'GET',
      userId,
    });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId } = await params;
    const body: unknown = await request.json().catch(() => null);
    const materialIssue = await createMaterialIssue(
      user.id,
      projectId,
      body as MaterialIssueCreateInput,
    );

    return Response.json({ materialIssue }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/fpmp/[projectId]',
      method: 'POST',
      userId,
    });
  }
}
