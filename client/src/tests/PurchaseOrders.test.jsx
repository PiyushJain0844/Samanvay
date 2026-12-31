import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { purchaseOrderService } from '../services/purchaseOrderService.js';
import { supplierService } from '../services/supplierService.js';
import { materialService } from '../services/materialService.js';

vi.mock('../services/authService.js', () => ({
  authService: {
    login: vi.fn(),
    fetchCurrentUser: vi.fn(),
    fetchPermissions: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock('../services/purchaseOrderService.js', () => ({
  purchaseOrderService: {
    list: vi.fn(),
    getById: vi.fn(),
    getHistory: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock('../services/supplierService.js', () => ({
  supplierService: { list: vi.fn() },
}));

vi.mock('../services/materialService.js', () => ({
  materialService: { list: vi.fn() },
}));

const SAMPLE_PO = {
  id: 'po-1',
  poNumber: 'PO-2026-0001',
  supplierCodeSnapshot: 'SUP-001',
  supplierNameSnapshot: 'Bharat Steel Works',
  orderDate: '2026-03-01T00:00:00.000Z',
  expectedDeliveryDate: '2026-03-10T00:00:00.000Z',
  deliveryAddress: 'Plant Gate 1',
  items: [
    {
      id: 'item-1',
      material: 'mat-1',
      materialCodeSnapshot: 'RM-STEEL-12',
      materialNameSnapshot: 'Mild Steel Rod 12mm',
      orderedQuantity: 10,
      unitOfMeasurement: 'KG',
      unitPrice: 100,
      taxPercentage: 18,
      lineTotal: 1180,
    },
  ],
  subtotal: 1000,
  taxAmount: 180,
  totalAmount: 1180,
  status: 'pending_approval',
};

const PM_USER = {
  id: 'u-pm',
  fullName: 'Meera Joshi',
  email: 'meera@samanvay.example',
  role: 'purchase_manager',
  isActive: true,
};

const PLANT_USER = {
  id: 'u-plant',
  fullName: 'Suresh Iyer',
  email: 'suresh@samanvay.example',
  role: 'plant_manager',
  isActive: true,
};

function renderAt(path, user = PM_USER) {
  authService.fetchCurrentUser.mockResolvedValueOnce(user);
  authService.fetchPermissions.mockResolvedValueOnce({
    role: user.role,
    permissions: ['purchase_orders:read', 'purchase_orders:manage'],
  });

  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Purchase Orders UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supplierService.list.mockResolvedValue({
      suppliers: [{ id: 'sup-1', supplierCode: 'SUP-001', companyName: 'Bharat Steel Works' }],
      pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });
    materialService.list.mockResolvedValue({
      materials: [
        {
          id: 'mat-1',
          materialCode: 'RM-STEEL-12',
          materialName: 'Mild Steel Rod 12mm',
          unitOfMeasurement: 'KG',
          standardUnitPrice: 100,
        },
      ],
      pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });
    purchaseOrderService.list.mockResolvedValue({
      purchaseOrders: [SAMPLE_PO],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    purchaseOrderService.getById.mockResolvedValue(SAMPLE_PO);
    purchaseOrderService.getHistory.mockResolvedValue({
      history: [
        {
          action: 'PO_CREATED_AND_SUBMITTED',
          toStatus: 'pending_approval',
          actorName: 'Meera Joshi',
          actorRole: 'purchase_manager',
          timestamp: '2026-03-01T10:00:00.000Z',
        },
      ],
    });
  });

  it('lists POs with honest inventory notice and navigates to Create PO', async () => {
    renderAt('/purchase-orders', PM_USER);
    await waitFor(() => {
      expect(screen.getByText('PO-2026-0001')).toBeInTheDocument();
    });
    expect(screen.getByText(/never increases inventory/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create PO' })).toBeInTheDocument();
  });

  it('creates PO with dynamic line items and live subtotal/tax/total preview', async () => {
    purchaseOrderService.create.mockResolvedValueOnce({ ...SAMPLE_PO, id: 'po-new' });

    renderAt('/purchase-orders/new', PM_USER);
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Bharat Steel Works/ })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/PO Number/), { target: { value: 'PO-2026-0050' } });
    fireEvent.change(screen.getByLabelText(/Active Supplier/), { target: { value: 'sup-1' } });
    fireEvent.change(screen.getByLabelText(/Material #1/), { target: { value: 'mat-1' } });
    fireEvent.change(screen.getByLabelText(/^Quantity/), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/^Tax %/), { target: { value: '18' } });

    expect(screen.getByText('1,180.00')).toBeInTheDocument();

    // Test adding & removing dynamic line item
    fireEvent.click(screen.getByRole('button', { name: 'Add Line Item' }));
    expect(screen.getByLabelText(/Material #2/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove line item 2' }));
    expect(screen.queryByLabelText(/Material #2/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Submit for Approval' }));
    await waitFor(() => {
      expect(purchaseOrderService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          poNumber: 'PO-2026-0050',
          supplier: 'sup-1',
          status: 'pending_approval',
        })
      );
    });
  });

  it('renders PO detail view with history and allows plant_manager approval', async () => {
    purchaseOrderService.update.mockResolvedValueOnce({ ...SAMPLE_PO, status: 'approved' });

    renderAt('/purchase-orders/po-1', PLANT_USER);
    await waitFor(() => {
      expect(screen.getByText('PO CREATED AND SUBMITTED')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Approve PO' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Approve Purchase Order?')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve PO' }));

    await waitFor(() => {
      expect(purchaseOrderService.update).toHaveBeenCalledWith('po-1', {
        status: 'approved',
        statusNote: '',
      });
    });
  });
});
