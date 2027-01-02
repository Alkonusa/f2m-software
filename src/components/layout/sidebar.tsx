'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Boxes,
  Calculator,
  ChevronDown,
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
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { apiRequest } from '@/lib/api';
import { cn } from '@/lib/cn';
import { isNavItemActive, visibleNavigationFor, type NavItem } from '@/lib/app-navigation';
import { OPERASIONAL_APPROVER_ROLES } from '@/lib/roles';
import type { AuthUser } from '@/server/auth';

const STORAGE_KEY = 'f2m.sidebar.collapsed';
const STORAGE_GROUPS_KEY = 'f2m.sidebar.groups';

const ICONS: Record<string, LucideIcon> = {
  '/': LayoutDashboard,
  '/admin/users': Users,
  '/admin/activity-logs': ScrollText,
  '/finance/po': ReceiptText,
  '/purchasing/po': ShoppingCart,
  '/estimasi/budget': Calculator,
  '/operasional/fpb': ClipboardList,
  '/lapangan': Boxes,
  '/laporan': BarChart3,
  '/master': Database,
  '/admin-proyek': Wallet,
};

function iconFor(item: NavItem): LucideIcon {
  return ICONS[item.href] ?? ReceiptText;
}

function isGroupActive(group: ReturnType<typeof visibleNavigationFor>[number], pathname: string): boolean {
  return group.items.some((item) => isNavItemActive(item.href, pathname));
}

function defaultOpenGroups(
  groups: ReturnType<typeof visibleNavigationFor>,
  pathname: string,
): Record<string, boolean> {
  const out: Record<string, boolean> = {};

  for (const group of groups) {
    out[group.id] = isGroupActive(group, pathname);
  }

  if (!Object.values(out).some(Boolean) && groups[0]) {
    out[groups[0].id] = true;
  }

  return out;
}

function NavList({
  groups,
  pathname,
  collapsed,
  onNavigate,
  badges = {},
  openGroups,
  onToggleGroup,
}: {
  groups: ReturnType<typeof visibleNavigationFor>;
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
  badges?: Record<string, number>;
  openGroups: Record<string, boolean>;
  onToggleGroup: (groupId: string) => void;
}) {
  return (
    <div className="space-y-2">
      {groups.map((group) => {
        const activeGroup = isGroupActive(group, pathname);
        const open = collapsed ? true : (openGroups[group.id] ?? activeGroup);
        const listId = `nav-group-${group.id}-items`;
        const totalBadge = group.items.reduce((sum, item) => sum + (badges[item.href] ?? 0), 0);

        return (
          <div key={group.id} data-testid={`nav-group-${group.id}`}>
            {collapsed ? (
              <div aria-hidden className="mx-2 mb-2 border-t border-slate-200" />
            ) : (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => onToggleGroup(group.id)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] font-bold uppercase tracking-wider transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
                  activeGroup
                    ? 'bg-indigo-50/80 text-indigo-700'
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700',
                )}
              >
                <ChevronDown
                  aria-hidden
                  style={{ transform: open ? undefined : 'rotate(-90deg)' }}
                  className="size-3.5 shrink-0 transition-transform duration-200"
                />
                <span className="truncate">{group.label}</span>
                {totalBadge > 0 && !open ? (
                  <span
                    aria-hidden
                    className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-4 text-white normal-case tracking-normal"
                  >
                    {totalBadge > 99 ? '99+' : totalBadge}
                  </span>
                ) : null}
              </button>
            )}

            <div
              id={listId}
              aria-hidden={!collapsed && !open ? true : undefined}
              // shortcut: inline style, bukan arbitrary Tailwind (grid-rows-[0fr] tidak ter-generate dari cache Turbopack basi); upgrade jika cache CSS sudah dibersihkan permanen.
              style={{
                gridTemplateRows: open ? '1fr' : '0fr',
                transition: 'grid-template-rows 200ms ease-out',
              }}
              className="grid"
            >
              <div className="min-h-0 overflow-hidden">
                <ul className={cn('space-y-1 pb-1', collapsed ? 'pt-1' : 'pt-1.5')}>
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
                          tabIndex={!collapsed && !open ? -1 : undefined}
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
            </div>
          </div>
        );
      })}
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

  const groups = useMemo(() => visibleNavigationFor(user.role), [user.role]);
  const badges: Record<string, number> = {};
  if (pending.fpb > 0) badges['/operasional/fpb'] = pending.fpb;
  if (pending.purchaseOrder > 0) badges['/purchasing/po'] = pending.purchaseOrder;
  if (pending.estimationBudget > 0) badges['/estimasi/budget'] = pending.estimationBudget;

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    defaultOpenGroups(groups, pathname),
  );

  const toggleGroup = (groupId: string) => {
    setOpenGroups((current) => {
      const activeGroupId = groups.find((group) => isGroupActive(group, pathname))?.id;
      const next = {
        ...defaultOpenGroups(groups, pathname),
        ...current,
        [groupId]: !(current[groupId] ?? (groupId === activeGroupId)),
      };

      try {
        window.localStorage.setItem(STORAGE_GROUPS_KEY, JSON.stringify(next));
      } catch {
        // Abaikan kegagalan penyimpanan preferensi.
      }

      return next;
    });
  };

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

    try {
      const raw = window.localStorage.getItem(STORAGE_GROUPS_KEY);
      const stored = raw ? (JSON.parse(raw) as unknown) : null;
      setOpenGroups(() => {
        const next = defaultOpenGroups(groups, pathname);
        if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
          for (const [key, value] of Object.entries(stored as Record<string, unknown>)) {
            if (typeof value === 'boolean') {
              next[key] = value;
            }
          }
        }

        // Deep-link: grup aktif selalu terbuka saat load awal.
        const activeGroup = groups.find((group) => isGroupActive(group, pathname));
        if (activeGroup) {
          next[activeGroup.id] = true;
        }

        return next;
      });
    } catch {
      // localStorage tidak tersedia / data rusak → pakai default.
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: baca preferensi localStorage sekali.
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setOpenGroups((current) => {
      const activeGroup = groups.find((group) => isGroupActive(group, pathname));
      if (!activeGroup || current[activeGroup.id]) return current;
      return { ...current, [activeGroup.id]: true };
    });
  }, [pathname, groups]);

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
                openGroups={openGroups}
                onToggleGroup={toggleGroup}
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
            openGroups={openGroups}
            onToggleGroup={toggleGroup}
          />
        </nav>
      </aside>
    </>
  );
}
