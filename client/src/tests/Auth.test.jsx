import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';

vi.mock('../services/authService.js', () => ({
  authService: {
    login: vi.fn(),
    fetchCurrentUser: vi.fn(),
    fetchPermissions: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  },
}));

const ADMIN_USER = {
  id: 'u-admin',
  fullName: 'Vikram Deshmukh',
  email: 'vikram@samanvay.example',
  role: 'admin',
  department: 'administration',
  isActive: true,
};

const GATE_USER = {
  id: 'u-gate',
  fullName: 'Karan Patel',
  email: 'karan@samanvay.example',
  role: 'gate_staff',
  department: 'security',
  isActive: true,
};

function renderWithAuth(initialPath = '/dashboard') {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Frontend authentication and protected routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading state while checking session and prevents flash of protected content', async () => {
    let resolveMe;
    authService.fetchCurrentUser.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveMe = resolve;
      })
    );

    renderWithAuth('/dashboard');
    expect(screen.getByText('Verifying your session...')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Platform Overview' })).not.toBeInTheDocument();

    resolveMe(null);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to Samanvay' })).toBeInTheDocument();
    });
  });

  it('redirects unauthenticated users from /dashboard to /login', async () => {
    authService.fetchCurrentUser.mockRejectedValueOnce({
      response: { status: 401, data: { message: 'Authentication is required.' } },
    });

    renderWithAuth('/dashboard');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to Samanvay' })).toBeInTheDocument();
    });
  });

  it('logs in with valid credentials and preserves originally requested nested route', async () => {
    authService.fetchCurrentUser.mockResolvedValueOnce(null);
    authService.login.mockResolvedValueOnce(ADMIN_USER);
    authService.fetchPermissions.mockResolvedValueOnce({
      role: 'admin',
      permissions: ['inventory:read'],
    });

    renderWithAuth('/inventory/ledger');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to Samanvay' })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Work Email/), {
      target: { value: 'vikram@samanvay.example' },
    });
    fireEvent.change(screen.getByLabelText(/Password/), {
      target: { value: 'Str0ng!Pass' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Inventory – Stock Ledger' })).toBeInTheDocument();
    });
    expect(authService.login).toHaveBeenCalledWith({
      email: 'vikram@samanvay.example',
      password: 'Str0ng!Pass',
    });
    expect(screen.getByText('Vikram Deshmukh')).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
  });

  it('restores authenticated session on browser refresh via /auth/me', async () => {
    authService.fetchCurrentUser.mockResolvedValueOnce(ADMIN_USER);
    authService.fetchPermissions.mockResolvedValueOnce({
      role: 'admin',
      permissions: ['users:manage', 'audit_logs:read', 'settings:read'],
    });

    renderWithAuth('/dashboard');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
    });
    expect(screen.getByText('Vikram Deshmukh')).toBeInTheDocument();
  });

  it('logs out, clears state even if API fails, and blocks protected routes afterward', async () => {
    authService.fetchCurrentUser.mockResolvedValueOnce(ADMIN_USER);
    authService.fetchPermissions.mockResolvedValueOnce({ role: 'admin', permissions: [] });
    authService.logout.mockRejectedValueOnce(new Error('Network down'));

    renderWithAuth('/dashboard');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText('Account menu'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign Out' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to Samanvay' })).toBeInTheDocument();
    });
    expect(authService.logout).toHaveBeenCalledTimes(1);
  });

  it('enforces role-based sidebar visibility and 403 Access Denied for gate_staff', async () => {
    authService.fetchCurrentUser.mockResolvedValueOnce(GATE_USER);
    authService.fetchPermissions.mockResolvedValueOnce({
      role: 'gate_staff',
      permissions: ['gate_arrivals:read', 'dispatches:read', 'suppliers:read', 'materials:read', 'purchase_orders:read'],
    });

    renderWithAuth('/users');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
    });

    expect(screen.getAllByRole('link', { name: 'Gate Arrivals' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'User Management' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Audit Logs' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Goods Receipts' })).not.toBeInTheDocument();
  });

  it('displays meaningful messages for invalid credentials and network errors without stack traces', async () => {
    authService.fetchCurrentUser.mockResolvedValueOnce(null);
    authService.login.mockRejectedValueOnce({
      response: {
        status: 401,
        data: { message: 'Invalid email or password.', code: 'INVALID_CREDENTIALS' },
      },
    });

    renderWithAuth('/login');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to Samanvay' })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Work Email/), {
      target: { value: 'wrong@samanvay.example' },
    });
    fireEvent.change(screen.getByLabelText(/Password/), {
      target: { value: 'badpass' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password.');
    });

    // Network failure
    authService.login.mockRejectedValueOnce({ request: {} });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Unable to reach the Samanvay server/);
    });
  });

  it('allows authenticated user to change password on /account', async () => {
    authService.fetchCurrentUser.mockResolvedValueOnce(ADMIN_USER);
    authService.fetchPermissions.mockResolvedValueOnce({ role: 'admin', permissions: [] });
    authService.changePassword.mockResolvedValueOnce(ADMIN_USER);

    renderWithAuth('/account');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Account & Security' })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Current Password/), {
      target: { value: 'OldPass!123' },
    });
    fireEvent.change(screen.getByLabelText(/^New Password/), {
      target: { value: 'NewPass!456' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm New Password/), {
      target: { value: 'NewPass!456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));

    await waitFor(() => {
      expect(screen.getByText(/Password updated successfully/)).toBeInTheDocument();
    });
    expect(authService.changePassword).toHaveBeenCalledWith({
      currentPassword: 'OldPass!123',
      newPassword: 'NewPass!456',
    });
  });
});
