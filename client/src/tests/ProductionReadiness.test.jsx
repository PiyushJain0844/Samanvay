import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { productionService } from '../services/productionService.js';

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
    getReadinessDashboard: vi.fn(),
    recalculateReadiness: vi.fn(),
  },
}));

const PM_USER = {
  id: 'u-pm',
  fullName: 'Meera Nair',
  email: 'meera@samanvay.example',
  role: 'production_manager',
  isActive: true,
};

const SAMPLE_EVAL = {
  requirementId: 'pr-1',
  requirementNumber: 'PR-2026-0001',
  productionOrderNumber: 'PRO-2026-0001',
  productName: 'Gearbox Housing',
  priority: 'high',
  plannedStartDate: '2026-03-15T00:00:00.000Z',
  readinessStatus: 'partially_ready',
  readinessPercentage: 50,
  totalMaterials: 2,
  readyMaterialsCount: 1,
  shortageMaterialsCount: 1,
  lastCalculatedAt: '2026-03-08T10:00:00.000Z',
  materials: [
    {
      material: 'mat-1',
      materialCodeSnapshot: 'MAT-A',
      materialNameSnapshot: 'Steel Plate',
      unitOfMeasurement: 'KG',
      remainingRequiredQuantity: 50,
      ownReservedQuantity: 20,
      allocatedAvailableQuantity: 30,
      shortageQuantity: 0,
      readinessStatus: 'ready',
    },
    {
      material: 'mat-2',
      materialCodeSnapshot: 'MAT-B',
      materialNameSnapshot: 'Bearing Set',
      unitOfMeasurement: 'PCS',
      remainingRequiredQuantity: 40,
      ownReservedQuantity: 0,
      allocatedAvailableQuantity: 0,
      shortageQuantity: 40,
      readinessStatus: 'shortage',
    },
  ],
};

function renderAt(path) {
  authService.fetchCurrentUser.mockResolvedValueOnce(PM_USER);
  authService.fetchPermissions.mockResolvedValueOnce({
    role: 'production_manager',
    permissions: ['production:read', 'readiness:read', 'readiness:evaluate'],
  });
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Production Readiness Dashboard UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    productionService.getReadinessDashboard.mockResolvedValue({
      summary: {
        totalRequirements: 1,
        readyCount: 0,
        partiallyReadyCount: 1,
        notReadyCount: 0,
        totalShortageLines: 1,
      },
      calculatedAt: '2026-03-08T10:00:00.000Z',
      requirements: [SAMPLE_EVAL],
    });
  });

  it('displays readiness summary, breakdown modal, and triggers recalculation', async () => {
    productionService.recalculateReadiness.mockResolvedValueOnce(SAMPLE_EVAL);

    renderAt('/production/readiness');
    await waitFor(() => {
      expect(screen.getByText('PR-2026-0001')).toBeInTheDocument();
    });
    expect(screen.getByText(/zero double-counting/i)).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Inspect readiness PR-2026-0001' }));
    expect(screen.getByText('MAT-A')).toBeInTheDocument();
    expect(screen.getByText('MAT-B')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Recalculate Now' }));
    await waitFor(() => {
      expect(productionService.recalculateReadiness).toHaveBeenCalledWith('pr-1');
    });
  });
});
