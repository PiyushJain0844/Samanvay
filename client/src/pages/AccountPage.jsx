import { useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PasswordInput,
  StatusBadge,
} from '../components/ui/index.js';
import { PageContainer } from '../layouts/PageContainer.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { formatRoleLabel } from '../utils/roles.js';

export function AccountPage() {
  const { user, changePassword } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (!currentPassword) {
      setError('Current password is required.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await changePassword({ currentPassword, newPassword });
      setSuccess('Password updated successfully. Older sessions have been invalidated.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err?.message || 'Unable to update password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer
      title="Account & Security"
      description="Review your authenticated profile and update your password."
      badgeStatus={user?.isActive ? 'ACTIVE' : 'INACTIVE'}
      badgeLabel={user?.isActive ? 'Active Account' : 'Inactive'}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Profile Details</CardTitle>
              <CardDescription>Information associated with your Samanvay account.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-surface-border text-sm">
              {[
                ['Full Name', user?.fullName || '—'],
                ['Email', user?.email || '—'],
                ['Role', formatRoleLabel(user?.role)],
                ['Employee ID', user?.employeeId || '—'],
                ['Department', user?.department ? user.department.replace(/_/g, ' ') : '—'],
                [
                  'Account Status',
                  <StatusBadge
                    key="status"
                    status={user?.isActive ? 'ACTIVE' : 'INACTIVE'}
                    label={user?.isActive ? 'Active' : 'Inactive'}
                  />,
                ],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-xs font-medium text-ink-muted">{label}</dt>
                  <dd className="text-right font-medium text-ink-primary capitalize">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Change Password</CardTitle>
              <CardDescription>
                Requires your current password and invalidates previous active sessions.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {success && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-control border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{success}</span>
                </div>
              )}

              <PasswordInput
                label="Current Password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
              <PasswordInput
                label="New Password"
                autoComplete="new-password"
                hint="Minimum 8 chars with uppercase, lowercase, number, and special character."
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <PasswordInput
                label="Confirm New Password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />

              <Button type="submit" loading={submitting}>
                Update Password
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
