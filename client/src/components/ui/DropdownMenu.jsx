import { useRef, useState, useEffect } from 'react';
import { useClickOutside } from '../../hooks/useClickOutside.js';
import { cn } from '../../utils/cn.js';

export function DropdownMenu({
  trigger,
  align = 'right',
  mobileFullWidth = false,
  className,
  menuClassName,
  children,
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useClickOutside(containerRef, () => setOpen(false), open);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <div
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((prev) => !prev);
          }
        }}
        role="button"
        tabIndex={0}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex cursor-pointer items-center rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-1"
      >
        {trigger}
      </div>

      {open && (
        <div
          role="menu"
          className={cn(
            'z-40 rounded-panel border border-surface-border bg-white py-1 shadow-popover',
            mobileFullWidth
              ? 'fixed left-3 right-3 top-14 max-w-none sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:min-w-[200px] sm:max-w-[calc(100vw-1.5rem)]'
              : cn(
                  'absolute mt-2 min-w-[200px] max-w-[calc(100vw-1.5rem)]',
                  align === 'right' ? 'right-0' : 'left-0'
                ),
            menuClassName,
            className
          )}
        >
          {typeof children === 'function' ? children({ close }) : children}
        </div>
      )}
    </div>
  );
}

export function DropdownMenuItem({
  icon: Icon,
  danger = false,
  disabled = false,
  onClick,
  className,
  children,
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        danger
          ? 'text-rose-700 hover:bg-rose-50'
          : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary',
        className
      )}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
      <span className="truncate">{children}</span>
    </button>
  );
}

export function DropdownMenuDivider() {
  return <div className="my-1 border-t border-surface-border" role="separator" />;
}
