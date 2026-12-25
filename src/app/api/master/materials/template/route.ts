import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { authorizeGlobalAccess } from '@/server/rbac';
import { buildImportTemplateWorkbook } from '@/server/validation/masterDataImport';

export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    await authorizeGlobalAccess(user.id, ['ADMIN', 'ESTIMATOR']);

    const { searchParams } = new URL(request.url);
    const format = (searchParams.get('format') ?? 'xlsx').toLowerCase();
    if (format !== 'xlsx') {
      return Response.json(
        { error: { message: 'Format template tidak didukung. Gunakan format xlsx.' } },
        { status: 400 },
      );
    }

    const buffer = await buildImportTemplateWorkbook('material');
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="template-import-material.xlsx"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/master/materials/template', method: 'GET', userId });
  }
}
