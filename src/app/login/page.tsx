import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { LoginForm, type DemoAccount } from '@/components/auth/login-form';
import { getCurrentUser } from '@/server/auth';

export const metadata: Metadata = {
  title: 'Masuk',
  description: 'Masuk ke workspace F2M Schedule MOS & Cash Flow.',
};

export const instant = false;

const DEMO_ACCOUNTS: DemoAccount[] = [
  { username: 'admin', role: 'ADMIN', name: 'Administrator Sistem' },
  { username: 'direksi', role: 'DIREKSI', name: 'Direksi F2M' },
  { username: 'lapangan', role: 'LAPANGAN', name: 'Petugas Lapangan' },
  { username: 'purchasing', role: 'PURCHASING', name: 'Staf Purchasing' },
  { username: 'keuangan', role: 'KEUANGAN', name: 'Staf Keuangan' },
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const user = await getCurrentUser();

  if (user) {
    redirect('/');
  }

  const { next } = await searchParams;
  const nextPath = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const quickFillEnabled = process.env.NODE_ENV !== 'production';

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-slate-950 p-10 text-slate-100 lg:flex">
        <div
          aria-hidden
          className="absolute -right-24 -top-24 size-80 rounded-full bg-indigo-600/30 blur-3xl"
        />
        <div
          aria-hidden
          className="absolute -bottom-32 -left-16 size-80 rounded-full bg-emerald-500/20 blur-3xl"
        />

        <div className="relative">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-white/10 text-sm font-bold text-white ring-1 ring-white/20">
              F2M
            </span>
            <div>
              <p className="text-sm font-semibold">Schedule MOS &amp; Cash Flow</p>
              <p className="text-[11px] text-slate-400">Project Cash Flow Management</p>
            </div>
          </div>

          <h1 className="mt-14 max-w-md text-3xl font-semibold leading-tight tracking-tight">
            Kendali penuh jadwal MOS dan arus kas seluruh proyek dalam satu workspace.
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-400">
            Backward scheduling 5 milestone, Split PO tanpa double-counting, matriks cash flow
            bulanan, dan tutup periode yang dapat diaudit.
          </p>

          <ul className="mt-8 space-y-3 text-sm text-slate-300">
            {[
              'Perhitungan presisi desimal dengan rekonsiliasi CQ = 0.',
              'RBAC 5 role: admin, direksi, lapangan, purchasing, keuangan.',
              'Audit trail lengkap untuk setiap perubahan data.',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-1 grid size-4 shrink-0 place-items-center rounded-full bg-emerald-500/20 text-[10px] text-emerald-300">
                  ✓
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-[11px] text-slate-500">
          F2M — dokumen internal. Akses hanya untuk pengguna terdaftar.
        </p>
      </section>

      <section className="flex items-center justify-center bg-slate-50 px-4 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-6 lg:hidden">
            <div className="flex items-center gap-2.5">
              <span className="grid size-10 place-items-center rounded-lg bg-indigo-600 text-xs font-bold text-white">
                F2M
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900">Schedule MOS &amp; Cash Flow</p>
                <p className="text-[11px] text-slate-500">Project Cash Flow Management</p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">Masuk</h2>
            <p className="mt-1 text-xs text-slate-500">
              Gunakan akun yang terdaftar untuk mengakses dashboard proyek.
            </p>

            <div className="mt-5">
              <LoginForm
                demoAccounts={DEMO_ACCOUNTS}
                quickFillEnabled={quickFillEnabled}
                nextPath={nextPath}
              />
            </div>
          </div>

          <p className="mt-4 text-center text-[11px] text-slate-500">
            Sesi berlaku 8 jam dan berakhir otomatis. Hubungi admin bila akses bermasalah.
          </p>
        </div>
      </section>
    </div>
  );
}
