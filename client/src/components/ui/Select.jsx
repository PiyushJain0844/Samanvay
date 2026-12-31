import { forwardRef, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn.js';
import { FormLabel } from './FormLabel.jsx';

export const Select = forwardRef(function Select(
  {
    id,
    label,
    hint,
    error,
    required = false,
    options = [],
    placeholder,
    className,
    containerClassName,
    children,
    ...props
  },
  ref
) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const messageId = `${selectId}-message`;

  return (
    <div className={cn('w-full', containerClassName)}>
      {label && (
        <FormLabel htmlFor={selectId} required={required}>
          {label}
        </FormLabel>
      )}
      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          required={required}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error || hint ? messageId : undefined}
          className={cn(
            'block h-9 w-full appearance-none rounded-control border bg-white pl-3 pr-9 text-sm text-ink-primary',
            'transition-colors duration-150',
            'disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed',
            error
              ? 'border-rose-400 focus:border-rose-500'
              : 'border-surface-borderStrong hover:border-slate-400 focus:border-brand-600',
            className
          )}
          {...props}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
          aria-hidden="true"
        />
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
