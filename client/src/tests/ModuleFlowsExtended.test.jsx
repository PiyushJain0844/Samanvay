import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { supplierService } from '../services/supplierService.js';
import { materialService } from '../services/materialService.js';
import { inventoryService } from '../services/inventoryService.js';
import { productionService } from '../services/productionService.js';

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
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateStatus: vi.fn(),
  },
}));

vi.mock('../services/materialService.js', () => ({
  materialService: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateStatus: vi.fn(),
  },
}));

vi.mock('../services/inventoryService.js', () => ({
  inventoryService: {
    list: vi.fn(),
    getWarehouseSummary: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../services/productionService.js', () => ({
  productionService: {
    list: vi.fn(),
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

function renderRoute(path, role = 'admin', permissions = []) {
  authService.fetchCurrentUser.mockResolvedValueOnce({
    id: `u-${role}`,
    fullName: `${role} Tester`,
    email: `${role}@samanvay.example`,
    role,
    isActive: true,
  });
  authService.fetchPermissions.mockResolvedValueOnce({ role, permissions });

  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Extended Module Interactions: Loading, Empty States, API Error Recovery & Pagination', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('handles loading, empty state, API error recovery retry, and pagination in SuppliersPage', async () => {
    // 1. Initial load fails -> ErrorState displays and Retry recovers into empty state
    supplierService.list
      .mockRejectedValueOnce({ response: { status: 500, data: { message: 'Supplier API down' } } })
      .mockResolvedValueOnce({
        suppliers: [],
        pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        suppliers: [
          {
            id: 's1',
            supplierCode: 'SUP-101',
            companyName: 'Page One Metals',
            contactPerson: 'Arjun',
            email: 'p1@test.local',
            phoneNumber: '9800000001',
            supplierCategory: 'raw_material',
            status: 'active',
          },
        ],
        pagination: { page: 1, limit: 10, total: 15, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        suppliers: [
          {
            id: 's2',
            supplierCode: 'SUP-102',
            companyName: 'Page Two Fasteners',
            contactPerson: 'Neha',
            email: 'p2@test.local',
            phoneNumber: '9800000002',
            supplierCategory: 'components',
            status: 'active',
          },
        ],
        pagination: { page: 2, limit: 10, total: 15, totalPages: 2 },
      });

    renderRoute('/suppliers', 'purchase_manager', ['suppliers:read', 'suppliers:manage']);
    expect(await screen.findByText('Supplier API down')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/No suppliers registered yet/i)).toBeInTheDocument();

    // Status filter change reloads page 1 -> displays rows & Pagination Next fetches page 2
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'active' } });
    expect(await screen.findByText('Page One Metals')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Page Two Fasteners')).toBeInTheDocument();
  });

  it('displays API errors, retry recovery, and empty states on Materials, Inventory, and Production Requirements', async () => {
    supplierService.list.mockResolvedValue({ suppliers: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 1 } });
    // Materials error -> retry -> empty
    materialService.list
      .mockRejectedValueOnce({ response: { status: 500, data: { message: 'Materials unavailable' } } })
      .mockResolvedValueOnce({
        materials: [],
        pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
      });
    const mRender = renderRoute('/materials', 'purchase_manager', ['materials:read', 'materials:manage']);
    expect(await screen.findByText('Materials unavailable')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/No materials defined yet/i)).toBeInTheDocument();
    mRender.unmount();

    // Inventory error -> retry -> empty
    inventoryService.list
      .mockRejectedValueOnce({ response: { status: 500, data: { message: 'Inventory service failed' } } })
      .mockResolvedValueOnce({
        inventory: [],
        pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
      });
    const iRender = renderRoute('/inventory', 'warehouse_staff', ['inventory:read']);
    expect(await screen.findByText('Inventory service failed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/No inventory posted yet/i)).toBeInTheDocument();
    iRender.unmount();

    // Production Requirements empty state & filter reset
    productionService.list.mockResolvedValue({
      requirements: [],
      pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
    });
    renderRoute('/production', 'production_manager', ['production:read', 'production:manage']);
    await waitFor(() => {
      expect(screen.getByText(/No production requirements yet/i)).toBeInTheDocument();
    });
  });
});
