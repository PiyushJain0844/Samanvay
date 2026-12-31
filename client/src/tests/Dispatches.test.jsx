import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { dispatchService } from '../services/dispatchService.js';
import { purchaseOrderService } from '../services/purchaseOrderService.js';
import { supplierService } from '../services/supplierService.js';

vi.mock('../services/authService.js', () => ({
  authService: {
    login: vi.fn(),
    fetchCurrentUser: vi.fn(),
    fetchPermissions: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock('../services/dispatchService.js', () => ({
  dispatchService: {
    list: vi.fn(),
    getById: vi.fn(),
    getHistory: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    markInTransit: vi.fn(),
  },
}));

vi.mock('../services/purchaseOrderService.js', () => ({
  purchaseOrderService: { list: vi.fn() },
}));

vi.mock('../services/supplierService.js', () => ({
  supplierService: { list: vi.fn() },
}));

const SAMPLE_PO = {
  id: 'po-1',
  poNumber: 'PO-2026-0001',
  supplier: 'sup-1',
  supplierCodeSnapshot: 'SUP-001',
  supplierNameSnapshot: 'Bharat Steel Works',
  status: 'approved',
  items: [
    {
      material: 'mat-1',
      materialCodeSnapshot: 'RM-STEEL-12',
      materialNameSnapshot: 'Mild Steel Rod 12mm',
      orderedQuantity: 100,
      dispatchedQuantity: 40,
      unitOfMeasurement: 'KG',
    },
  ],
};

const SAMPLE_DISPATCH = {
  id: 'dsp-1',
  dispatchNumber: 'DSP-2026-0001',
  poNumberSnapshot: 'PO-2026-0001',
  supplierCodeSnapshot: 'SUP-001',
  supplierNameSnapshot: 'Bharat Steel Works',
  vehicleNumber: 'MH12AB1234',
  transporterName: 'SafeFreight',
  dispatchDate: '2026-03-05T00:00:00.000Z',
  expectedArrivalDate: '2026-03-08T00:00:00.000Z',
  dispatchStatus: 'prepared',
  items: [
    {
      id: 'di-1',
      material: 'mat-1',
      materialCodeSnapshot: 'RM-STEEL-12',
      materialNameSnapshot: 'Mild Steel Rod 12mm',
      dispatchedQuantity: 40,
      unitOfMeasurement: 'KG',
      batchNumber: 'B-01',
    },
  ],
  totalPackages: 4,
};

const PM_USER = {
  id: 'u-pm',
  fullName: 'Meera Joshi',
  email: 'meera@samanvay.example',
  role: 'purchase_manager',
  isActive: true,
};

function renderAt(path) {
  authService.fetchCurrentUser.mockResolvedValueOnce(PM_USER);
  authService.fetchPermissions.mockResolvedValueOnce({
    role: 'purchase_manager',
    permissions: ['dispatches:read', 'dispatches:manage', 'purchase_orders:read'],
  });
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Supplier Dispatches UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supplierService.list.mockResolvedValue({
      suppliers: [],
      pagination: { page: 1, limit: 100, total: 0, totalPages: 1 },
    });
    purchaseOrderService.list
      .mockResolvedValueOnce({
        purchaseOrders: [SAMPLE_PO],
        pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        purchaseOrders: [],
        pagination: { page: 1, limit: 100, total: 0, totalPages: 1 },
      });
    dispatchService.list.mockResolvedValue({
      dispatches: [SAMPLE_DISPATCH],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    dispatchService.getById.mockResolvedValue(SAMPLE_DISPATCH);
    dispatchService.getHistory.mockResolvedValue({
      history: [
        {
          action: 'DISPATCH_CREATED',
          previousStatus: null,
          newStatus: 'prepared',
          actorName: 'Meera Joshi',
          actorRole: 'purchase_manager',
          timestamp: '2026-03-05T10:00:00.000Z',
        },
      ],
    });
  });

  it('lists dispatches with honest BR-02 inventory notice', async () => {
    renderAt('/dispatches');
    await waitFor(() => {
      expect(screen.getByText('DSP-2026-0001')).toBeInTheDocument();
    });
    expect(screen.getByText(/never increase available inventory/i)).toBeInTheDocument();
  });

  it('shows ordered, previously dispatched, and remaining quantities and blocks excess dispatch', async () => {
    dispatchService.create.mockResolvedValueOnce({ ...SAMPLE_DISPATCH, id: 'dsp-new' });

    renderAt('/dispatches/new');
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /PO-2026-0001/ })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Dispatch Number/), {
      target: { value: 'DSP-2026-0002' },
    });
    fireEvent.change(screen.getByLabelText(/Approved Purchase Order/), {
      target: { value: 'po-1' },
    });
    fireEvent.change(screen.getByLabelText(/Vehicle Number/), {
      target: { value: 'MH12XY9999' },
    });

    // Shows Ordered 100, Prev 40, Remaining 60
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
    expect(screen.getByText('60')).toBeInTheDocument();

    // Try excess qty (80 > 60)
    fireEvent.change(screen.getByLabelText('Dispatch qty for RM-STEEL-12'), {
      target: { value: '80' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Record Dispatch' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/cannot exceed remaining quantity/i);

    // Valid qty (60)
    fireEvent.change(screen.getByLabelText('Dispatch qty for RM-STEEL-12'), {
      target: { value: '60' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Record Dispatch' }));
    await waitFor(() => {
      expect(dispatchService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          dispatchNumber: 'DSP-2026-0002',
          items: [expect.objectContaining({ dispatchedQuantity: 60 })],
        })
      );
    });
  });

  it('allows marking prepared dispatch in transit on detail page', async () => {
    dispatchService.markInTransit.mockResolvedValueOnce({
      ...SAMPLE_DISPATCH,
      dispatchStatus: 'in_transit',
    });

    renderAt('/dispatches/dsp-1');
    await waitFor(() => {
      expect(screen.getByText('DISPATCH CREATED')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Mark In Transit' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark In Transit' }));

    await waitFor(() => {
      expect(dispatchService.markInTransit).toHaveBeenCalledWith('dsp-1');
    });
  });
});
