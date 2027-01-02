import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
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

vi.mock('../services/supplierService.js', () => ({
  supplierService: {
    list: vi.fn().mockResolvedValue({
      suppliers: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }),
  },
}));

vi.mock('../services/materialService.js', () => ({
  materialService: {
    list: vi.fn().mockResolvedValue({
      materials: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }),
  },
}));

vi.mock('../services/purchaseOrderService.js', () => ({
  purchaseOrderService: {
    list: vi.fn().mockResolvedValue({
      purchaseOrders: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }),
  },
}));

vi.mock('../services/dispatchService.js', () => ({
  dispatchService: {
    list: vi.fn().mockResolvedValue({
      dispatches: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }),
  },
}));

vi.mock('../services/gateArrivalService.js', () => ({
  gateArrivalService: {
    list: vi.fn().mockResolvedValue({
      gateArrivals: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }),
  },
}));

vi.mock('../services/goodsReceiptService.js', () => ({
  goodsReceiptService: {
    list: vi.fn().mockResolvedValue({
      goodsReceipts: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }),
  },
}));

vi.mock('../services/inventoryService.js', () => ({
  inventoryService: {
    list: vi.fn().mockResolvedValue({
      inventory: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }),
    listTransactions: vi.fn().mockResolvedValue({
      transactions: [],
      pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
    }),
  },
}));

vi.mock('../services/productionService.js', () => ({
  productionService: {
    list: vi.fn().mockResolvedValue({
      requirements: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }),
    getReadinessDashboard: vi.fn().mockResolvedValue({
      summary: {
        totalRequirements: 0,
        readyCount: 0,
        partiallyReadyCount: 0,
        notReadyCount: 0,
        totalShortageLines: 0,
      },
      calculatedAt: '2026-03-08T10:00:00.000Z',
      requirements: [],
    }),
  },
}));

vi.mock('../services/shortageService.js', () => ({
  shortageService: {
    list: vi.fn().mockResolvedValue({
      summary: {
        totalOpen: 0,
        criticalCount: 0,
        procurementCount: 0,
        partiallyResolvedCount: 0,
        resolvedCount: 0,
      },
      shortages: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }),
  },
}));

vi.mock('../services/dashboardService.js', () => ({
  dashboardService: {
    getMyDashboard: vi.fn().mockResolvedValue({
      role: 'admin',
      metrics: {
        totalActiveUsers: 0,
        totalSuppliers: 0,
        totalMaterials: 0,
        totalPurchaseOrders: 0,
        pendingApprovals: 0,
        openDiscrepancies: 0,
        openShortages: 0,
        inventory: { skuCount: 0, totalQuantity: 0, reservedQuantity: 0, availableQuantity: 0 },
      },
      charts: { inventoryBreakdown: [], pendingItems: [] },
      recentActivities: [],
      activitiesPagination: { page: 1, limit: 8, total: 0, totalPages: 1 },
      generatedAt: '2026-03-08T10:00:00.000Z',
    }),
  },
}));

vi.mock('../services/analyticsService.js', () => ({
  analyticsService: {
    fetchModule: vi.fn().mockResolvedValue({
      module: 'procurement',
      metrics: {
        totalOrders: 0,
        totalOrderedValue: 0,
        pendingApprovalValue: 0,
        avgApprovalDurationHours: 0,
        ordersAwaitingDispatch: 0,
        delayedOrders: 0,
      },
      charts: { ordersByStatus: [] },
      definitions: {},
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
      pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
    }),
    getUnreadCount: vi.fn().mockResolvedValue({ unreadCount: 0 }),
    markAsRead: vi.fn().mockResolvedValue({ notification: null, unreadCount: 0 }),
    markAllAsRead: vi.fn().mockResolvedValue({ modifiedCount: 0, unreadCount: 0 }),
  },
}));

vi.mock('../services/auditLogService.js', () => ({
  auditLogService: {
    list: vi.fn().mockResolvedValue({
      auditLogs: [],
      pagination: { page: 1, limit: 25, total: 0, totalPages: 1 },
    }),
    getById: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock('../services/userService.js', () => ({
  userService: {
    list: vi.fn().mockResolvedValue({
      users: [],
      pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
    }),
    getById: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock('../services/settingService.js', () => ({
  settingService: {
    get: vi.fn().mockResolvedValue({
      key: 'global',
      organisation: {
        organisationName: 'Samanvay Manufacturing',
        plantName: 'Main Plant',
        address: 'Industrial Estate',
        contactEmail: 'ops@samanvay.local',
        contactPhone: '+91 20 0000 0000',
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
    }),
    update: vi.fn(),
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

function renderAt(path, user = ADMIN_USER) {
  authService.fetchCurrentUser.mockResolvedValueOnce(user);
  authService.fetchPermissions.mockResolvedValueOnce({ role: user?.role || null, permissions: [] });
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Samanvay routing architecture', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders public auth routes (/login and /forgot-password) when signed out', async () => {
    const { unmount } = renderAt('/login', null);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to Samanvay' })).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toBeInTheDocument();
    unmount();

    renderAt('/forgot-password', null);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Password recovery' })).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Back to Sign In' })).toBeInTheDocument();
  });

  it('redirects / to /dashboard for authenticated users', async () => {
    renderAt('/');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
    });
  });

  it('redirects legacy /production-readiness to nested /production/readiness', async () => {
    renderAt('/production-readiness');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Production – Readiness' })).toBeInTheDocument();
    });
  });

  it.each([
    ['/suppliers', 'Suppliers'],
    ['/materials', 'Materials'],
    ['/purchase-orders', 'Purchase Orders'],
    ['/dispatches', 'Dispatches'],
    ['/gate-arrivals', 'Gate Arrivals'],
    ['/goods-receipts', 'Goods Receipts'],
    ['/inventory', 'Inventory'],
    ['/inventory/ledger', 'Inventory – Stock Ledger'],
    ['/inventory/adjustments', 'Inventory – Adjustments'],
    ['/production', 'Production'],
    ['/production/readiness', 'Production – Readiness'],
    ['/production/shortages', 'Production – Shortages'],
    ['/reports', 'Reports'],
    ['/notifications', 'Notifications'],
    ['/users', 'User Management'],
    ['/audit-logs', 'Audit Logs'],
    ['/settings', 'Settings'],
    ['/account', 'Account & Security'],
  ])('loads route %s with heading %s', async (path, heading) => {
    renderAt(path);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    });
  });

  it('keeps parent sidebar link active when navigating nested tabs', async () => {
    renderAt('/production');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Production' })).toBeInTheDocument();
    });

    const prodLink = screen.getAllByRole('link', { name: 'Production' })[0];
    expect(prodLink).toHaveAttribute('aria-current', 'page');

    fireEvent.click(screen.getByRole('link', { name: 'Shortages' }));
    expect(screen.getByRole('heading', { name: 'Production – Shortages' })).toBeInTheDocument();
    expect(prodLink).toHaveAttribute('aria-current', 'page');
  });

  it('shows 404 page for /register since public registration is disabled', async () => {
    renderAt('/register');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    });
  });
});
