'use server';

import { redirect } from 'next/navigation';

import { findDemoAccountByRole, resolveDemoPassword } from '@/lib/demo-accounts';
import { resolveLandingPath } from '@/lib/navigation';
import { login } from '@/server/auth';

export interface DemoLoginResult {
  error: string | null;
}

function readFormValue(formData: FormData, key: string): string {
  const value = formData.get(key);

  return typeof value === 'string' ? value : '';
}

/**
 * Login satu-klik untuk akun demo (khusus non-produksi).
 *
 * Kredensial dibaca di sisi server dan dikirim ke `login()` langsung,
 * sehingga username/password tidak pernah muncul di query URL, riwayat
 * browser, maupun bundle JavaScript client.
 *
 * Dipakai sebagai `<form action={...}>` (bukan `onClick`) agar tombol tetap
 * berfungsi sebelum hidrasi selesai atau saat JavaScript gagal dimuat.
 */
export async function demoLoginAction(
  _previousState: DemoLoginResult,
  formData: FormData,
): Promise<DemoLoginResult> {
  const password = resolveDemoPassword();

  if (password === null) {
    return { error: 'Masuk cepat hanya tersedia pada mode development.' };
  }

  const account = findDemoAccountByRole(readFormValue(formData, 'role'));

  if (!account) {
    return { error: 'Akun demo tidak dikenal.' };
  }

  try {
    await login({ username: account.username, password });
  } catch {
    return {
      error: 'Gagal masuk dengan akun demo. Pastikan `npx prisma db seed` sudah dijalankan.',
    };
  }

  // `redirect` selalu melempar sehingga tidak boleh berada di dalam try/catch.
  redirect(resolveLandingPath(account.role, readFormValue(formData, 'next')));
}
