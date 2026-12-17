import type { ReactNode } from 'react';

import type { AuthUser } from '@/server/auth';
import { AppHeader } from './app-header';
import { Sidebar } from './sidebar';

export function AppShell({
  user,
  children,
  breadcrumb,
}: {
  user: AuthUser;
  children: ReactNode;
  breadcrumb?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-slate-900 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Lewati ke konten utama
      </a>
      <AppHeader user={user} />
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col md:flex-row md:items-start">
        <Sidebar user={user} />
        <main id="konten-utama" className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8">
          {breadcrumb ? <div className="mb-4">{breadcrumb}</div> : null}
          {children}
        </main>
      </div>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center justify-between gap-1 px-4 py-3 text-xs text-slate-600 sm:flex-row sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} F2M — Project Cash Flow Management</p>
          <p>Seluruh nominal dihitung dengan presisi desimal (CQ = 0).</p>
        </div>
      </footer>
    </div>
  );
}
