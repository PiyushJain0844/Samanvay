import { NavLink } from 'react-router-dom';
import { StatusBadge } from '../components/ui/index.js';
import { cn } from '../utils/cn.js';

export function PageContainer({
  title,
  description,
  badgeStatus,
  badgeLabel,
  actions,
  tabs = [],
  className,
  children,
}) {
  return (
    <div className={cn('space-y-6', className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-ink-primary sm:text-2xl">
              {title}
            </h1>
            {(badgeLabel || badgeStatus) && (
              <StatusBadge status={badgeStatus} label={badgeLabel} />
            )}
          </div>
          {description && (
            <p className="mt-1 max-w-3xl text-sm text-ink-muted">{description}</p>
          )}
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2 max-w-full">{actions}</div>
        )}
      </div>

      {tabs.length > 0 && (
        <nav
          aria-label={`${title} sections`}
          className="flex gap-1 overflow-x-auto border-b border-surface-border"
        >
          {tabs.map((tab) => (
            <NavLink
              key={tab.path}
              to={tab.path}
              end={tab.end}
              className={({ isActive }) =>
                cn(
                  'whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'border-brand-600 text-brand-700'
                    : 'border-transparent text-ink-muted hover:border-surface-borderStrong hover:text-ink-primary'
                )
              }
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>
      )}

      <div>{children}</div>
    </div>
  );
}
