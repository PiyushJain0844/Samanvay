import { cn } from '../../utils/cn.js';

export function SamanvayLogo({ compact = false, showTagline = false, className }) {
  return (
    <div className={cn('inline-flex items-center gap-2.5 min-w-0', className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="h-8 w-8 shrink-0"
      >
        <rect width="32" height="32" rx="6" fill="#0F172A" />
        <path
          d="M8 10.5H20L24 14.5"
          stroke="#60A5FA"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M24 21.5H12L8 17.5"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="8" cy="10.5" r="2" fill="#60A5FA" />
        <circle cx="16" cy="16" r="2.2" fill="#3B82F6" />
        <circle cx="24" cy="21.5" r="2" fill="#FFFFFF" />
      </svg>

      {!compact && (
        <div className="min-w-0 leading-tight">
          <span className="block truncate text-[15px] font-semibold tracking-tight text-ink-primary">
            Samanvay
          </span>
          {showTagline && (
            <span className="block text-[11px] font-medium leading-snug text-ink-muted">
              Connecting Materials. Coordinating Production.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
