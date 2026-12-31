import { forwardRef, useId } from 'react';
import { cn } from '../../utils/cn.js';
import { FormLabel } from './FormLabel.jsx';

export const Input = forwardRef(function Input(
  {
    id,
    label,
    hint,
    error,
    required = false,
    leftIcon: LeftIcon,
    rightSlot,
    className,
    containerClassName,
    ...props
  },
  ref
) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const messageId = `${inputId}-message`;

  return (
    <div className={cn('w-full', containerClassName)}>
      {label && (
        <FormLabel htmlFor={inputId} required={required}>
          {label}
        </FormLabel>
      )}
      <div className="relative">
        {LeftIcon && (
          <LeftIcon
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
            aria-hidden="true"
          />
        )}
        <input
          ref={ref}
          id={inputId}
          required={required}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error || hint ? messageId : undefined}
          className={cn(
            'block h-9 w-full rounded-control border bg-white px-3 text-sm text-ink-primary placeholder:text-ink-subtle',
            'transition-colors duration-150',
            'disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed',
            error
              ? 'border-rose-400 focus:border-rose-500'
              : 'border-surface-borderStrong hover:border-slate-400 focus:border-brand-600',
            LeftIcon && 'pl-9',
            rightSlot && 'pr-10',
            className
          )}
          {...props}
        />
        {rightSlot && (
          <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center">
            {rightSlot}
          </div>
        )}
      </div>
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
