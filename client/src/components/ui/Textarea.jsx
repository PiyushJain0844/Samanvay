import { forwardRef, useId } from 'react';
import { cn } from '../../utils/cn.js';
import { FormLabel } from './FormLabel.jsx';

export const Textarea = forwardRef(function Textarea(
  { id, label, hint, error, required = false, rows = 3, className, containerClassName, ...props },
  ref
) {
  const generatedId = useId();
  const textareaId = id || generatedId;
  const messageId = `${textareaId}-message`;

  return (
    <div className={cn('w-full', containerClassName)}>
      {label && (
        <FormLabel htmlFor={textareaId} required={required}>
          {label}
        </FormLabel>
      )}
      <textarea
        ref={ref}
        id={textareaId}
        rows={rows}
        required={required}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error || hint ? messageId : undefined}
        className={cn(
          'block w-full rounded-control border bg-white px-3 py-2 text-sm text-ink-primary placeholder:text-ink-subtle',
          'resize-y transition-colors duration-150',
          'disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed',
          error
            ? 'border-rose-400 focus:border-rose-500'
            : 'border-surface-borderStrong hover:border-slate-400 focus:border-brand-600',
          className
        )}
        {...props}
      />
      {error ? (
        <p id={messageId} className="mt-1 text-xs text-rose-600" role="alert">
          {error}
        </p>
      ) : (
        hint && (
          <p id={messageId} className="mt-1 text-xs text-ink-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
});
