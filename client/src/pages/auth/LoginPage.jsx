import { Link } from 'react-router-dom';
import { Info, Lock } from 'lucide-react';
import { Button, Input, PasswordInput } from '../../components/ui/index.js';
import { PUBLIC_ROUTES } from '../../utils/navigation.js';

export function LoginPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-ink-primary">Sign in to Samanvay</h1>
        <p className="mt-1 text-xs text-ink-muted">
          Internal accounts are provisioned by your plant administrator. Public registration is disabled.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-control border border-blue-200 bg-blue-50/70 px-3 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" aria-hidden="true" />
        <span>
          Authentication API integration is scheduled in the next module stage. This form is a routing placeholder.
        </span>
      </div>

      <form
        onSubmit={(e) => e.preventDefault()}
        className="space-y-4"
        aria-label="Sign in form placeholder"
      >
        <Input
          label="Work Email"
          type="email"
          placeholder="name@company.com"
          autoComplete="username"
          disabled
        />
        <PasswordInput label="Password" placeholder="Enter your password" disabled />

        <div className="flex items-center justify-end">
          <Link
            to={PUBLIC_ROUTES.FORGOT_PASSWORD}
            className="text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <Button type="submit" className="w-full" leftIcon={Lock} disabled>
          Sign In (Auth Module Pending)
        </Button>
      </form>

      <div className="border-t border-surface-border pt-4 text-center">
        <Link
          to="/dashboard"
          className="text-xs font-medium text-ink-secondary hover:text-ink-primary hover:underline"
        >
          Return to workspace shell
        </Link>
      </div>
    </div>
  );
}
