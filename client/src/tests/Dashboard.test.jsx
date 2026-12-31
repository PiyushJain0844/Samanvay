import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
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

function renderForRole(role, dashboardPayload) {
  const user = { id: `u-${role}`, fullName: `${role} User`, email: `${role}@samanvay.example`, role, isActive: true };
  authService.fetchCurrentUser.mockResolvedValueOnce(user);
  authService.fetchPermissions.mockResolvedValueOnce({ role, permissions: ['dashboards:read'] });
  dashboardService.getMyDashboard.mockResolvedValueOnce(dashboardPayload);
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Role-Based Dashboard UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Purchase Manager dashboard KPIs and quick actions', async () => {
    renderForRole('purchase_manager', {
      role: 'purchase_manager',
      metrics: {
        totalPurchaseOrders: 9,
        pendingApprovals: 2,
        approvedOrders: 4,
        ordersAwaitingDispatch: 3,
        delayedDispatches: 1,
        activeSuppliers: 6,
      },
      charts: { poStatusBreakdown: [{ label: 'approved', value: 4 }] },
      recentActivities: [
        { module: 'Purchase Order', reference: 'PO-2026-0001', status: 'approved', summary: 'PO PO-2026-0001 – approved', timestamp: '2026-03-08T10:00:00Z' },
      ],
      activitiesPagination: { page: 1, limit: 8, total: 1, totalPages: 1 },
      generatedAt: '2026-03-08T10:00:00Z',
    });

    await waitFor(() => {
      expect(screen.getByText('Delayed Dispatches')).toBeInTheDocument();
    });
    expect(screen.getByText('Create PO')).toBeInTheDocument();
    expect(screen.getByText('PO-2026-0001')).toBeInTheDocument();
  });

  it('renders Gate Staff zero-data dashboard cleanly', async () => {
    renderForRole('gate_staff', {
      role: 'gate_staff',
      metrics: {
        expectedArrivals: 0,
        todayArrivals: 0,
        pendingVerification: 0,
        verifiedArrivals: 0,
        discrepanciesAtGate: 0,
      },
      charts: { gateStatusBreakdown: [{ label: 'Expected Dispatches', value: 0 }] },
      recentActivities: [],
      activitiesPagination: { page: 1, limit: 8, total: 0, totalPages: 1 },
      generatedAt: '2026-03-08T10:00:00Z',
    });

    await waitFor(() => {
      expect(screen.getByText('Gate Discrepancies')).toBeInTheDocument();
    });
    expect(screen.getByText('No recorded data yet.')).toBeInTheDocument();
    expect(screen.getByText('No operational activities yet')).toBeInTheDocument();
  });

  it('renders Production Manager readiness distribution', async () => {
    renderForRole('production_manager', {
      role: 'production_manager',
      metrics: {
        activeRequirements: 5,
        readyRequirements: 2,
        partiallyReadyRequirements: 2,
        notReadyRequirements: 1,
        openShortages: 3,
        reservations: { activeCount: 4 },
      },
      charts: {
        readinessBreakdown: [
          { label: 'Ready', value: 2 },
          { label: 'Partially Ready', value: 2 },
          { label: 'Not Ready', value: 1 },
        ],
      },
      recentActivities: [],
      activitiesPagination: { page: 1, limit: 8, total: 0, totalPages: 1 },
      generatedAt: '2026-03-08T10:00:00Z',
    });

    await waitFor(() => {
      expect(screen.getByText('Production Readiness Distribution')).toBeInTheDocument();
    });
    expect(screen.getByText('Active Reservations')).toBeInTheDocument();
  });
});
