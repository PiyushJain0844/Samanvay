import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { inventoryService } from '../services/inventoryService.js';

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
    listReservations: vi.fn(),
    createReservation: vi.fn(),
    releaseReservation: vi.fn(),
    consumeReservation: vi.fn(),
    getReservationHistory: vi.fn(),
  },
}));

const PM_USER = {
  id: 'u-pm',
  fullName: 'Meera Nair',
  email: 'meera@samanvay.example',
  role: 'production_manager',
  isActive: true,
};

const SAMPLE_RES = {
  id: 'res-1',
  reservationNumber: 'RES-2026-0001',
  material: 'mat-1',
  materialCodeSnapshot: 'MAT-STL-001',
  materialNameSnapshot: 'MS Steel Rod',
  unitOfMeasurement: 'KG',
  warehouseLocation: 'MAIN',
  reservedQuantity: 50,
  consumedQuantity: 10,
  releasedQuantity: 0,
  remainingQuantity: 40,
  reservationStatus: 'partially_consumed',
};

function renderAt(path) {
  authService.fetchCurrentUser.mockResolvedValueOnce(PM_USER);
  authService.fetchPermissions.mockResolvedValueOnce({
    role: 'production_manager',
    permissions: ['inventory:read', 'production:read', 'production:manage'],
  });
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Stock Reservations UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    inventoryService.listReservations.mockResolvedValue({
      reservations: [SAMPLE_RES],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    inventoryService.getReservationHistory.mockResolvedValue({
      history: [
        {
          action: 'STOCK_RESERVED',
          quantity: 50,
          actorName: 'Meera Nair',
          actorRole: 'production_manager',
          timestamp: '2026-03-08T10:00:00.000Z',
        },
      ],
    });
  });

  it('lists reservations with dashboard counts and releases stock from detail modal', async () => {
    inventoryService.releaseReservation.mockResolvedValueOnce({
      reservation: { ...SAMPLE_RES, releasedQuantity: 40, remainingQuantity: 0, reservationStatus: 'partially_released' },
    });

    renderAt('/inventory/reservations');
    await waitFor(() => {
      expect(screen.getByText('RES-2026-0001')).toBeInTheDocument();
    });
    expect(screen.getAllByText(/without reducing/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'View reservation RES-2026-0001' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Release Stock' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Release Stock' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Release' }));

    await waitFor(() => {
      expect(inventoryService.releaseReservation).toHaveBeenCalledWith('res-1', {
        quantity: 40,
        remarks: '',
      });
    });
  });

  it('creates a new reservation showing available balance preview', async () => {
    inventoryService.list.mockResolvedValueOnce({
      inventory: [
        {
          id: 'inv-1',
          material: 'mat-1',
          materialCodeSnapshot: 'MAT-STL-001',
          warehouseLocation: 'MAIN',
          totalQuantity: 100,
          reservedQuantity: 20,
          availableQuantity: 80,
          unitOfMeasurement: 'KG',
        },
      ],
    });
    inventoryService.createReservation.mockResolvedValueOnce({ reservation: SAMPLE_RES });

    renderAt('/inventory/reservations');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New Reservation' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'New Reservation' }));
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /MAT-STL-001/ })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Reservation Number/), { target: { value: 'res-2026-0002' } });
    fireEvent.change(screen.getByLabelText(/Material & Available Balance/), { target: { value: 'inv-1' } });
    fireEvent.change(screen.getByLabelText(/Production Requirement ID/), { target: { value: '507f1f77bcf86cd799439011' } });
    fireEvent.change(screen.getByLabelText(/Reserve Quantity/), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reserve Stock' }));

    await waitFor(() => {
      expect(inventoryService.createReservation).toHaveBeenCalledWith(
        expect.objectContaining({
          reservationNumber: 'RES-2026-0002',
          material: 'mat-1',
          warehouseLocation: 'MAIN',
          productionRequirement: '507f1f77bcf86cd799439011',
          reservedQuantity: 25,
        })
      );
    });
  });
});
