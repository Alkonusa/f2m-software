import Link from 'next/link';

import { ChangePasswordButton } from '@/components/auth/change-password-dialog';
import { RoleBadge } from '@/components/ui/badge';
import type { AuthUser } from '@/server/auth';
import { roleLabel } from '@/lib/roles';
import { LogoutButton } from './logout-button';
import { NotificationBell } from './notification-bell';

function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function AppHeader({ user }: { user: AuthUser }) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600"
        >
          <span className="grid size-9 place-items-center rounded-lg bg-gradient-to-br from-indigo-600 to-indigo-800 text-xs font-bold tracking-tight text-white shadow-sm">
            F2M
          </span>
          <span className="leading-tight">
            <span className="block text-sm font-bold text-slate-900">
              Schedule MOS &amp; Cash Flow
            </span>
            <span className="block text-xs font-medium text-slate-500">
              Project Cash Flow Management
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-2.5">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-semibold text-slate-900">{user.name}</p>
            <p className="text-xs text-slate-600">@{user.username}</p>
          </div>
          {user.role === 'KEUANGAN' ||
          user.role === 'ADMIN' ||
          user.role === 'PIC_PROYEK' ||
          user.role === 'QS' ||
          user.role === 'DIREKSI' ? (
            <NotificationBell role={user.role} userId={user.id} />
          ) : null}
          <RoleBadge role={user.role} title={roleLabel(user.role)} />
          <span
            aria-hidden
            className="grid size-8 place-items-center rounded-full bg-slate-900 text-xs font-semibold text-white"
          >
            {initials(user.name)}
          </span>
          <ChangePasswordButton />
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
