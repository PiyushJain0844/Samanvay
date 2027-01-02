import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, Loader2, ArrowRight } from 'lucide-react';
import { StatusBadge } from '../ui/index.js';
import { searchService } from '../../services/searchService.js';
import { extractApiError } from '../../services/apiClient.js';

export function GlobalSearchBar({ debounceMs = 250 }) {
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const [query, setQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const flatItems = useMemo(() => {
    if (!results?.groups) return [];
    return results.groups.flatMap((group) =>
      group.items.map((item) => ({ ...item, groupLabel: group.label }))
    );
  }, [results]);

  // Ctrl+K / Cmd+K global shortcut & outside-click dismissal
  useEffect(() => {
    const handleShortcut = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobileOpen(true);
        setTimeout(() => inputRef.current?.focus(), 0);
      }
    };
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleShortcut);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Debounced cross-module search request
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      setError('');
      setLoading(false);
      setActiveIndex(-1);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');
    setDropdownOpen(true);

    const timer = setTimeout(async () => {
      try {
        const data = await searchService.search({ q: trimmed, limit: 4 });
        if (!cancelled) {
          setResults(data);
          setActiveIndex(-1);
        }
      } catch (err) {
        if (!cancelled) {
          setError(extractApiError(err).message || 'Search failed. Please try again.');
          setResults(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, debounceMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, debounceMs]);

  const handleClear = () => {
    setQuery('');
    setResults(null);
    setError('');
    setDropdownOpen(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  };

  const handleSelectItem = (item) => {
    if (!item?.route) return;
    setDropdownOpen(false);
    setMobileOpen(false);
    setQuery('');
    setResults(null);
    setActiveIndex(-1);
    navigate(item.route);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      setDropdownOpen(false);
      setMobileOpen(false);
      return;
    }

    if (!dropdownOpen || flatItems.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && flatItems[activeIndex]) {
      e.preventDefault();
      handleSelectItem(flatItems[activeIndex]);
    }
  };

  let flatCursor = -1;

  return (
    <div ref={containerRef} className="relative flex items-center">
      {/* Mobile search trigger button */}
      {!mobileOpen ? (
        <button
          type="button"
          aria-label="Open global search"
          onClick={() => {
            setMobileOpen(true);
            setTimeout(() => inputRef.current?.focus(), 0);
          }}
          className="inline-flex h-9 w-9 items-center justify-center rounded-control text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary sm:hidden"
        >
          <Search className="h-4 w-4" />
        </button>
      ) : null}

      {/* Search input (inline on sm+, expandable overlay on mobile) */}
      <div
        className={
          mobileOpen
            ? 'fixed inset-x-3 top-2.5 z-50 sm:static sm:inset-auto sm:block sm:w-56 md:w-64 lg:w-80'
            : 'hidden sm:block sm:w-56 md:w-64 lg:w-80'
        }
      >
        <div className="relative flex items-center">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 h-4 w-4 text-ink-subtle"
          />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-label="Global search"
            aria-expanded={Boolean(dropdownOpen && query.trim())}
            aria-autocomplete="list"
            value={query}
            onFocus={() => {
              if (query.trim()) setDropdownOpen(true);
            }}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search PO, material, dispatch, gate..."
            className="h-9 w-full rounded-control border border-surface-borderStrong bg-surface-subtle pl-9 pr-14 text-xs text-ink-primary placeholder:text-ink-subtle focus:border-brand-600 focus:bg-white focus:outline-none"
          />
          <div className="absolute right-2 flex items-center gap-1">
            {loading ? (
              <Loader2
                aria-label="Searching"
                className="h-3.5 w-3.5 animate-spin text-brand-600"
              />
            ) : null}
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={handleClear}
                className="rounded p-0.5 text-ink-muted hover:bg-surface-muted hover:text-ink-primary"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : mobileOpen ? (
              <button
                type="button"
                aria-label="Close search"
                onClick={() => setMobileOpen(false)}
                className="rounded p-0.5 text-ink-muted hover:bg-surface-muted sm:hidden"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Results Popover */}
        {dropdownOpen && query.trim() ? (
          <div
            role="listbox"
            aria-label="Global search results"
            className="absolute right-0 top-11 z-50 w-full max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-panel border border-surface-border bg-white shadow-dropdown sm:w-96"
          >
            {loading && !results ? (
              <div className="flex items-center justify-center gap-2 px-4 py-6 text-xs text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
                Searching modules...
              </div>
            ) : error ? (
              <div className="px-4 py-4 text-center text-xs text-rose-700">{error}</div>
            ) : results && results.groups?.length === 0 ? (
              <div className="px-4 py-6 text-center">
                <p className="text-xs font-medium text-ink-primary">
                  No matching records found
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  Try another PO number, material code, supplier, or gate entry.
                </p>
              </div>
            ) : results?.groups ? (
              <div className="max-h-96 divide-y divide-surface-border overflow-y-auto">
                {results.groups.map((group) => (
                  <div key={group.category} className="py-1.5">
                    <div className="flex items-center justify-between px-3.5 py-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        {group.label}
                      </span>
                      <span className="text-[11px] text-ink-subtle">{group.total} match(es)</span>
                    </div>
                    <div>
                      {group.items.map((item) => {
                        flatCursor += 1;
                        const isActive = flatCursor === activeIndex;
                        return (
                          <button
                            key={`${item.recordType}-${item.id}`}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onClick={() => handleSelectItem(item)}
                            className={`flex w-full items-center justify-between gap-2.5 px-3.5 py-2 text-left transition-colors ${
                              isActive ? 'bg-brand-50' : 'hover:bg-surface-subtle'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-ink-primary">
                                  {item.referenceNumber}
                                </span>
                                {item.status ? <StatusBadge status={item.status} /> : null}
                              </div>
                              <p className="truncate text-xs text-ink-secondary">
                                {item.displayName}
                                {item.subtitle ? ` · ${item.subtitle}` : ''}
                              </p>
                            </div>
                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
