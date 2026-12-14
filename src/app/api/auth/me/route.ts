import { getCurrentUser } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';

export async function GET(): Promise<Response> {
  try {
    const user = await getCurrentUser();

    if (!user) {
      return Response.json(
        {
          error: {
            code: 'UNAUTHORIZED',
            message: 'Sesi tidak valid atau sudah berakhir. Silakan login kembali.',
          },
        },
        { status: 401 },
      );
    }

    return Response.json({ user }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
