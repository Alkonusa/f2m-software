import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { upsertProjectMember } from '@/server/services';
import type { ProjectMemberInput } from '@/server/validation';

/** POST /api/projects/[id]/members — tambah/perbarui anggota proyek (ADMIN). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const body: unknown = await request.json().catch(() => null);
    const member = await upsertProjectMember(user.id, id, body as ProjectMemberInput);

    return Response.json({ member }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
