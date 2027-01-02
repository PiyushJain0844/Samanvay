import { memo, useEffect, useMemo, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { X, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { SamanvayLogo } from '../components/brand/SamanvayLogo.jsx';
import { Tooltip } from '../components/ui/index.js';
import { NAVIGATION_GROUPS } from '../utils/navigation.js';
import { canAccessItem } from '../utils/roles.js';
import { useSidebar } from '../context/SidebarContext.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { cn } from '../utils/cn.js';

const NavContent = memo(function NavContent({ collapsed = false, onNavigate }) {
  const { user, permissions } = useAuth();

  const visibleGroups = useMemo(
    () =>
      NAVIGATION_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) =>
          canAccessItem({
            userRole: user?.role,
            permissions: permissions.length > 0 ? permissions : undefined,
            allowedRoles: item.allowedRoles,
            requiredPermissions: permissions.length > 0 ? item.requiredPermissions : undefined,
          })
        ),
      })).filter((group) => group.items.length > 0),
    [user?.role, permissions]
  );

  return (
    <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
      {visibleGroups.map((group) => (
        <div key={group.id}>
          {!collapsed && (
            <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              {group.label}
            </p>
          )}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const linkEl = (
                <NavLink
                  to={item.path}
                  end={item.path === '/dashboard'}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-control text-sm font-medium transition-colors duration-150',
                      collapsed ? 'h-9 w-9 justify-center mx-auto' : 'px-2.5 py-2',
                      isActive
                        ? 'bg-brand-50 text-brand-700'
                        : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          isActive ? 'text-brand-600' : 'text-ink-muted'
                        )}
                        aria-hidden="true"
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              );

              return (
                <li key={item.key}>
                  {collapsed ? (
                    <Tooltip content={item.label} position="right" className="w-full justify-center">
                      {linkEl}
                    </Tooltip>
                  ) : (
                    linkEl
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
});

export function Sidebar() {
  const { collapsed, toggleCollapsed, mobileOpen, closeMobile } = useSidebar();
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (!mobileOpen) return;
    closeBtnRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        closeMobile();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, closeMobile]);

  return (
    <>
      <aside
        className={cn(
          'hidden lg:flex lg:flex-col lg:shrink-0 border-r border-surface-border bg-white transition-[width] duration-200',
          collapsed ? 'lg:w-[68px]' : 'lg:w-64'
        )}
      >
        <div
          className={cn(
            'flex h-14 shrink-0 items-center border-b border-surface-border',
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          )}
        >
          <SamanvayLogo compact={collapsed} />
        </div>

        <NavContent collapsed={collapsed} />

        <div className="shrink-0 border-t border-surface-border p-2.5">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cn(
              'flex h-9 w-full items-center gap-2 rounded-control px-2.5 text-xs font-medium text-ink-muted hover:bg-surface-subtle hover:text-ink-primary transition-colors',
              collapsed && 'justify-center px-0'
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={closeMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-surface-border bg-white shadow-modal">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-surface-border px-4">
              <SamanvayLogo />
              <button
                ref={closeBtnRef}
                type="button"
                onClick={closeMobile}
                aria-label="Close navigation menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-control text-ink-muted hover:bg-surface-subtle hover:text-ink-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <NavContent collapsed={false} onNavigate={closeMobile} />
            <div className="border-t border-surface-border px-4 py-3 text-[11px] text-ink-muted">
              Connecting Materials. Coordinating Production.
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
