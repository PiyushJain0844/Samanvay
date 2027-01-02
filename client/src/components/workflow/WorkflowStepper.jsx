import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, XCircle } from 'lucide-react';
import { cn } from '../../utils/cn.js';

/**
 * Reusable end-to-end lifecycle progress strip displaying completed, active,
 * blocked, and upcoming workflow stages with optional navigation links.
 */
export function WorkflowStepper({ steps = [], className }) {
  return (
    <ol
      aria-label="Workflow progress"
      className={cn(
        'grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5',
        className
      )}
    >
      {steps.map((step, index) => {
        const state = step.state || 'upcoming'; // 'completed' | 'active' | 'rejected' | 'upcoming'
        const badge = (
          <div
            className={cn(
              'flex items-center gap-2 rounded-control border px-3 py-2 text-xs transition-colors',
              state === 'completed' && 'border-emerald-200 bg-emerald-50/70 text-emerald-900',
              state === 'active' && 'border-brand-500 bg-brand-50 text-brand-900 font-semibold',
              state === 'rejected' && 'border-rose-300 bg-rose-50 text-rose-900 font-semibold',
              state === 'upcoming' && 'border-surface-border bg-surface-subtle text-ink-muted'
            )}
          >
            {state === 'completed' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : state === 'rejected' ? (
              <XCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            ) : (
              <Circle
                className={cn(
                  'h-4 w-4 shrink-0',
                  state === 'active' ? 'text-brand-600 fill-brand-100' : 'text-ink-subtle'
                )}
                aria-hidden="true"
              />
            )}
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider opacity-75">
                Step {index + 1}
              </p>
              <p className="truncate font-medium">{step.label}</p>
            </div>
          </div>
        );

        return (
          <li key={step.key || step.label}>
            {step.to ? (
              <Link to={step.to} className="block hover:opacity-90">
                {badge}
              </Link>
            ) : (
              badge
            )}
          </li>
        );
      })}
    </ol>
  );
}
