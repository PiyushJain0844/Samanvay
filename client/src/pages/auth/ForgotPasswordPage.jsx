import { Link } from 'react-router-dom';
import { ArrowLeft, Info } from 'lucide-react';
import { PUBLIC_ROUTES } from '../../utils/navigation.js';

export function ForgotPasswordPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-ink-primary">Password recovery</h1>
        <p className="mt-1 text-xs text-ink-muted">
          Contact your plant administrator if you need immediate access or account unlocking.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-control border border-blue-200 bg-blue-50/70 px-3 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" aria-hidden="true" />
        <span>
          For security and audit compliance, password resets and locked account recovery are
          administered centrally by your Plant Administrator via User Management.
        </span>
      </div>

      <div className="rounded-control border border-surface-border bg-surface-subtle p-3.5 text-xs leading-5 text-ink-secondary">
        Signed-in users can update their credentials anytime from{' '}
        <span className="font-medium text-ink-primary">Account &amp; Password</span> in the top bar
        menu.
      </div>

      <div className="border-t border-surface-border pt-4 text-center">
        <Link
          to={PUBLIC_ROUTES.LOGIN}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Sign In
        </Link>
      </div>
    </div>
  );
}
