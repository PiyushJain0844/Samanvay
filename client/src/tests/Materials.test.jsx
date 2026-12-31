import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { materialService } from '../services/materialService.js';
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

vi.mock('../services/materialService.js', () => ({
  materialService: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateStatus: vi.fn(),
  },
}));

vi.mock('../services/supplierService.js', () => ({
  supplierService: {
    list: vi.fn(),
  },
}));

const SAMPLE_MATERIAL = {
  id: 'mat-1',
  materialCode: 'RM-STEEL-12',
  materialName: 'Mild Steel Rod 12mm',
  description: 'High-strength reinforcement bar',
  category: 'raw_material',
  subCategory: 'Steel',
  unitOfMeasurement: 'KG',
  specifications: [{ key: 'Grade', value: 'Fe500D' }],
  minimumStockLevel: 100,
  reorderLevel: 250,
  standardUnitPrice: 68.5,
  preferredSupplier: {
    id: 'sup-1',
    supplierCode: 'SUP-001',
    companyName: 'Bharat Steel Works',
    status: 'active',
  },
  alternativeSuppliers: [],
  status: 'active',
};

const PM_USER = {
  id: 'u-pm',
  fullName: 'Meera Joshi',
  email: 'meera@samanvay.example',
  role: 'purchase_manager',
  isActive: true,
};

const PROD_USER = {
  id: 'u-prod',
  fullName: 'Sonia Verma',
  email: 'sonia@samanvay.example',
  role: 'production_manager',
  isActive: true,
};

function renderAt(path, user = PM_USER) {
  authService.fetchCurrentUser.mockResolvedValueOnce(user);
  authService.fetchPermissions.mockResolvedValueOnce({
    role: user.role,
    permissions:
      user.role === 'purchase_manager'
        ? ['materials:read', 'materials:manage', 'suppliers:read']
        : ['materials:read'],
  });

  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Material Master UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supplierService.list.mockResolvedValue({
      suppliers: [
        { id: 'sup-1', supplierCode: 'SUP-001', companyName: 'Bharat Steel Works', status: 'active' },
      ],
      pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });
    materialService.list.mockResolvedValue({
      materials: [SAMPLE_MATERIAL],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    materialService.getById.mockResolvedValue(SAMPLE_MATERIAL);
  });

  it('lists materials, opens dedicated detail page with specifications & reference threshold note', async () => {
    renderAt('/materials', PM_USER);
    await waitFor(() => {
      expect(screen.getByText('Mild Steel Rod 12mm')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('link', { name: 'Mild Steel Rod 12mm' }));
    await waitFor(() => {
      expect(screen.getByText('Fe500D')).toBeInTheDocument();
    });
    expect(screen.getByText(/reference thresholds only/i)).toBeInTheDocument();
    expect(screen.getByText('Bharat Steel Works')).toBeInTheDocument();
  });

  it('creates a new material with dynamic specification row', async () => {
    materialService.create.mockResolvedValueOnce({
      ...SAMPLE_MATERIAL,
      id: 'mat-2',
      materialCode: 'CP-BOLT-M8',
      materialName: 'Hex Bolt M8',
    });

    renderAt('/materials', PM_USER);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add Material' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Add Material' }));
    fireEvent.change(screen.getByLabelText(/Material Code/), { target: { value: 'CP-BOLT-M8' } });
    fireEvent.change(screen.getByLabelText(/Material Name/), { target: { value: 'Hex Bolt M8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Specification' }));
    fireEvent.change(screen.getByLabelText('Specification key 1'), { target: { value: 'Material' } });
    fireEvent.change(screen.getByLabelText('Specification value 1'), { target: { value: 'SS304' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Material' }));

    await waitFor(() => {
      expect(materialService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          materialCode: 'CP-BOLT-M8',
          materialName: 'Hex Bolt M8',
          specifications: [{ key: 'Material', value: 'SS304' }],
        })
      );
    });
  });

  it('deactivates material through ConfirmDialog', async () => {
    materialService.updateStatus.mockResolvedValueOnce({ ...SAMPLE_MATERIAL, status: 'inactive' });

    renderAt('/materials', PM_USER);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Deactivate Mild Steel Rod 12mm' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Deactivate Mild Steel Rod 12mm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));

    await waitFor(() => {
      expect(materialService.updateStatus).toHaveBeenCalledWith('mat-1', 'inactive');
    });
  });

  it('hides management actions for read-only production_manager', async () => {
    renderAt('/materials', PROD_USER);
    await waitFor(() => {
      expect(screen.getByText('Mild Steel Rod 12mm')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: 'Add Material' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Mild Steel Rod 12mm' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Deactivate Mild Steel Rod 12mm' })
    ).not.toBeInTheDocument();
  });
});
