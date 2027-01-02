import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button.jsx';
import { cn } from '../../utils/cn.js';

export function Pagination({
  page = 1,
  totalPages = 1,
  totalItems,
  total,
  pageSize,
  limit,
  onPageChange,
  className,
}) {
  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), safeTotalPages);
  const canPrev = safePage > 1;
  const canNext = safePage < safeTotalPages;
  const resolvedTotal = totalItems ?? total;
  const resolvedPageSize = pageSize ?? limit;

  let summary = `Page ${safePage} of ${safeTotalPages}`;
  if (typeof resolvedTotal === 'number' && typeof resolvedPageSize === 'number') {
    const start = resolvedTotal === 0 ? 0 : (safePage - 1) * resolvedPageSize + 1;
    const end = Math.min(resolvedTotal, safePage * resolvedPageSize);
    summary = `Showing ${start}–${end} of ${resolvedTotal}`;
  }

  return (
    <nav
      aria-label="Pagination"
      className={cn(
        'flex flex-col gap-3 border-t border-surface-border bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between',
        className
      )}
    >
      <p className="text-xs text-ink-muted tabular-nums">{summary}</p>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          leftIcon={ChevronLeft}
          disabled={!canPrev}
          onClick={() => onPageChange?.(safePage - 1)}
        >
          Previous
        </Button>
        <span className="px-2 text-xs font-medium text-ink-secondary tabular-nums">
          {safePage} / {safeTotalPages}
        </span>
        <Button
          variant="secondary"
          size="sm"
          rightIcon={ChevronRight}
          disabled={!canNext}
          onClick={() => onPageChange?.(safePage + 1)}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
