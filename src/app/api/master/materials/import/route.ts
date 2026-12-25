import { requireAuth } from '@/server/auth';
import { toErrorResponse, ValidationError } from '@/server/errors';
import { importMaterials } from '@/server/services';
import {
  isAllowedImportFileName,
  MASTER_IMPORT_MAX_BYTES,
  MATERIAL_IMPORT_COLUMNS,
  readImportRows,
  validateImportHeaders,
} from '@/server/validation/masterDataImport';

export async function POST(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;

    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      throw new ValidationError('File impor wajib dipilih.');
    }
    if (!file.name || !isAllowedImportFileName(file.name)) {
      throw new ValidationError('Format file tidak didukung. Gunakan file .xlsx atau .csv.');
    }
    if (file.size > MASTER_IMPORT_MAX_BYTES) {
      throw new ValidationError('Ukuran file maksimal 5 MB.');
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const rows = await readImportRows(buffer, file.name);
    const headerErrors = validateImportHeaders(rows, MATERIAL_IMPORT_COLUMNS);
    if (headerErrors.length > 0) {
      return Response.json({ result: { entity: 'material', imported: 0, total: rows.length, errors: headerErrors } }, { status: 422 });
    }

    const result = await importMaterials(user.id, rows, file.name);
    if (result.errors.length > 0) {
      return Response.json({ result }, { status: 422 });
    }

    return Response.json({ result }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/master/materials/import', method: 'POST', userId });
  }
}
