import { Search, X } from 'lucide-react';
import { Input } from './Input.jsx';
import { Button } from './Button.jsx';
import { cn } from '../../utils/cn.js';

export function SearchFilterBar({
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Search records...',
  onReset,
  hasActiveFilters = false,
  filters,
  className,
}) {
  const showReset = Boolean(onReset && (searchValue || hasActiveFilters));

  return (
    <div
      className={cn(
        'flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between',
        className
      )}
    >
      <div className="w-full sm:max-w-xs">
        <Input
          type="search"
          value={searchValue}
          onChange={(e) => onSearchChange?.(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          leftIcon={Search}
          rightSlot={
            searchValue ? (
              <button
                type="button"
                onClick={() => onSearchChange?.('')}
                aria-label="Clear search"
                className="inline-flex h-6 w-6 items-center justify-center rounded text-ink-muted hover:bg-surface-subtle hover:text-ink-primary"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null
          }
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {filters}
        {showReset && (
          <Button variant="ghost" size="sm" onClick={onReset}>
            Reset
          </Button>
        )}
      </div>
    </div>
  );
}
