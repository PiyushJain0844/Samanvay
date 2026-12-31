import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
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

vi.mock('../services/supplierService.js', () => ({
  supplierService: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateStatus: vi.fn(),
  },
}));

const SAMPLE_SUPPLIER = {
  id: 'sup-1',
  supplierCode: 'SUP-001',
  companyName: 'Bharat Steel Works',
  contactPerson: 'Rajesh Sharma',
  email: 'sales@bharatsteel.example',
  phoneNumber: '+91 9876543210',
  city: 'Pune',
  state: 'Maharashtra',
  country: 'India',
  taxIdentificationNumber: '27ABCDE1234F1Z5',
  paymentTerms: 'Net 30',
  supplierCategory: 'raw_material',
  materialCategories: ['Steel Rods'],
  status: 'active',
};

const PM_USER = {
  id: 'u-pm',
  fullName: 'Meera Joshi',
  email: 'meera@samanvay.example',
  role: 'purchase_manager',
  isActive: true,
};

const GATE_USER = {
  id: 'u-gate',
  fullName: 'Karan Patel',
  email: 'karan@samanvay.example',
  role: 'gate_staff',
  isActive: true,
};

function renderSuppliersPage(user = PM_USER) {
  authService.fetchCurrentUser.mockResolvedValueOnce(user);
  authService.fetchPermissions.mockResolvedValueOnce({
    role: user.role,
    permissions:
      user.role === 'purchase_manager'
        ? ['suppliers:read', 'suppliers:manage']
        : ['suppliers:read'],
  });

  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/suppliers']}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('SuppliersPage UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supplierService.list.mockResolvedValue({
      suppliers: [SAMPLE_SUPPLIER],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
  });

  it('lists suppliers, opens detail modal, and deactivates with confirmation', async () => {
    supplierService.updateStatus.mockResolvedValueOnce({
      ...SAMPLE_SUPPLIER,
      status: 'inactive',
    });

    renderSuppliersPage(PM_USER);
    await waitFor(() => {
      expect(screen.getByText('Bharat Steel Works')).toBeInTheDocument();
    });

    // View details
    fireEvent.click(screen.getByRole('button', { name: 'View Bharat Steel Works' }));
    expect(screen.getByText('Net 30')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    // Deactivate via confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate Bharat Steel Works' }));
    expect(screen.getByText('Deactivate Supplier?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));

    await waitFor(() => {
      expect(supplierService.updateStatus).toHaveBeenCalledWith('sup-1', 'inactive');
    });
  });

  it('allows purchase_manager to create a new supplier via modal form', async () => {
    supplierService.create.mockResolvedValueOnce({
      ...SAMPLE_SUPPLIER,
      id: 'sup-2',
      supplierCode: 'SUP-002',
      companyName: 'Apex Alloys',
    });

    renderSuppliersPage(PM_USER);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add Supplier' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Add Supplier' }));
    fireEvent.change(screen.getByLabelText(/Supplier Code/), { target: { value: 'SUP-002' } });
    fireEvent.change(screen.getByLabelText(/Company Name/), { target: { value: 'Apex Alloys' } });
    fireEvent.change(screen.getByLabelText(/Contact Person/), { target: { value: 'Anita Rao' } });
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'anita@apex.example' } });
    fireEvent.change(screen.getByLabelText(/^Phone Number/), { target: { value: '+91 9822011223' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Supplier' }));

    await waitFor(() => {
      expect(supplierService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          supplierCode: 'SUP-002',
          companyName: 'Apex Alloys',
          email: 'anita@apex.example',
        })
      );
    });
  });

  it('hides Add, Edit, and Deactivate controls for read-only gate_staff', async () => {
    renderSuppliersPage(GATE_USER);
    await waitFor(() => {
      expect(screen.getByText('Bharat Steel Works')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: 'Add Supplier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Bharat Steel Works' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Deactivate Bharat Steel Works' })
    ).not.toBeInTheDocument();
  });

  it('shows empty state and error retry state cleanly', async () => {
    supplierService.list.mockRejectedValueOnce({
      response: { status: 500, data: { message: 'Database unavailable' } },
    });

    renderSuppliersPage(PM_USER);
    await waitFor(() => {
      expect(screen.getByText('Unable to load suppliers')).toBeInTheDocument();
    });

    supplierService.list.mockResolvedValueOnce({
      suppliers: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.getByText('No suppliers registered yet')).toBeInTheDocument();
    });
  });
});
