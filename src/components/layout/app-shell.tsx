import type { ReactNode } from 'react';

import type { AuthUser } from '@/server/auth';
import { AppHeader } from './app-header';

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
    <div className="flex min-h-screen flex-col">
      <AppHeader user={user} />
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 lg:px-8">
        {breadcrumb ? <div className="mb-4">{breadcrumb}</div> : null}
        {children}
      </main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center justify-between gap-1 px-4 py-3 text-[11px] text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} F2M — Project Cash Flow Management</p>
          <p>Seluruh nominal dihitung dengan presisi desimal (CQ = 0).</p>
        </div>
      </footer>
    </div>
  );
}
