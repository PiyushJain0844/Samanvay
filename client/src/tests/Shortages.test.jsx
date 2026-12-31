import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { shortageService } from '../services/shortageService.js';

vi.mock('../services/authService.js', () => ({
  authService: {
    login: vi.fn(),
    fetchCurrentUser: vi.fn(),
    fetchPermissions: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock('../services/shortageService.js', () => ({
  shortageService: {
    list: vi.fn(),
    getById: vi.fn(),
    getHistory: vi.fn(),
    assign: vi.fn(),
    updateStatus: vi.fn(),
    resolve: vi.fn(),
  },
}));

vi.mock('../services/purchaseOrderService.js', () => ({
  purchaseOrderService: {
    list: vi.fn().mockResolvedValue({ purchaseOrders: [] }),
  },
}));

const SAMPLE = {
  id: 'sh-1',
  shortageNumber: 'SHG-260308-ABCD',
  requirementNumberSnapshot: 'PR-2026-0001',
  materialCodeSnapshot: 'MAT-A',
  materialNameSnapshot: 'Alloy Rod',
  unitOfMeasurement: 'KG',
  requiredQuantity: 100,
  availableQuantity: 40,
  shortageQuantity: 60,
  priority: 'urgent',
  shortageStatus: 'procurement_initiated',
  linkedPurchaseOrder: 'po-1',
  linkedPoNumberSnapshot: 'PO-2026-0099',
  pipeline: {
    note: 'Pipeline tracking only — POs and dispatches do NOT reduce shortages until accepted GRN stock is posted.',
    purchaseOrder: { poNumber: 'PO-2026-0099', status: 'dispatched' },
    dispatches: [{ dispatchNumber: 'DSP-1', dispatchStatus: 'in_transit', expectedArrivalDate: '2026-03-10' }],
  },
};

function renderAt(path) {
  const user = { id: 'u-pm', fullName: 'Meera Nair', email: 'meera@samanvay.example', role: 'production_manager', isActive: true };
  authService.fetchCurrentUser.mockResolvedValueOnce(user);
  authService.fetchPermissions.mockResolvedValueOnce({ role: 'production_manager', permissions: ['production:read', 'shortages:read', 'shortages:manage'] });
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Material Shortages UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    shortageService.list.mockResolvedValue({
      summary: { totalOpen: 2, criticalCount: 1, procurementCount: 1, partiallyResolvedCount: 0, resolvedCount: 3 },
      shortages: [SAMPLE],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    shortageService.getById.mockResolvedValue(SAMPLE);
    shortageService.getHistory.mockResolvedValue({ history: [] });
  });

  it('renders KPI dashboard counts and honesty notice on /production/shortages', async () => {
    renderAt('/production/shortages');
    await waitFor(() => {
      expect(screen.getByText('SHG-260308-ABCD')).toBeInTheDocument();
    });
    expect(screen.getByText('Total Open')).toBeInTheDocument();
    expect(screen.getByText('Under Procurement')).toBeInTheDocument();
    expect(screen.getByText(/never reduce shortages/i)).toBeInTheDocument();
  });

  it('displays linked procurement pipeline tracking note on detail page', async () => {
    renderAt('/production/shortages/sh-1');
    await waitFor(() => {
      expect(screen.getByText('Linked Procurement Pipeline')).toBeInTheDocument();
    });
    expect(screen.getByText(/Tracking Only/)).toBeInTheDocument();
    expect(screen.getByText(/PO-2026-0099/)).toBeInTheDocument();
    expect(screen.getByText(/DSP-1/)).toBeInTheDocument();
  });
});
