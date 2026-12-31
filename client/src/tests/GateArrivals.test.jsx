import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { gateArrivalService } from '../services/gateArrivalService.js';
import { dispatchService } from '../services/dispatchService.js';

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
    updateArrival: vi.fn(),
    getHistory: vi.fn(),
    getVerification: vi.fn(),
    submitVerification: vi.fn(),
    updateVerification: vi.fn(),
    forwardToWarehouse: vi.fn(),
  },
}));

vi.mock('../services/dispatchService.js', () => ({
  dispatchService: {
    list: vi.fn(),
  },
}));

const GATE_USER = {
  id: 'u-gate',
  fullName: 'Karan Patel',
  email: 'karan@samanvay.example',
  role: 'gate_staff',
  isActive: true,
};

const SAMPLE_DISPATCH = {
  id: 'dsp-1',
  dispatchNumber: 'DSP-2026-0001',
  poNumberSnapshot: 'PO-2026-0001',
  supplierNameSnapshot: 'Bharat Steel Works',
  vehicleNumber: 'MH12AB1234',
  driverName: 'Ramesh',
  driverPhone: '9876543210',
  invoiceNumber: 'INV-1001',
  totalPackages: 10,
  dispatchStatus: 'arrived_at_gate',
};

const SAMPLE_ARRIVALS = [
  {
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
    arrivalDateTime: '2026-03-08T08:00:00.000Z',
    arrivalStatus: 'arrived',
    status: 'arrived',
    verificationStatus: 'pending',
    expectedDispatch: {
      dispatchNumber: 'DSP-2026-0001',
      vehicleNumber: 'MH12XY9999',
      driverName: 'Mahesh',
      invoiceNumber: 'INV-1001',
    },
  },
  {
    id: 'ga-2',
    gateEntryNumber: 'GE-2026-0002',
    dispatchNumberSnapshot: 'DSP-2026-0002',
    poNumberSnapshot: 'PO-2026-0002',
    supplierNameSnapshot: 'Apex Metals',
    vehicleNumber: 'GJ01CD4567',
    arrivalTime: '2026-03-08T09:00:00.000Z',
    arrivalStatus: 'sent_to_warehouse',
    status: 'forwarded_to_warehouse',
    verificationStatus: 'verified',
  },
];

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

describe('Vehicle Gate Arrival Management UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gateArrivalService.list.mockResolvedValue({
      gateArrivals: SAMPLE_ARRIVALS,
      pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
    });
    dispatchService.list.mockImplementation(async ({ dispatchStatus }) => ({
      dispatches: dispatchStatus === 'arrived_at_gate' ? [SAMPLE_DISPATCH] : [],
      pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
    }));
  });

  it('renders real-count dashboard strip and applies arrivalStatus/date filters', async () => {
    renderAt('/gate-arrivals');
    await waitFor(() => {
      expect(screen.getByText('GE-2026-0001')).toBeInTheDocument();
    });

    expect(screen.getByText('Matching Arrivals')).toBeInTheDocument();
    expect(screen.getByText('Pending Check (Page)')).toBeInTheDocument();
    expect(screen.getByText('Verified (Page)')).toBeInTheDocument();
    expect(screen.getByText('Sent to Warehouse (Page)')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter by arrival status'), {
      target: { value: 'sent_to_warehouse' },
    });
    fireEvent.change(screen.getByLabelText('From date'), {
      target: { value: '2026-03-01' },
    });
    fireEvent.change(screen.getByLabelText('To date'), {
      target: { value: '2026-03-10' },
    });

    await waitFor(() => {
      expect(gateArrivalService.list).toHaveBeenLastCalledWith(
        expect.objectContaining({
          arrivalStatus: 'sent_to_warehouse',
          fromDate: '2026-03-01',
          toDate: '2026-03-10',
        })
      );
    });
  });

  it('registers a vehicle arrival with dispatch lookup preview and partial delivery toggle', async () => {
    gateArrivalService.createArrival.mockResolvedValueOnce({ id: 'ga-new' });
    gateArrivalService.getVerification.mockResolvedValueOnce({
      gateArrival: SAMPLE_ARRIVALS[0],
      verification: null,
    });

    renderAt('/gate-arrivals');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Log Gate Arrival' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Log Gate Arrival' }));

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /DSP-2026-0001/ })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Gate Entry Number/), {
      target: { value: 'ge-2026-0099' },
    });
    fireEvent.change(screen.getByLabelText(/Supplier Dispatch/), {
      target: { value: 'dsp-1' },
    });

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('PO-2026-0001')).toBeInTheDocument();
    expect(within(dialog).getByText('Expected Packages')).toBeInTheDocument();

    const partialCheckbox = within(dialog).getByLabelText(/Mark as partial delivery/i);
    expect(partialCheckbox).toBeChecked();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Register Arrival' }));

    await waitFor(() => {
      expect(gateArrivalService.createArrival).toHaveBeenCalledWith(
        expect.objectContaining({
          gateEntryNumber: 'GE-2026-0099',
          dispatch: 'dsp-1',
          vehicleNumber: 'MH12AB1234',
          isPartialDelivery: true,
        })
      );
    });
  });

  it('displays Expected Dispatch vs. Actual Arrival comparison on detail page', async () => {
    gateArrivalService.getVerification.mockResolvedValueOnce({
      gateArrival: SAMPLE_ARRIVALS[0],
      verification: null,
    });

    renderAt('/gate-arrivals/ga-1');
    await waitFor(() => {
      expect(screen.getByText('Expected Dispatch vs. Actual Arrival')).toBeInTheDocument();
    });

    expect(screen.getByText('MH12XY9999')).toBeInTheDocument();
    expect(screen.getAllByText('MH12AB1234').length).toBeGreaterThan(0);
    expect(screen.getByText('Mahesh')).toBeInTheDocument();
    expect(screen.getByText('INV-1001')).toBeInTheDocument();
  });
});
