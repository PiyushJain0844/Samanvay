import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { analyticsService } from '../services/analyticsService.js';

vi.mock('../services/authService.js', () => ({
  authService: {
    login: vi.fn(),
    fetchCurrentUser: vi.fn(),
    fetchPermissions: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock('../services/analyticsService.js', () => ({
  analyticsService: {
    fetchModule: vi.fn(),
  },
}));

function renderAs(role = 'admin') {
  const user = { id: `u-${role}`, fullName: `${role} User`, email: `${role}@samanvay.example`, role, isActive: true };
  authService.fetchCurrentUser.mockResolvedValueOnce(user);
  authService.fetchPermissions.mockResolvedValueOnce({ role, permissions: ['reports:procurement', 'reports:inventory', 'reports:production'] });
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/reports']}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Operational Analytics UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders procurement charts, switches to warehouse tab, and applies date filters', async () => {
    analyticsService.fetchModule
      .mockResolvedValueOnce({
        module: 'procurement',
        metrics: {
          totalOrders: 5,
          totalOrderedValue: 25000,
          pendingApprovalValue: 5000,
          avgApprovalDurationHours: 2.5,
          ordersAwaitingDispatch: 2,
          delayedOrders: 1,
        },
        charts: {
          ordersByStatus: [{ label: 'approved', value: 4 }, { label: 'pending approval', value: 1 }],
        },
        definitions: {
          totalOrderedValue: 'Sum of non-cancelled POs.',
        },
      })
      .mockResolvedValueOnce({
        module: 'warehouse',
        metrics: {
          totalReceipts: 3,
          acceptedQuantity: 100,
          rejectedQuantity: 5,
          damagedQuantity: 2,
          avgReceivingDurationHours: 1.5,
          pendingInspections: 1,
        },
        charts: {
          qualityBreakdown: [
            { label: 'Accepted', value: 100 },
            { label: 'Rejected', value: 5 },
          ],
          discrepancyTrend: [{ label: '2026-03-08', value: 2 }],
        },
        definitions: {},
      })
      .mockResolvedValueOnce({
        module: 'warehouse',
        metrics: { totalReceipts: 0, acceptedQuantity: 0, rejectedQuantity: 0, damagedQuantity: 0, avgReceivingDurationHours: 0, pendingInspections: 0 },
        charts: { qualityBreakdown: [], discrepancyTrend: [] },
        definitions: {},
      });

    renderAs('admin');
    await waitFor(() => {
      expect(screen.getByText('Purchase Orders by Status')).toBeInTheDocument();
    });
    expect(screen.getByText('25,000')).toBeInTheDocument();
    expect(screen.getByText('PO Status Share')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Warehouse' }));
    await waitFor(() => {
      expect(screen.getByText('Quality Outcome Breakdown')).toBeInTheDocument();
    });
    expect(screen.getByText('Discrepancy Trend')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2026-03-01' } });
    await waitFor(() => {
      expect(analyticsService.fetchModule).toHaveBeenLastCalledWith('warehouse', {
        fromDate: '2026-03-01',
        toDate: '',
      });
    });
  });

  it('restricts visible analytics tabs for gate_staff', async () => {
    analyticsService.fetchModule.mockResolvedValueOnce({
      module: 'gate',
      metrics: { totalArrivals: 0, verifiedCount: 0, discrepancyCount: 0, rejectedAtGateCount: 0, verificationRatePct: 0 },
      charts: { dailyTrend: [], verificationBreakdown: [] },
      definitions: {},
    });

    renderAs('gate_staff');
    await waitFor(() => {
      expect(screen.getByText('Daily Gate Arrivals Trend')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Procurement' })).not.toBeInTheDocument();
  });
});
