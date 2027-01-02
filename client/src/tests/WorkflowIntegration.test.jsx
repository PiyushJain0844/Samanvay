import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DispatchDetailPage } from '../pages/dispatches/DispatchDetailPage.jsx';
import { GateArrivalDetailPage } from '../pages/gateArrivals/GateArrivalDetailPage.jsx';
import { GoodsReceiptDetailPage } from '../pages/goodsReceipts/GoodsReceiptDetailPage.jsx';
import { ProductionRequirementDetailPage } from '../pages/production/ProductionRequirementDetailPage.jsx';
import { dispatchService } from '../services/dispatchService.js';
import { gateArrivalService } from '../services/gateArrivalService.js';
import { goodsReceiptService } from '../services/goodsReceiptService.js';
import { productionService } from '../services/productionService.js';

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    user: { id: 'u-1', role: 'admin', fullName: 'Vikram Admin' },
    hasRole: () => true,
  }),
}));

vi.mock('../services/dispatchService.js', () => ({
  dispatchService: {
    getById: vi.fn(),
    getHistory: vi.fn(),
  },
}));

vi.mock('../services/gateArrivalService.js', () => ({
  gateArrivalService: {
    getById: vi.fn(),
    getHistory: vi.fn(),
    getVerification: vi.fn(),
  },
}));

vi.mock('../services/goodsReceiptService.js', () => ({
  goodsReceiptService: {
    getById: vi.fn(),
    getHistory: vi.fn(),
  },
}));

vi.mock('../services/productionService.js', () => ({
  productionService: {
    getById: vi.fn(),
    getHistory: vi.fn(),
  },
}));

describe('Cross-Module Workflow Navigation & Stepper Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('links Dispatch detail cleanly to its Purchase Order and Gate Arrivals with progress stepper', async () => {
    dispatchService.getById.mockResolvedValueOnce({
      id: 'dsp-1',
      dispatchNumber: 'DSP-001',
      purchaseOrder: 'po-1',
      poNumberSnapshot: 'PO-2026-001',
      supplierNameSnapshot: 'Bharat Steel',
      supplierCodeSnapshot: 'SUP-01',
      vehicleNumber: 'MH12AB1234',
      dispatchStatus: 'in_transit',
      items: [],
    });
    dispatchService.getHistory.mockResolvedValueOnce({ history: [] });

    render(
      <MemoryRouter initialEntries={['/dispatches/dsp-1']}>
        <Routes>
          <Route path="/dispatches/:id" element={<DispatchDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: 'DSP-001' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View PO PO-2026-001/i })).toHaveAttribute(
      'href',
      '/purchase-orders/po-1'
    );
    expect(screen.getByRole('link', { name: 'PO-2026-001' })).toHaveAttribute(
      'href',
      '/purchase-orders/po-1'
    );
    expect(screen.getByRole('list', { name: 'Workflow progress' })).toBeInTheDocument();
  });

  it('links Forwarded Gate Arrival directly to Prepare Goods Receipt, Dispatch, and PO', async () => {
    gateArrivalService.getVerification.mockResolvedValueOnce({
      gateArrival: {
        id: 'ga-1',
        gateEntryNumber: 'GE-001',
        dispatch: 'dsp-1',
        dispatchNumberSnapshot: 'DSP-001',
        purchaseOrder: 'po-1',
        poNumberSnapshot: 'PO-2026-001',
        supplierNameSnapshot: 'Bharat Steel',
        vehicleNumber: 'MH12AB1234',
        status: 'forwarded_to_warehouse',
        arrivalStatus: 'sent_to_warehouse',
        verificationStatus: 'verified',
      },
      verification: null,
    });

    render(
      <MemoryRouter initialEntries={['/gate-arrivals/ga-1']}>
        <Routes>
          <Route path="/gate-arrivals/:id" element={<GateArrivalDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Gate Entry GE-001')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Prepare Goods Receipt/i })).toHaveAttribute(
      'href',
      '/goods-receipts/new'
    );
    expect(screen.getByRole('link', { name: 'DSP-001' })).toHaveAttribute(
      'href',
      '/dispatches/dsp-1'
    );
    expect(screen.getByRole('link', { name: 'PO-2026-001' })).toHaveAttribute(
      'href',
      '/purchase-orders/po-1'
    );
  });

  it('links posted Goods Receipt to Quality Inspections and Inventory alongside GRN stepper', async () => {
    goodsReceiptService.getById.mockResolvedValueOnce({
      id: 'grn-1',
      grnNumber: 'GRN-001',
      gateArrival: 'ga-1',
      gateEntryNumberSnapshot: 'GE-001',
      dispatch: 'dsp-1',
      dispatchNumberSnapshot: 'DSP-001',
      purchaseOrder: 'po-1',
      poNumberSnapshot: 'PO-2026-001',
      supplierNameSnapshot: 'Bharat Steel',
      receiptStatus: 'posted',
      items: [],
      totals: { acceptedQuantity: 80, rejectedQuantity: 10, damagedQuantity: 5 },
    });
    goodsReceiptService.getHistory.mockResolvedValueOnce({ history: [] });

    render(
      <MemoryRouter initialEntries={['/goods-receipts/grn-1']}>
        <Routes>
          <Route path="/goods-receipts/:id" element={<GoodsReceiptDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('GRN GRN-001')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View Inventory/i })).toHaveAttribute(
      'href',
      '/inventory'
    );
    expect(screen.getByRole('link', { name: /Quality Inspections/i })).toHaveAttribute(
      'href',
      '/goods-receipts/quality'
    );
  });

  it('links Production Requirement cleanly to Readiness, Shortages, and Reservations', async () => {
    productionService.getById.mockResolvedValueOnce({
      id: 'pr-1',
      requirementNumber: 'PR-001',
      productionOrderNumber: 'ORD-100',
      productName: 'Industrial Valve',
      plannedProductionQuantity: 50,
      status: 'material_pending',
      priority: 'high',
      materialRequirements: [],
    });
    productionService.getHistory.mockResolvedValueOnce({ history: [] });

    render(
      <MemoryRouter initialEntries={['/production/pr-1']}>
        <Routes>
          <Route path="/production/:id" element={<ProductionRequirementDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Requirement PR-001')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Readiness$/i })).toHaveAttribute(
      'href',
      '/production/readiness'
    );
    expect(screen.getByRole('link', { name: /^Shortages$/i })).toHaveAttribute(
      'href',
      '/production/shortages'
    );
    expect(screen.getByRole('link', { name: /^Reservations$/i })).toHaveAttribute(
      'href',
      '/inventory/reservations'
    );
  });
});
