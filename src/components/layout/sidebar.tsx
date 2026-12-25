'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Boxes,
  Calculator,
  ClipboardList,
  Database,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  ScrollText,
  ShoppingCart,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { apiRequest } from '@/lib/api';
import { cn } from '@/lib/cn';
import { isNavItemActive, visibleNavigationFor, type NavItem } from '@/lib/app-navigation';
import { OPERASIONAL_APPROVER_ROLES } from '@/lib/roles';
import type { AuthUser } from '@/server/auth';

const STORAGE_KEY = 'f2m.sidebar.collapsed';

const ICONS: Record<string, LucideIcon> = {
  '/': LayoutDashboard,
  '/admin/users': Users,
  '/admin/activity-logs': ScrollText,
  '/finance/po': ReceiptText,
  '/purchasing/po': ShoppingCart,
  '/estimasi/budget': Calculator,
  '/operasional/fpb': ClipboardList,
  '/lapangan': Boxes,
  '/master': Database,
};

function iconFor(item: NavItem): LucideIcon {
  return ICONS[item.href] ?? ReceiptText;
}

function NavList({
  groups,
  pathname,
  collapsed,
  onNavigate,
  badges = {},
}: {
  groups: ReturnType<typeof visibleNavigationFor>;
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
  badges?: Record<string, number>;
}) {
  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <div key={group.id} data-testid={`nav-group-${group.id}`}>
          {collapsed ? (
            <div aria-hidden className="mx-2 mb-2 border-t border-slate-200" />
          ) : (
            <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {group.label}
            </p>
          )}
          <ul className="space-y-1">
            {group.items.map((item) => {
              const Icon = iconFor(item);
              const active = isNavItemActive(item.href, pathname);
              const badge = badges[item.href] ?? 0;

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    aria-label={
                      collapsed
                        ? `${item.label}${badge > 0 ? `, ${badge} approval menunggu` : ''}`
                        : undefined
                    }
                    title={collapsed ? item.label : item.description}
                    onClick={onNavigate}
                    className={cn(
                      'relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
                      collapsed && 'justify-center px-0',
                      active
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-700 hover:bg-indigo-50 hover:text-indigo-800',
                    )}
                  >
                    <Icon aria-hidden className="size-4 shrink-0" />
                    {collapsed ? null : <span className="truncate">{item.label}</span>}
                    {badge > 0 ? (
                      <span
                        aria-hidden
                        className={cn(
                          'inline-flex items-center justify-center rounded-full bg-rose-600 font-bold text-white',
                          collapsed
                            ? 'absolute top-1 right-1 size-2 ring-2 ring-white'
                            : 'ml-auto min-w-5 px-1 text-[10px] leading-4',
                        )}
                      >
                        {collapsed ? null : badge > 99 ? '99+' : badge}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

/**
 * Sidebar navigasi utama dengan tiga grup (F2M, Finance, Master Data).
 *
 * - Desktop: panel kiri yang dapat diciutkan (collapsed) agar tabel lebar
 *   mendapat ruang maksimal; status disimpan di localStorage.
 * - Mobile: drawer off-canvas yang dibuka dari tombol menu, ditutup dengan
 *   backdrop, tombol X, Escape, atau saat rute berubah.
 */
export function Sidebar({ user }: { user: AuthUser }) {
  const pathname = usePathname() ?? '/';
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pending, setPending] = useState({ fpb: 0, purchaseOrder: 0, estimationBudget: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);

  const groups = visibleNavigationFor(user.role);
  const badges: Record<string, number> = {};
  if (pending.fpb > 0) badges['/operasional/fpb'] = pending.fpb;
  if (pending.purchaseOrder > 0) badges['/purchasing/po'] = pending.purchaseOrder;
  if (pending.estimationBudget > 0) badges['/estimasi/budget'] = pending.estimationBudget;

  useEffect(() => {
    if (!OPERASIONAL_APPROVER_ROLES.includes(user.role)) {
      setPending({ fpb: 0, purchaseOrder: 0, estimationBudget: 0 });
      return;
    }

    let cancelled = false;

    const loadPending = () => {
      void Promise.resolve(
        apiRequest<{
          fpb: number;
          addendum: number;
          overbudget: number;
          purchaseOrder: number;
          estimationBudget: number;
        }>('/api/approvals/pending-count'),
      )
        .then((result) => {
          if (!cancelled && result) {
            setPending({
              fpb: (result.fpb ?? 0) + (result.addendum ?? 0) + (result.overbudget ?? 0),
              purchaseOrder: result.purchaseOrder ?? 0,
              estimationBudget: result.estimationBudget ?? 0,
            });
          }
        })
        .catch(() => {
          // Badge bersifat informatif; kegagalan muat tidak mengganggu navigasi.
        });
    };

    loadPending();
    window.addEventListener('f2m:approvals-changed', loadPending);

    return () => {
      cancelled = true;
      window.removeEventListener('f2m:approvals-changed', loadPending);
    };
  }, [pathname, user.role]);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(STORAGE_KEY) === '1');
    } catch {
      // localStorage tidak tersedia (mode privat ketat) → tetap expanded.
    }
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);

    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const toggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Abaikan kegagalan penyimpanan preferensi.
      }
      return next;
    });
  };

  const closeMobile = () => {
    setMobileOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <div className="px-4 pt-4 md:hidden">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-expanded={mobileOpen}
          aria-controls="sidebar-nav-mobile"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
        >
          <Menu aria-hidden className="size-4" />
          Menu Navigasi
        </button>
      </div>

      {mobileOpen ? (
        <div className="fixed inset-0 z-[60] md:hidden">
          <button
            type="button"
            aria-label="Tutup menu navigasi"
            onClick={closeMobile}
            className="absolute inset-0 h-full w-full cursor-default bg-slate-900/40"
          />
          <div
            id="sidebar-nav-mobile"
            role="dialog"
            aria-modal="true"
            aria-label="Navigasi aplikasi"
            className="relative flex h-full w-72 max-w-[85%] flex-col bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-3 py-3">
              <p className="text-sm font-bold text-slate-900">Navigasi</p>
              <button
                type="button"
                onClick={closeMobile}
                aria-label="Tutup menu navigasi"
                className="rounded-md p-1.5 text-slate-600 transition hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>
            <nav aria-label="Navigasi samping" className="flex-1 overflow-y-auto px-2 py-3">
              <NavList
                groups={groups}
                pathname={pathname}
                collapsed={false}
                onNavigate={closeMobile}
                badges={badges}
              />
            </nav>
          </div>
        </div>
      ) : null}

      <aside
        aria-label="Navigasi samping"
        className={cn(
          'hidden shrink-0 flex-col border-r border-slate-200 bg-white transition-[width] duration-200 md:sticky md:top-16 md:flex md:h-[calc(100vh-4rem)]',
          collapsed ? 'md:w-16' : 'md:w-60',
        )}
      >
        <div className="flex items-center justify-between px-2.5 py-3">
          {collapsed ? null : (
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Navigasi
            </p>
          )}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls="sidebar-nav"
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            title={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            className="rounded-md p-1.5 text-slate-600 transition hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden className="size-4" />
            ) : (
              <PanelLeftClose aria-hidden className="size-4" />
            )}
          </button>
        </div>
        <nav
          id="sidebar-nav"
          aria-label="Navigasi samping"
          className="flex-1 overflow-y-auto px-2 pb-4"
        >
          <NavList
            groups={groups}
            pathname={pathname}
            collapsed={collapsed}
            badges={badges}
          />
        </nav>
      </aside>
    </>
  );
}
