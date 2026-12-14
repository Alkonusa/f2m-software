import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { createProject, listProjects } from '@/server/services';
import type { ProjectCreateInput } from '@/server/validation';

/** GET /api/projects — daftar proyek sesuai hak akses pengguna. */
export async function GET(): Promise<Response> {
  try {
    const user = await requireAuth();
    const projects = await listProjects(user.id);

    return Response.json({ projects });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/** POST /api/projects — membuat proyek baru (ADMIN). */
export async function POST(request: Request): Promise<Response> {
  try {
    const user = await requireAuth();
    const body: unknown = await request.json().catch(() => null);
    // Payload divalidasi ulang oleh skema zod di dalam service.
    const project = await createProject(user.id, body as ProjectCreateInput);

    return Response.json({ project }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
