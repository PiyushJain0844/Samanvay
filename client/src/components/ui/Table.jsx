import { cn } from '../../utils/cn.js';

export function TableContainer({ className, children, ...props }) {
  return (
    <div
      className={cn(
        'w-full overflow-x-auto rounded-panel border border-surface-border bg-surface-panel shadow-panel',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function Table({ className, children, ...props }) {
  return (
    <table className={cn('w-full border-collapse text-left text-sm', className)} {...props}>
      {children}
    </table>
  );
}

export function TableHead({ className, children, ...props }) {
  return (
    <thead
      className={cn(
        'border-b border-surface-border bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-ink-muted',
        className
      )}
      {...props}
    >
      {children}
    </thead>
  );
}

export function TableBody({ className, children, ...props }) {
  return (
    <tbody className={cn('divide-y divide-surface-border', className)} {...props}>
      {children}
    </tbody>
  );
}

export function TableRow({ className, interactive = false, children, ...props }) {
  return (
    <tr
      className={cn(
        'transition-colors duration-100',
        interactive && 'hover:bg-slate-50/80',
        className
      )}
      {...props}
    >
      {children}
    </tr>
  );
}

export function TableHeaderCell({ className, align = 'left', children, ...props }) {
  return (
    <th
      scope="col"
      className={cn(
        'whitespace-nowrap px-4 py-2.5 font-semibold',
        align === 'right' && 'text-right',
        align === 'center' && 'text-center',
        className
      )}
      {...props}
    >
      {children}
    </th>
  );
}

export function TableCell({ className, align = 'left', numeric = false, children, ...props }) {
  return (
    <td
      className={cn(
        'px-4 py-3 text-sm text-ink-secondary align-middle',
        align === 'right' && 'text-right',
        align === 'center' && 'text-center',
        numeric && 'tabular-nums',
        className
      )}
      {...props}
    >
      {children}
    </td>
  );
}
