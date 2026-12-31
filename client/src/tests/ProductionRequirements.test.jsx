import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { productionService } from '../services/productionService.js';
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

vi.mock('../services/productionService.js', () => ({
  productionService: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    submit: vi.fn(),
    approve: vi.fn(),
    getHistory: vi.fn(),
  },
}));

vi.mock('../services/materialService.js', () => ({
  materialService: {
    list: vi.fn(),
  },
}));

const SAMPLE_REQ = {
  id: 'pr-1',
  requirementNumber: 'PR-2026-0001',
  productionOrderNumber: 'PRO-2026-0001',
  productName: 'Industrial Gearbox Housing',
  productionLine: 'Line A',
  plannedStartDate: '2026-03-15T00:00:00.000Z',
  plannedEndDate: '2026-03-20T00:00:00.000Z',
  plannedProductionQuantity: 25,
  status: 'draft',
  priority: 'high',
  materialRequirements: [
    {
      material: 'mat-1',
      materialCodeSnapshot: 'MAT-STL-001',
      materialNameSnapshot: 'MS Steel Rod',
      requiredQuantity: 100,
      unitOfMeasurement: 'KG',
      reservedQuantity: 0,
      consumedQuantity: 0,
      shortageQuantity: 0,
    },
  ],
};

function renderAs(path, role) {
  const user = { id: `u-${role}`, fullName: `${role} User`, email: `${role}@samanvay.example`, role, isActive: true };
  authService.fetchCurrentUser.mockResolvedValueOnce(user);
  authService.fetchPermissions.mockResolvedValueOnce({ role, permissions: ['production:read', 'production:manage'] });
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Production Requirements UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    productionService.list.mockResolvedValue({
      requirements: [SAMPLE_REQ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    productionService.getHistory.mockResolvedValue({
      history: [
        {
          action: 'REQUIREMENT_CREATED',
          newStatus: 'draft',
          actorName: 'Meera Nair',
          actorRole: 'production_manager',
          timestamp: '2026-03-08T10:00:00.000Z',
        },
      ],
    });
  });

  it('lists production requirements and creates a requirement with dynamic material rows', async () => {
    materialService.list.mockResolvedValueOnce({
      materials: [{ id: 'mat-1', materialCode: 'MAT-STL-001', materialName: 'MS Steel Rod', unitOfMeasurement: 'KG' }],
    });
    productionService.create.mockResolvedValueOnce({ id: 'pr-1' });
    productionService.getById.mockResolvedValueOnce(SAMPLE_REQ);

    const { unmount } = renderAs('/production', 'production_manager');
    await waitFor(() => {
      expect(screen.getByText('PR-2026-0001')).toBeInTheDocument();
    });
    expect(screen.getByText(/never create inventory/i)).toBeInTheDocument();
    unmount();

    renderAs('/production/new', 'production_manager');
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /MAT-STL-001/ })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Requirement Number/), { target: { value: 'pr-2026-0001' } });
    fireEvent.change(screen.getByLabelText(/Production Order Number/), { target: { value: 'pro-2026-0001' } });
    fireEvent.change(screen.getByLabelText(/Product Name/), { target: { value: 'Industrial Gearbox Housing' } });
    fireEvent.change(screen.getByLabelText(/Planned Quantity/), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText(/Material 1/), { target: { value: 'mat-1' } });
    fireEvent.change(screen.getByLabelText(/Required Qty 1/), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Draft Requirement' }));

    await waitFor(() => {
      expect(productionService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          requirementNumber: 'PR-2026-0001',
          plannedProductionQuantity: 25,
          materialRequirements: [expect.objectContaining({ material: 'mat-1', requiredQuantity: 100 })],
        })
      );
    });
  });

  it('submits draft requirement and lets plant_manager approve submitted requirement', async () => {
    productionService.getById
      .mockResolvedValueOnce(SAMPLE_REQ)
      .mockResolvedValueOnce({ ...SAMPLE_REQ, status: 'submitted' });
    productionService.submit.mockResolvedValueOnce({});

    const { unmount } = renderAs('/production/pr-1', 'production_manager');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Submit for Approval' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit for Approval' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Submit for Approval' }));
    await waitFor(() => {
      expect(productionService.submit).toHaveBeenCalledWith('pr-1');
    });
    unmount();

    productionService.getById
      .mockResolvedValueOnce({ ...SAMPLE_REQ, status: 'submitted' })
      .mockResolvedValueOnce({ ...SAMPLE_REQ, status: 'approved' });
    productionService.approve.mockResolvedValueOnce({});

    renderAs('/production/pr-1', 'plant_manager');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Approve Requirement' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Approve Requirement' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve Requirement' }));
    await waitFor(() => {
      expect(productionService.approve).toHaveBeenCalledWith('pr-1');
    });
  });
});
