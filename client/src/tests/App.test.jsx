import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import App from '../App.jsx';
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
  id: 'u-1',
  fullName: 'Vikram Deshmukh',
  email: 'vikram@samanvay.example',
  role: 'admin',
  department: 'administration',
  isActive: true,
};

describe('Samanvay application shell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, '', '/dashboard');
    authService.fetchCurrentUser.mockResolvedValue(ADMIN_USER);
    authService.fetchPermissions.mockResolvedValue({ role: 'admin', permissions: [] });
  });

  it('renders the Dashboard overview, 14 sidebar links, and core workflow stages', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
    });
    expect(screen.getByText('Core Material Tracking Workflow')).toBeInTheDocument();

    const expectedLinks = [
      'Dashboard',
      'Suppliers',
      'Materials',
      'Purchase Orders',
      'Dispatches',
      'Gate Arrivals',
      'Goods Receipts',
      'Inventory',
      'Production',
      'Reports',
      'Notifications',
      'User Management',
      'Audit Logs',
      'Settings',
    ];
    for (const label of expectedLinks) {
      expect(screen.getAllByRole('link', { name: label }).length).toBeGreaterThan(0);
    }
  });

  it('navigates to module placeholder page and highlights active sidebar link', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
    });

    const link = screen.getAllByRole('link', { name: 'Goods Receipts' })[0];
    fireEvent.click(link);
    expect(screen.getByRole('heading', { name: 'Goods Receipts' })).toBeInTheDocument();
    expect(screen.getByText('Goods Receipts is not active yet')).toBeInTheDocument();
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('filters module readiness table via search bar', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Filter modules...')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('Filter modules...');
    fireEvent.change(searchInput, { target: { value: 'Audit' } });
    expect(screen.getByRole('cell', { name: 'Audit Logs' })).toBeInTheDocument();
  });

  it('opens and closes mobile navigation drawer', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Open navigation menu' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(screen.getByRole('dialog', { name: 'Navigation menu' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close navigation menu' }));
    expect(screen.queryByRole('dialog', { name: 'Navigation menu' })).not.toBeInTheDocument();
  });

  it('switches feedback state tabs cleanly', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('No operational records yet')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Loading' }));
    expect(screen.getByText('Fetching records from server...')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Error' }));
    expect(screen.getByText('Sample recoverable error')).toBeInTheDocument();
  });

  it('renders NotFoundPage for unknown routes', async () => {
    window.history.pushState({}, '', '/does-not-exist');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Return to Dashboard' })).toBeInTheDocument();
  });
});
