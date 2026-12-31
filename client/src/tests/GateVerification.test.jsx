import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { gateArrivalService } from '../services/gateArrivalService.js';

vi.mock('../services/authService.js', () => ({
  authService: {
    login: vi.fn(),
    fetchCurrentUser: vi.fn(),
    fetchPermissions: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock('../services/gateArrivalService.js', () => ({
  gateArrivalService: {
    list: vi.fn(),
    getById: vi.fn(),
    createArrival: vi.fn(),
    getVerification: vi.fn(),
    submitVerification: vi.fn(),
    updateVerification: vi.fn(),
    forwardToWarehouse: vi.fn(),
  },
}));

const SAMPLE_ARRIVAL = {
  id: 'ga-1',
  gateEntryNumber: 'GE-2026-0001',
  dispatchNumberSnapshot: 'DSP-2026-0001',
  poNumberSnapshot: 'PO-2026-0001',
  supplierNameSnapshot: 'Bharat Steel Works',
  vehicleNumber: 'MH12AB1234',
  driverName: 'Ramesh',
  driverPhone: '9876543210',
  expectedPackages: 10,
  arrivalTime: '2026-03-08T08:00:00.000Z',
  status: 'arrived',
  verificationStatus: 'pending',
};

const GATE_USER = {
  id: 'u-gate',
  fullName: 'Karan Patel',
  email: 'karan@samanvay.example',
  role: 'gate_staff',
  isActive: true,
};

function renderAt(path) {
  authService.fetchCurrentUser.mockResolvedValueOnce(GATE_USER);
  authService.fetchPermissions.mockResolvedValueOnce({
    role: 'gate_staff',
    permissions: ['gate_arrivals:read', 'gate_arrivals:manage'],
  });
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Gate Verification UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gateArrivalService.list.mockResolvedValue({
      gateArrivals: [SAMPLE_ARRIVAL],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
  });

  it('lists gate arrivals with BR-03 non-acceptance notice', async () => {
    renderAt('/gate-arrivals');
    await waitFor(() => {
      expect(screen.getByText('GE-2026-0001')).toBeInTheDocument();
    });
    expect(screen.getByText(/do not mean material acceptance/i)).toBeInTheDocument();
  });

  it('submits verification checklist and forwards verified arrival to warehouse', async () => {
    gateArrivalService.getVerification
      .mockResolvedValueOnce({ gateArrival: SAMPLE_ARRIVAL, verification: null })
      .mockResolvedValueOnce({
        gateArrival: { ...SAMPLE_ARRIVAL, status: 'verified', verificationStatus: 'verified' },
        verification: {
          id: 'gv-1',
          vehicleNumberVerified: true,
          supplierVerified: true,
          dispatchRefVerified: true,
          purchaseOrderRefVerified: true,
          driverDetailsVerified: true,
          arrivalDateTimeVerified: true,
          documentsVerified: {
            invoiceAvailable: true,
            challanAvailable: true,
            eWayBillApplicable: false,
            eWayBillAvailable: false,
          },
          packageCount: 10,
          conditionRemarks: 'Intact',
          discrepancies: [],
          verificationStatus: 'verified',
          history: [
            {
              action: 'GATE_VERIFIED',
              previousStatus: 'pending',
              newStatus: 'verified',
              actorName: 'Karan Patel',
              actorRole: 'gate_staff',
              timestamp: '2026-03-08T08:30:00.000Z',
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        gateArrival: {
          ...SAMPLE_ARRIVAL,
          status: 'forwarded_to_warehouse',
          verificationStatus: 'verified',
        },
        verification: null,
      });

    gateArrivalService.submitVerification.mockResolvedValueOnce({});
    gateArrivalService.forwardToWarehouse.mockResolvedValueOnce({});

    renderAt('/gate-arrivals/ga-1');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Submit Verification' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText('Vehicle registration number verified'));
    fireEvent.click(screen.getByLabelText('Supplier identity verified'));
    expect(screen.getByLabelText('Arrival date & time verified')).toBeChecked();
    fireEvent.click(screen.getByLabelText('Supplier invoice available'));
    fireEvent.click(screen.getByLabelText('Delivery challan available'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit Verification' }));

    await waitFor(() => {
      expect(gateArrivalService.submitVerification).toHaveBeenCalledWith(
        'ga-1',
        expect.objectContaining({
          vehicleNumberVerified: true,
          supplierVerified: true,
          arrivalDateTimeVerified: true,
          verificationStatus: 'verified',
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Forward to Warehouse' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Forward to Warehouse' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Forward to Warehouse' }));

    await waitFor(() => {
      expect(gateArrivalService.forwardToWarehouse).toHaveBeenCalledWith('ga-1', {});
    });
  });

  it('requires rejection reason when rejected status is selected', async () => {
    gateArrivalService.getVerification.mockResolvedValueOnce({
      gateArrival: SAMPLE_ARRIVAL,
      verification: null,
    });

    renderAt('/gate-arrivals/ga-1');
    await waitFor(() => {
      expect(screen.getByLabelText(/Verification Status/)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Verification Status/), {
      target: { value: 'rejected' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Verification' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Rejection reason is required/i);
  });

  it('allows adding and submitting a discrepancy remark', async () => {
    gateArrivalService.getVerification
      .mockResolvedValueOnce({ gateArrival: SAMPLE_ARRIVAL, verification: null })
      .mockResolvedValueOnce({
        gateArrival: {
          ...SAMPLE_ARRIVAL,
          status: 'discrepancy_found',
          verificationStatus: 'discrepancy_found',
        },
        verification: null,
      });
    gateArrivalService.submitVerification.mockResolvedValueOnce({});

    renderAt('/gate-arrivals/ga-1');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add Discrepancy' })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Verification Status/), {
      target: { value: 'discrepancy_found' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add Discrepancy' }));
    fireEvent.change(screen.getByLabelText('Discrepancy remarks 1'), {
      target: { value: 'Outer carton seal broken on rear doors' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Verification' }));

    await waitFor(() => {
      expect(gateArrivalService.submitVerification).toHaveBeenCalledWith(
        'ga-1',
        expect.objectContaining({
          verificationStatus: 'discrepancy_found',
          discrepancies: [
            expect.objectContaining({
              type: 'physical_damage',
              severity: 'medium',
              description: 'Outer carton seal broken on rear doors',
            }),
          ],
        })
      );
    });
  });
});
