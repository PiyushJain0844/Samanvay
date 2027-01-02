import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { supplierService } from '../services/supplierService.js';
import { settingService } from '../services/settingService.js';
import { apiClient } from '../services/apiClient.js';

vi.mock('../services/authService.js', () => ({
  authService: {
    login: vi.fn(),
    fetchCurrentUser: vi.fn(),
    fetchPermissions: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock('../services/supplierService.js', () => ({
  supplierService: {
    list: vi.fn(),
  },
}));

vi.mock('../services/settingService.js', () => ({
  settingService: {
    get: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock('../services/dashboardService.js', () => ({
  dashboardService: {
    getMyDashboard: vi.fn().mockResolvedValue({
      role: 'admin',
      metrics: {},
      charts: {},
      recentActivities: [],
    }),
  },
}));

vi.mock('../services/notificationService.js', () => ({
  NOTIFICATIONS_CHANGED_EVENT: 'samanvay:notifications-changed',
  emitNotificationsChanged: vi.fn(),
  resolveNotificationRoute: vi.fn(() => '/notifications'),
  notificationService: {
    list: vi.fn().mockResolvedValue({
      notifications: [],
      unreadCount: 0,
      pagination: { page: 1, limit: 6, total: 0, totalPages: 1 },
    }),
    getUnreadCount: vi.fn().mockResolvedValue({ unreadCount: 0 }),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
  },
}));

function renderAppAt(path, user = null, permissions = []) {
  if (user) {
    authService.fetchCurrentUser.mockResolvedValueOnce(user);
    authService.fetchPermissions.mockResolvedValueOnce({ role: user.role, permissions });
  } else {
    authService.fetchCurrentUser.mockResolvedValueOnce(null);
  }

  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Extended Authentication, Session Expiry & 6-Role UI Matrix', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supplierService.list.mockResolvedValue({
      suppliers: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
  });

  it('validates empty and malformed login form inputs before invoking auth API', async () => {
    renderAppAt('/login', null);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to Samanvay' })).toBeInTheDocument();
    });

    // Empty submit shows both field errors without calling API
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(screen.getByText('Work email is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(authService.login).not.toHaveBeenCalled();

    // Invalid email format shows email error cleanly
    fireEvent.change(screen.getByLabelText(/Work Email/), { target: { value: 'not-an-email' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'Password123!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument();
    expect(authService.login).not.toHaveBeenCalled();
  });

  it('handles 401 session expiry from apiClient interceptor by clearing user state and redirecting to /login', async () => {
    const admin = {
      id: 'u-admin',
      fullName: 'Vikram Deshmukh',
      email: 'vikram@samanvay.example',
      role: 'admin',
      isActive: true,
    };

    renderAppAt('/dashboard', admin, ['suppliers:read']);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
    });

    // Trigger Axios response error interceptor directly with an expired-session 401 on an operational endpoint
    const rejectedInterceptor = apiClient.interceptors.response.handlers[0].rejected;
    await act(async () => {
      await rejectedInterceptor({
        config: { url: '/suppliers' },
        response: {
          status: 401,
          data: { message: 'Your session has expired. Please sign in again.' },
        },
      }).catch(() => {});
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to Samanvay' })).toBeInTheDocument();
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your session has expired. Please sign in again.'
    );
  });

  it('renders exact role-appropriate Sidebar navigation items across all 6 Samanvay roles', async () => {
    const roleCases = [
      {
        role: 'admin',
        expectedLinks: ['Dashboard', 'Suppliers', 'Materials', 'Purchase Orders', 'Gate Arrivals', 'Goods Receipts', 'Inventory', 'Production', 'User Management', 'Audit Logs', 'Settings'],
        hiddenLinks: [],
      },
      {
        role: 'purchase_manager',
        expectedLinks: ['Dashboard', 'Suppliers', 'Materials', 'Purchase Orders', 'Dispatches', 'Gate Arrivals', 'Goods Receipts', 'Inventory', 'Reports'],
        hiddenLinks: ['Production', 'User Management', 'Audit Logs', 'Settings'],
      },
      {
        role: 'gate_staff',
        expectedLinks: ['Dashboard', 'Suppliers', 'Materials', 'Purchase Orders', 'Dispatches', 'Gate Arrivals', 'Reports'],
        hiddenLinks: ['Goods Receipts', 'Inventory', 'Production', 'User Management', 'Audit Logs', 'Settings'],
      },
      {
        role: 'warehouse_staff',
        expectedLinks: ['Dashboard', 'Suppliers', 'Materials', 'Purchase Orders', 'Gate Arrivals', 'Goods Receipts', 'Inventory', 'Production'],
        hiddenLinks: ['User Management', 'Audit Logs', 'Settings'],
      },
      {
        role: 'production_manager',
        expectedLinks: ['Dashboard', 'Materials', 'Purchase Orders', 'Dispatches', 'Inventory', 'Production', 'Reports'],
        hiddenLinks: ['Suppliers', 'Gate Arrivals', 'Goods Receipts', 'User Management', 'Audit Logs', 'Settings'],
      },
      {
        role: 'plant_manager',
        expectedLinks: ['Dashboard', 'Suppliers', 'Materials', 'Purchase Orders', 'Dispatches', 'Gate Arrivals', 'Goods Receipts', 'Inventory', 'Production', 'Reports', 'Audit Logs', 'Settings'],
        hiddenLinks: ['User Management'],
      },
    ];

    for (const testCase of roleCases) {
      const user = {
        id: `u-${testCase.role}`,
        fullName: `${testCase.role} User`,
        email: `${testCase.role}@samanvay.example`,
        role: testCase.role,
        isActive: true,
      };
      const { unmount } = renderAppAt('/dashboard', user, []);
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
      });

      for (const linkLabel of testCase.expectedLinks) {
        expect(screen.getAllByRole('link', { name: linkLabel }).length).toBeGreaterThan(0);
      }
      for (const deniedLabel of testCase.hiddenLinks) {
        expect(screen.queryByRole('link', { name: deniedLabel })).not.toBeInTheDocument();
      }
      unmount();
    }
  });

  it('hides write controls for read-only roles (UX only; backend RBAC remains authoritative)', async () => {
    // 1. SuppliersPage: gate_staff does not see Add Supplier button
    const gateUser = {
      id: 'u-gate',
      fullName: 'Gate User',
      email: 'gate@samanvay.example',
      role: 'gate_staff',
      isActive: true,
    };
    const { unmount } = renderAppAt('/suppliers', gateUser, ['suppliers:read']);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Suppliers' })).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Add Supplier/i })).not.toBeInTheDocument();
    unmount();

    // 2. SettingsPage: plant_manager sees read-only lock banner and no editable Save Settings button
    settingService.get.mockResolvedValueOnce({
      organisation: {
        organisationName: 'Samanvay Industries',
        plantName: 'Plant 1',
        address: 'Pune',
        contactEmail: 'ops@samanvay.local',
        contactPhone: '+91 2000000000',
      },
      operational: {
        defaultWarehouse: 'MAIN',
        supportedMaterialUnits: ['PCS', 'KG'],
        purchaseOrderNumbering: { prefix: 'PO', separator: '-', includeYear: true, sequenceDigits: 4 },
        goodsReceiptNumbering: { prefix: 'GRN', separator: '-', includeYear: true, sequenceDigits: 4 },
        requireDualControlForPoApproval: true,
        autoRecalculateReadinessOnStockChange: true,
      },
      notifications: {
        inAppEnabled: true,
        enabledCategories: ['purchase_order_created'],
        pollingIntervalSeconds: 30,
        lowStockAlertThresholdPercent: 100,
      },
      application: {
        dateFormat: 'DD/MM/YYYY',
        timeZone: 'Asia/Kolkata',
        defaultPaginationSize: 20,
      },
    });
    const plantUser = {
      id: 'u-plant',
      fullName: 'Plant Manager',
      email: 'plant@samanvay.example',
      role: 'plant_manager',
      isActive: true,
    };
    renderAppAt('/settings', plantUser, ['settings:read']);
    expect(
      await screen.findByText(/Read-Only View: Only Admin users can edit global application configuration./i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Settings/i })).not.toBeInTheDocument();
  });
});
