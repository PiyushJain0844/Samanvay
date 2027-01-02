import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import App from '../App.jsx';
import { authService } from '../services/authService.js';
import { dashboardService } from '../services/dashboardService.js';

vi.mock('../services/authService.js', () => ({
  authService: {
    login: vi.fn(),
    fetchCurrentUser: vi.fn(),
    fetchPermissions: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock('../services/dashboardService.js', () => ({
  dashboardService: {
    getMyDashboard: vi.fn(),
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
    dashboardService.getMyDashboard.mockResolvedValue({
      role: 'admin',
      metrics: {
        totalActiveUsers: 4,
        totalSuppliers: 2,
        totalMaterials: 10,
        totalPurchaseOrders: 5,
        pendingApprovals: 1,
        openDiscrepancies: 0,
        openShortages: 1,
        inventory: { skuCount: 3, totalQuantity: 100, reservedQuantity: 20, availableQuantity: 80 },
      },
      charts: {
        inventoryBreakdown: [
          { label: 'Available', value: 80 },
          { label: 'Reserved', value: 20 },
        ],
        pendingItems: [{ label: 'PO Approvals', value: 1 }],
      },
      recentActivities: [],
      activitiesPagination: { page: 1, limit: 8, total: 0, totalPages: 1 },
      generatedAt: '2026-03-08T10:00:00.000Z',
    });
  });

  it('renders the Dashboard overview, 14 sidebar links, and live KPIs', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
    });
    expect(screen.getByText('Active Users')).toBeInTheDocument();
    expect(screen.getByText('Recent Operational Activities')).toBeInTheDocument();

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

    const link = screen.getAllByRole('link', { name: 'User Management' })[0];
    fireEvent.click(link);
    expect(screen.getByRole('heading', { name: 'User Management' })).toBeInTheDocument();
    expect(screen.getByText('User Management is not active yet')).toBeInTheDocument();
    expect(link).toHaveAttribute('aria-current', 'page');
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

  it('renders NotFoundPage for unknown routes', async () => {
    window.history.pushState({}, '', '/does-not-exist');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Return to Dashboard' })).toBeInTheDocument();
  });
});
