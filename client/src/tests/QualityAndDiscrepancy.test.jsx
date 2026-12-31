import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { qualityInspectionService, discrepancyService } from '../services/qualityService.js';
import { goodsReceiptService } from '../services/goodsReceiptService.js';

vi.mock('../services/authService.js', () => ({
  authService: {
    login: vi.fn(),
    fetchCurrentUser: vi.fn(),
    fetchPermissions: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock('../services/qualityService.js', () => ({
  qualityInspectionService: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  discrepancyService: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    resolve: vi.fn(),
  },
}));

vi.mock('../services/goodsReceiptService.js', () => ({
  goodsReceiptService: {
    list: vi.fn(),
  },
}));

const WH_USER = {
  id: 'u-wh',
  fullName: 'Anita Rao',
  email: 'anita@samanvay.example',
  role: 'warehouse_staff',
  isActive: true,
};

function renderAt(path) {
  authService.fetchCurrentUser.mockResolvedValueOnce(WH_USER);
  authService.fetchPermissions.mockResolvedValueOnce({
    role: 'warehouse_staff',
    permissions: ['goods_receipts:read', 'goods_receipts:verify', 'discrepancies:read', 'discrepancies:manage'],
  });
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Quality Inspection & Discrepancy UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    goodsReceiptService.list.mockResolvedValue({ goodsReceipts: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 1 } });
  });

  it('renders quality inspections dashboard with non-posting notice', async () => {
    qualityInspectionService.list.mockResolvedValueOnce({
      inspections: [
        {
          id: 'qi-1',
          inspectionNumber: 'QI-2026-0001',
          grnNumberSnapshot: 'GRN-2026-0001',
          materialCodeSnapshot: 'MAT-STL-001',
          materialNameSnapshot: 'MS Steel Rod',
          unitOfMeasurement: 'KG',
          receivedQuantitySnapshot: 50,
          inspectedQuantity: 50,
          acceptedQuantity: 42,
          rejectedQuantity: 5,
          damagedQuantity: 3,
          inspectionType: 'incoming',
          inspectionResult: 'partially_passed',
          inspectionDate: '2026-03-08T12:00:00.000Z',
        },
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    renderAt('/goods-receipts/quality');
    await waitFor(() => {
      expect(screen.getByText('QI-2026-0001')).toBeInTheDocument();
    });
    expect(screen.getByText(/never independently post inventory/i)).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
  });

  it('lists discrepancies and resolves an open discrepancy preserving original report', async () => {
    const sample = {
      id: 'd-1',
      discrepancyNumber: 'DSC-2026-0001',
      discrepancyType: 'damaged_material',
      supplierNameSnapshot: 'Bharat Steel Works',
      poNumberSnapshot: 'PO-2026-0001',
      materialCodeSnapshot: 'MAT-STL-001',
      unitOfMeasurement: 'KG',
      expectedQuantity: 50,
      actualQuantity: 47,
      affectedQuantity: 3,
      severity: 'high',
      description: 'Three bundles bent during unloading',
      resolutionStatus: 'open',
      resolutionRemarks: '',
      createdAt: '2026-03-08T12:00:00.000Z',
    };

    discrepancyService.list.mockResolvedValue({
      discrepancies: [sample],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    discrepancyService.resolve.mockResolvedValueOnce({
      ...sample,
      resolutionStatus: 'resolved',
      resolutionRemarks: 'Credit note issued',
    });

    renderAt('/goods-receipts/discrepancies');
    await waitFor(() => {
      expect(screen.getByText('DSC-2026-0001')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'View discrepancy DSC-2026-0001' }));
    expect(screen.getByText('Three bundles bent during unloading')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Resolution Remarks/), {
      target: { value: 'Credit note issued' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Resolve Discrepancy' }));

    await waitFor(() => {
      expect(discrepancyService.resolve).toHaveBeenCalledWith('d-1', 'Credit note issued');
    });
  });
});
