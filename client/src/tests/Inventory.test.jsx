import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { inventoryService } from '../services/inventoryService.js';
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

vi.mock('../services/inventoryService.js', () => ({
  inventoryService: {
    list: vi.fn(),
    getById: vi.fn(),
    getByMaterial: vi.fn(),
    listTransactions: vi.fn(),
    getTransactionById: vi.fn(),
    createAdjustment: vi.fn(),
    getWarehouseSummary: vi.fn().mockResolvedValue([]),
    listLocations: vi.fn().mockResolvedValue({ locations: [], pagination: { page: 1, limit: 15, total: 0, totalPages: 1 } }),
    createLocation: vi.fn(),
    createTransfer: vi.fn(),
  },
}));

vi.mock('../services/materialService.js', () => ({
  materialService: {
    list: vi.fn(),
  },
}));

function renderAs(path, role, permissions = []) {
  const user = { id: `u-${role}`, fullName: `${role} User`, email: `${role}@samanvay.example`, role, isActive: true };
  authService.fetchCurrentUser.mockResolvedValueOnce(user);
  authService.fetchPermissions.mockResolvedValueOnce({ role, permissions });
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Inventory & Stock Ledger UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists inventory balances with Available/Reserved/Low Stock indicators and no editable quantity inputs', async () => {
    inventoryService.list.mockResolvedValueOnce({
      inventory: [
        {
          id: 'inv-1',
          material: 'mat-1',
          materialCodeSnapshot: 'MAT-STL-001',
          materialNameSnapshot: 'MS Steel Rod',
          unitOfMeasurement: 'KG',
          warehouseLocation: 'MAIN',
          totalQuantity: 40,
          reservedQuantity: 15,
          availableQuantity: 25,
          reorderLevel: 50,
          isLowStock: true,
        },
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    renderAs('/inventory', 'warehouse_staff', ['inventory:read']);
    await waitFor(() => {
      expect(screen.getByText('MAT-STL-001')).toBeInTheDocument();
    });

    expect(screen.getByText('Low Stock')).toBeInTheDocument();
    expect(screen.getAllByText('25').length).toBeGreaterThan(0);
    expect(screen.getAllByText('15').length).toBeGreaterThan(0);
    // No editable numeric inputs in the listing!
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  });

  it('renders immutable stock transaction ledger entries', async () => {
    inventoryService.listTransactions.mockResolvedValueOnce({
      transactions: [
        {
          id: 'txn-1',
          transactionNumber: 'TXN-20260308-ABC123',
          materialCodeSnapshot: 'MAT-STL-001',
          materialNameSnapshot: 'MS Steel Rod',
          unitOfMeasurement: 'KG',
          transactionType: 'goods_receipt_in',
          referenceType: 'goods_receipt',
          referenceNumber: 'GRN-2026-0001',
          quantity: 45,
          previousQuantity: 10,
          newQuantity: 55,
          warehouseLocation: 'MAIN',
          transactionDate: '2026-03-08T10:00:00.000Z',
        },
      ],
      pagination: { page: 1, limit: 15, total: 1, totalPages: 1 },
    });

    renderAs('/inventory/ledger', 'admin', ['inventory:read', 'ledger:read']);
    await waitFor(() => {
      expect(screen.getByText('TXN-20260308-ABC123')).toBeInTheDocument();
    });
    expect(screen.getByText(/strictly immutable/i)).toBeInTheDocument();
    expect(screen.getByText('GRN-2026-0001')).toBeInTheDocument();
  });

  it('blocks manual adjustment form for unauthorized warehouse_staff and allows admin with confirmation', async () => {
    const { unmount } = renderAs('/inventory/adjustments', 'warehouse_staff', ['inventory:read']);
    await waitFor(() => {
      expect(screen.getByText('Authorization required')).toBeInTheDocument();
    });
    unmount();

    materialService.list.mockResolvedValueOnce({
      materials: [{ id: 'mat-1', materialCode: 'MAT-STL-001', materialName: 'MS Steel Rod', unitOfMeasurement: 'KG' }],
    });
    inventoryService.createAdjustment.mockResolvedValueOnce({
      inventory: { availableQuantity: 60, unitOfMeasurement: 'KG' },
      transaction: { transactionNumber: 'TXN-ADJ-001' },
    });

    renderAs('/inventory/adjustments', 'admin', ['inventory:read', 'inventory:adjust_approve']);
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /MAT-STL-001/ })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Material/), { target: { value: 'mat-1' } });
    fireEvent.change(screen.getByLabelText(/Quantity/), { target: { value: '15' } });
    fireEvent.change(screen.getByLabelText(/Mandatory Reason/), { target: { value: 'Cycle count verified surplus' } });
    fireEvent.click(screen.getByRole('button', { name: /Review & Post Adjustment/ }));

    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Post Adjustment' }));

    await waitFor(() => {
      expect(inventoryService.createAdjustment).toHaveBeenCalledWith(
        expect.objectContaining({
          material: 'mat-1',
          warehouseLocation: 'MAIN',
          transactionType: 'adjustment_in',
          quantity: 15,
          remarks: 'Cycle count verified surplus',
        })
      );
    });
  });

  it('displays structured warehouse locations on /inventory/locations and overstock badge on /inventory', async () => {
    inventoryService.listLocations.mockResolvedValueOnce({
      locations: [
        {
          id: 'loc-1',
          locationCode: 'WH1-ZA-R1-S2-B3',
          warehouse: 'WH1',
          zone: 'ZA',
          rack: 'R1',
          shelf: 'S2',
          bin: 'B3',
          maxCapacity: 500,
          status: 'active',
        },
      ],
      pagination: { page: 1, limit: 15, total: 1, totalPages: 1 },
    });

    const { unmount } = renderAs('/inventory/locations', 'warehouse_staff', ['inventory:read', 'inventory:issue']);
    await waitFor(() => {
      expect(screen.getByText('WH1-ZA-R1-S2-B3')).toBeInTheDocument();
    });
    expect(screen.getByText('R1 / S2 / B3')).toBeInTheDocument();
    unmount();

    inventoryService.list.mockResolvedValueOnce({
      inventory: [
        {
          id: 'inv-over',
          material: 'mat-2',
          materialCodeSnapshot: 'MAT-COP-002',
          materialNameSnapshot: 'Copper Coil',
          unitOfMeasurement: 'KG',
          warehouseLocation: 'WH1-ZA-R1-S2-B3',
          totalQuantity: 250,
          reservedQuantity: 0,
          availableQuantity: 250,
          reorderLevel: 50,
          isLowStock: false,
          isOverstock: true,
        },
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    renderAs('/inventory', 'admin', ['inventory:read']);
    await waitFor(() => {
      expect(screen.getByText('Overstock')).toBeInTheDocument();
    });
  });
});
