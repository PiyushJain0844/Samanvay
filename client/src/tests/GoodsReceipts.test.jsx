import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { goodsReceiptService } from '../services/goodsReceiptService.js';
import { gateArrivalService } from '../services/gateArrivalService.js';
import { dispatchService } from '../services/dispatchService.js';
import { purchaseOrderService } from '../services/purchaseOrderService.js';

vi.mock('../services/authService.js', () => ({
  authService: {
    login: vi.fn(),
    fetchCurrentUser: vi.fn(),
    fetchPermissions: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock('../services/goodsReceiptService.js', () => ({
  goodsReceiptService: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    post: vi.fn(),
    getHistory: vi.fn(),
  },
}));

vi.mock('../services/gateArrivalService.js', () => ({
  gateArrivalService: {
    list: vi.fn(),
  },
}));

vi.mock('../services/dispatchService.js', () => ({
  dispatchService: {
    getById: vi.fn(),
  },
}));

vi.mock('../services/purchaseOrderService.js', () => ({
  purchaseOrderService: {
    getById: vi.fn(),
  },
}));

const WH_USER = {
  id: 'u-wh',
  fullName: 'Anita Rao',
  email: 'anita@samanvay.example',
  role: 'warehouse_staff',
  isActive: true,
};

const SAMPLE_GRN = {
  id: 'grn-1',
  grnNumber: 'GRN-2026-0001',
  gateArrival: 'ga-1',
  gateEntryNumberSnapshot: 'GE-2026-0001',
  dispatch: 'dsp-1',
  dispatchNumberSnapshot: 'DSP-2026-0001',
  purchaseOrder: 'po-1',
  poNumberSnapshot: 'PO-2026-0001',
  supplierNameSnapshot: 'Bharat Steel Works',
  receivedDate: '2026-03-08T10:00:00.000Z',
  receiptStatus: 'draft',
  items: [
    {
      material: 'mat-1',
      materialCodeSnapshot: 'MAT-STL-001',
      materialNameSnapshot: 'MS Steel Rod 12mm',
      orderedQuantity: 100,
      dispatchedQuantity: 60,
      previouslyReceivedQuantity: 0,
      currentReceivedQuantity: 50,
      acceptedQuantity: 45,
      rejectedQuantity: 3,
      damagedQuantity: 2,
      shortQuantity: 10,
      excessQuantity: 0,
      unitOfMeasurement: 'KG',
    },
  ],
  totals: {
    orderedQuantity: 100,
    dispatchedQuantity: 60,
    previouslyReceivedQuantity: 0,
    currentReceivedQuantity: 50,
    acceptedQuantity: 45,
    rejectedQuantity: 3,
    damagedQuantity: 2,
    shortQuantity: 10,
    excessQuantity: 0,
  },
};

function renderAt(path) {
  authService.fetchCurrentUser.mockResolvedValueOnce(WH_USER);
  authService.fetchPermissions.mockResolvedValueOnce({
    role: 'warehouse_staff',
    permissions: ['goods_receipts:read', 'goods_receipts:verify', 'goods_receipts:post'],
  });
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Goods Receipt Management UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    goodsReceiptService.list.mockResolvedValue({
      goodsReceipts: [SAMPLE_GRN],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    goodsReceiptService.getHistory.mockResolvedValue({
      history: [
        {
          action: 'GRN_CREATED',
          previousStatus: null,
          newStatus: 'draft',
          actorName: 'Anita Rao',
          actorRole: 'warehouse_staff',
          timestamp: '2026-03-08T10:00:00.000Z',
        },
      ],
    });
  });

  it('lists goods receipts showing physically received vs accepted distinction and BR-04 notice', async () => {
    renderAt('/goods-receipts');
    await waitFor(() => {
      expect(screen.getByText('GRN-2026-0001')).toBeInTheDocument();
    });
    expect(screen.getByText(/does not increase inventory/i)).toBeInTheDocument();
    expect(screen.getByText('50')).toBeInTheDocument();
    expect(screen.getAllByText('45').length).toBeGreaterThan(0);
  });

  it('prepares a GRN from a verified gate arrival and validates reconciliation before saving', async () => {
    gateArrivalService.list.mockResolvedValueOnce({
      gateArrivals: [
        {
          id: 'ga-1',
          gateEntryNumber: 'GE-2026-0001',
          vehicleNumber: 'MH12AB1234',
          poNumberSnapshot: 'PO-2026-0001',
          dispatch: 'dsp-1',
          purchaseOrder: 'po-1',
        },
      ],
    });
    dispatchService.getById.mockResolvedValueOnce({
      id: 'dsp-1',
      dispatchNumber: 'DSP-2026-0001',
      items: [
        {
          material: 'mat-1',
          materialCodeSnapshot: 'MAT-STL-001',
          materialNameSnapshot: 'MS Steel Rod 12mm',
          dispatchedQuantity: 60,
          unitOfMeasurement: 'KG',
        },
      ],
    });
    purchaseOrderService.getById.mockResolvedValueOnce({
      id: 'po-1',
      poNumber: 'PO-2026-0001',
      supplierNameSnapshot: 'Bharat Steel Works',
      items: [
        {
          material: 'mat-1',
          orderedQuantity: 100,
        },
      ],
    });
    goodsReceiptService.list.mockResolvedValueOnce({ goodsReceipts: [] });
    goodsReceiptService.create.mockResolvedValueOnce({ id: 'grn-1' });
    goodsReceiptService.getById.mockResolvedValueOnce(SAMPLE_GRN);

    renderAt('/goods-receipts/new');
    await waitFor(() => {
      expect(screen.getByLabelText(/Verified Gate Arrival/)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/GRN Number/), {
      target: { value: 'grn-2026-0001' },
    });
    fireEvent.change(screen.getByLabelText(/Verified Gate Arrival/), {
      target: { value: 'ga-1' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('Physically received MAT-STL-001')).toBeInTheDocument();
    });

    // Does not blindly pre-fill physically received with dispatched qty
    expect(screen.getByLabelText('Physically received MAT-STL-001').value).toBe('');

    fireEvent.change(screen.getByLabelText('Physically received MAT-STL-001'), {
      target: { value: '50' },
    });
    fireEvent.change(screen.getByLabelText('Accepted MAT-STL-001'), {
      target: { value: '45' },
    });
    fireEvent.change(screen.getByLabelText('Rejected MAT-STL-001'), {
      target: { value: '3' },
    });
    fireEvent.change(screen.getByLabelText('Damaged MAT-STL-001'), {
      target: { value: '2' },
    });

    expect(screen.getByText('Short: 10')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save Draft GRN' }));

    await waitFor(() => {
      expect(goodsReceiptService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          grnNumber: 'GRN-2026-0001',
          gateArrival: 'ga-1',
          items: [
            expect.objectContaining({
              material: 'mat-1',
              currentReceivedQuantity: 50,
              acceptedQuantity: 45,
              rejectedQuantity: 3,
              damagedQuantity: 2,
              shortQuantity: 10,
              excessQuantity: 0,
            }),
          ],
        })
      );
    });
  });

  it('posts a draft GRN through confirmation dialog on the detail page', async () => {
    goodsReceiptService.getById
      .mockResolvedValueOnce(SAMPLE_GRN)
      .mockResolvedValueOnce({ ...SAMPLE_GRN, receiptStatus: 'posted', postedAt: '2026-03-08T11:00:00.000Z' });
    goodsReceiptService.post.mockResolvedValueOnce({ ...SAMPLE_GRN, receiptStatus: 'posted' });

    renderAt('/goods-receipts/grn-1');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Post GRN' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Post GRN' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Post GRN' }));

    await waitFor(() => {
      expect(goodsReceiptService.post).toHaveBeenCalledWith('grn-1', {});
    });
  });
});
