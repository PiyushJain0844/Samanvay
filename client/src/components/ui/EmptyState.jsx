import { Inbox } from 'lucide-react';
import { cn } from '../../utils/cn.js';

export function EmptyState({
  icon = Inbox,
  title = 'No records available',
  description = 'There are no items to display yet.',
  action,
  className,
}) {
  const Icon = icon;
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-panel border border-dashed border-surface-borderStrong bg-white px-6 py-12 text-center',
        className
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-surface-border bg-slate-50 text-ink-muted">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-ink-primary">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-5 text-ink-muted">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
