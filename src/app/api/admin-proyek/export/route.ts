import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { buildProjectAdminExcelReport } from '@/server/export';

const QUERY_KEYS = ['projectId', 'from', 'to'] as const;

/** GET /api/admin-proyek/export — unduh Excel BKK (satu sheet per perusahaan). */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;

    const params = new URL(request.url).searchParams;
    const input: Record<string, string> = {};
    for (const key of QUERY_KEYS) {
      const value = params.get(key);
      if (value !== null && value.trim() !== '') {
        input[key] = value.trim();
      }
    }

    const report = await buildProjectAdminExcelReport(user.id, input);

    return new Response(new Uint8Array(report.buffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${report.fileName}"`,
        'Content-Length': String(report.buffer.byteLength),
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/admin-proyek/export',
      method: 'GET',
      userId,
    });
  }
}
