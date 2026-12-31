import { cn } from '../../utils/cn.js';

export function FormLabel({ htmlFor, required = false, className, children }) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn('block text-xs font-medium text-ink-secondary mb-1.5', className)}
    >
      {children}
      {required && (
        <span className="ml-0.5 text-rose-600" aria-hidden="true">
          *
        </span>
      )}
    </label>
  );
}
