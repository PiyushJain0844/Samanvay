import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, LogIn } from 'lucide-react';
import { Button, Input, PasswordInput } from '../../components/ui/index.js';
import { useAuth } from '../../hooks/useAuth.js';
import { PUBLIC_ROUTES } from '../../utils/navigation.js';
import { getDefaultRouteForRole } from '../../utils/roles.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function LoginPage() {
  const { login, authError, clearAuthError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const requestedPath = location.state?.from
    ? `${location.state.from.pathname || ''}${location.state.from.search || ''}`
    : null;

  function validate() {
    const nextErrors = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      nextErrors.email = 'Work email is required.';
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (!password) {
      nextErrors.password = 'Password is required.';
    }
    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    clearAuthError();

    if (!validate()) return;

    setSubmitting(true);
    try {
      const user = await login({ email: email.trim().toLowerCase(), password });
      const target =
        requestedPath && requestedPath !== PUBLIC_ROUTES.LOGIN
          ? requestedPath
          : getDefaultRouteForRole(user?.role);
      navigate(target, { replace: true });
    } catch (err) {
      setFormError(err?.message || 'Unable to sign in. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  const displayError = formError || authError?.message || '';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-ink-primary">Sign in to Samanvay</h1>
        <p className="mt-1 text-xs text-ink-muted">
          Use your provisioned work account to access plant operations.
        </p>
      </div>

      {displayError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-control border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs leading-5 text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{displayError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Work Email"
          type="email"
          name="email"
          placeholder="name@company.com"
          autoComplete="username"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: '' }));
          }}
          error={fieldErrors.email}
          required
          disabled={submitting}
        />

        <PasswordInput
          label="Password"
          name="password"
          placeholder="Enter your password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: '' }));
          }}
          error={fieldErrors.password}
          required
          disabled={submitting}
        />

        <div className="flex items-center justify-end">
          <Link
            to={PUBLIC_ROUTES.FORGOT_PASSWORD}
            className="text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <Button type="submit" className="w-full" leftIcon={LogIn} loading={submitting}>
          {submitting ? 'Signing in...' : 'Sign In'}
        </Button>
      </form>

      <div className="border-t border-surface-border pt-4 text-center">
        <p className="text-[11px] text-ink-muted">
          Accounts are created by your plant administrator. Public registration is disabled.
        </p>
      </div>
    </div>
  );
}
