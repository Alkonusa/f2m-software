import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { LoginForm } from '@/components/auth/login-form';
import { DEMO_ACCOUNTS } from '@/lib/demo-accounts';
import { resolveLandingPath, resolveSafeNextPath } from '@/lib/navigation';
import { getCurrentUser } from '@/server/auth';

export const metadata: Metadata = {
  title: 'Masuk',
  description: 'Masuk ke workspace F2M Schedule MOS & Cash Flow.',
};

export const instant = false;

interface LoginSearchParams {
  next?: string | string[];
  /** Penanda kegagalan login dari fallback form tanpa JavaScript. */
  error?: string | string[];
  /** Parameter lama/terlarang: kredensial tidak boleh pernah berada di URL. */
  username?: string | string[];
  password?: string | string[];
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<LoginSearchParams>;
}) {
  const user = await getCurrentUser();

  if (user) {
    redirect(resolveLandingPath(user.role));
  }

  const params = await searchParams;
  const nextPath = resolveSafeNextPath(params.next);

  // Bersihkan URL yang (sengaja/tidak sengaja) memuat kredensial agar
  // username/password tidak bertahan di address bar, riwayat, atau log proxy.
  if (params.username !== undefined || params.password !== undefined) {
    redirect(nextPath === '/' ? '/login' : `/login?next=${encodeURIComponent(nextPath)}`);
  }

  const quickFillEnabled = process.env.NODE_ENV !== 'production';
  const initialError =
    params.error === undefined
      ? null
      : 'Username atau password salah. Periksa kembali isian Anda.';

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-12">
      {/* Bentuk polimorfik yang bermorfosis perlahan di latar belakang. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="morph-blob absolute -left-24 -top-28 h-[26rem] w-[26rem] bg-indigo-300/35 blur-3xl"
          style={{ animationDuration: '22s' }}
        />
        <div
          className="morph-blob absolute -right-28 top-1/4 h-[22rem] w-[22rem] bg-emerald-300/30 blur-3xl"
          style={{ animationDuration: '28s', animationDelay: '-7s', animationDirection: 'reverse' }}
        />
        <div
          className="morph-blob absolute -bottom-32 left-1/3 h-[24rem] w-[24rem] bg-sky-300/30 blur-3xl"
          style={{ animationDuration: '26s', animationDelay: '-14s' }}
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,var(--color-slate-50)_78%)]" />
      </div>

      <div className="relative w-full max-w-sm">
        <header className="mb-8 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-indigo-600 text-xs font-bold text-white shadow-sm shadow-indigo-600/30">
            F2M
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold tracking-tight text-slate-900">
              Schedule MOS &amp; Cash Flow
            </p>
            <p className="text-[11px] text-slate-500">Project Cash Flow Management</p>
          </div>
        </header>

        <section className="rounded-2xl border border-slate-200/80 bg-white/80 p-6 shadow-[0_24px_60px_-28px_rgb(15_23_42_/_0.28)] ring-1 ring-white/60 backdrop-blur-xl sm:p-8">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Masuk</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
            Gunakan akun terdaftar untuk mengakses dashboard proyek Anda.
          </p>

          <div className="mt-6">
            <LoginForm
              demoAccounts={DEMO_ACCOUNTS}
              quickFillEnabled={quickFillEnabled}
              nextPath={nextPath}
              initialError={initialError}
            />
          </div>
        </section>

        <p className="mt-6 text-center text-[11px] leading-relaxed text-slate-500">
          Sesi berlaku 8 jam dan berakhir otomatis.
          <br />
          Hubungi admin bila akses bermasalah.
        </p>
      </div>
    </main>
  );
}
