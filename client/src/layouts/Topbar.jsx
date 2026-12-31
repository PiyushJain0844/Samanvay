import { useLocation, Link, useNavigate } from 'react-router-dom';
import { Menu, Bell, User, Settings, KeyRound, LogOut } from 'lucide-react';
import {
  Breadcrumbs,
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuDivider,
} from '../components/ui/index.js';
import { SamanvayLogo } from '../components/brand/SamanvayLogo.jsx';
import { useSidebar } from '../context/SidebarContext.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { findRouteMetaByPath, PUBLIC_ROUTES } from '../utils/navigation.js';
import { formatRoleLabel } from '../utils/roles.js';

export function Topbar() {
  const { openMobile, toggleCollapsed } = useSidebar();
  const { user, logout, hasRole } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const routeMeta = findRouteMetaByPath(pathname);

  const breadcrumbItems =
    pathname === '/account'
      ? [{ label: 'Samanvay', to: '/dashboard' }, { label: 'Account & Security' }]
      : routeMeta
        ? routeMeta.item.path === '/dashboard'
          ? [{ label: 'Samanvay', to: '/dashboard' }, { label: 'Dashboard' }]
          : routeMeta.child && routeMeta.child.path !== routeMeta.item.path
            ? [
                { label: 'Samanvay', to: '/dashboard' },
                { label: routeMeta.groupLabel },
                { label: routeMeta.item.label, to: routeMeta.item.path },
                { label: routeMeta.child.label },
              ]
            : [
                { label: 'Samanvay', to: '/dashboard' },
                { label: routeMeta.groupLabel },
                { label: routeMeta.item.label },
              ]
        : [{ label: 'Samanvay', to: '/dashboard' }, { label: 'Page Not Found' }];

  async function handleLogout(close) {
    close();
    await logout();
    navigate(PUBLIC_ROUTES.LOGIN, { replace: true });
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-surface-border bg-white px-4 lg:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={openMobile}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-surface-border text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label="Toggle sidebar"
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-surface-subtle hover:text-ink-primary lg:inline-flex"
        >
          <Menu className="h-4 w-4" />
        </button>

        <Link to="/dashboard" className="shrink-0 lg:hidden" aria-label="Samanvay dashboard">
          <SamanvayLogo compact />
        </Link>

        <div className="hidden sm:block min-w-0">
          <Breadcrumbs items={breadcrumbItems} />
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <DropdownMenu
          align="right"
          trigger={
            <span
              aria-label="Notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-control text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary transition-colors"
            >
              <Bell className="h-4 w-4" />
            </span>
          }
        >
          {({ close }) => (
            <>
              <div className="px-3.5 py-2.5 border-b border-surface-border">
                <p className="text-xs font-semibold text-ink-primary">Notifications</p>
              </div>
              <div className="px-3.5 py-4 text-center">
                <p className="text-xs text-ink-muted">
                  No alerts yet. Live notifications activate with operational modules.
                </p>
              </div>
              <div className="border-t border-surface-border px-3 py-2 text-center">
                <Link
                  to="/notifications"
                  onClick={close}
                  className="text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline"
                >
                  Open Notifications
                </Link>
              </div>
            </>
          )}
        </DropdownMenu>

        <div className="h-5 w-px bg-surface-border" aria-hidden="true" />

        <DropdownMenu
          align="right"
          trigger={
            <span
              aria-label="Account menu"
              className="inline-flex items-center gap-2.5 rounded-control px-2 py-1.5 hover:bg-surface-subtle transition-colors"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-surface-borderStrong bg-brand-50 text-brand-700">
                <User className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="hidden md:flex flex-col text-left leading-tight">
                <span className="text-xs font-medium text-ink-primary truncate max-w-[140px]">
                  {user?.fullName || 'User'}
                </span>
                <span className="text-[11px] text-ink-muted">
                  {formatRoleLabel(user?.role)}
                </span>
              </span>
            </span>
          }
        >
          {({ close }) => (
            <>
              <div className="px-3 py-2 border-b border-surface-border">
                <p className="text-xs font-semibold text-ink-primary truncate">
                  {user?.fullName || 'Account'}
                </p>
                <p className="text-[11px] text-ink-muted truncate">{user?.email}</p>
              </div>
              <Link to="/account" onClick={close} className="block">
                <DropdownMenuItem icon={KeyRound}>Account &amp; Password</DropdownMenuItem>
              </Link>
              {hasRole('admin', 'plant_manager') && (
                <Link to="/settings" onClick={close} className="block">
                  <DropdownMenuItem icon={Settings}>Settings</DropdownMenuItem>
                </Link>
              )}
              <DropdownMenuDivider />
              <DropdownMenuItem
                icon={LogOut}
                danger
                onClick={() => handleLogout(close)}
              >
                Sign Out
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenu>
      </div>
    </header>
  );
}
