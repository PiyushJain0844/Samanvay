import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn.js';

const SIZE_CLASSES = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-7 w-7',
};

export function Spinner({ size = 'md', className }) {
  return (
    <Loader2
      className={cn('animate-spin text-brand-600', SIZE_CLASSES[size] || SIZE_CLASSES.md, className)}
      aria-hidden="true"
    />
  );
}

export function LoadingState({ label = 'Loading...', className }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-center gap-2.5 rounded-panel border border-surface-border bg-white px-6 py-12 text-center',
        className
      )}
    >
      <Spinner size="md" />
      <p className="text-sm font-medium text-ink-secondary">{label}</p>
    </div>
  );
}

export function Skeleton({ className }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded bg-slate-200/80', className)}
    />
  );
}
