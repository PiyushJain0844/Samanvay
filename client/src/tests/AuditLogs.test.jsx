import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuditLogsPage } from '../pages/audit/AuditLogsPage.jsx';
import { auditLogService } from '../services/auditLogService.js';

vi.mock('../services/auditLogService.js', () => ({
  auditLogService: {
    list: vi.fn(),
    getById: vi.fn(),
  },
}));

const SAMPLE_AUDIT_LOGS = [
  {
    id: 'aud-1',
    eventType: 'procurement',
    module: 'purchase_orders',
    action: 'PO_APPROVED',
    performedBy: 'u-pm',
    userRole: 'plant_manager',
    actorName: 'Rajeshwari Kulkarni',
    actorEmail: 'rajeshwari@samanvay.example',
    entityType: 'PurchaseOrder',
    entityId: 'po-700',
    entityReference: 'PO-2026-700',
    previousValues: { status: 'pending_approval' },
    newValues: { status: 'approved' },
    description: 'Purchase Order PO-2026-700 approved.',
    ipAddress: '10.20.1.5',
    userAgent: 'Mozilla/5.0',
    timestamp: '2026-03-08T12:15:00.000Z',
  },
];

describe('Audit Logs UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders audit entries, applies filters, and displays previous vs new diff modal', async () => {
    auditLogService.list.mockResolvedValue({
      auditLogs: SAMPLE_AUDIT_LOGS,
      pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
    });

    render(
      <MemoryRouter>
        <AuditLogsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('PO-2026-700')).toBeInTheDocument();
    expect(screen.getByText('Rajeshwari Kulkarni')).toBeInTheDocument();
    expect(screen.getByText('PO_APPROVED')).toBeInTheDocument();

    // Open diff detail modal
    fireEvent.click(screen.getByRole('button', { name: /Inspect/i }));
    expect(await screen.findByText('Audit Event: PO_APPROVED')).toBeInTheDocument();
    expect(screen.getByText('pending_approval')).toBeInTheDocument();
    expect(screen.getByText('approved')).toBeInTheDocument();
    expect(screen.getByText('10.20.1.5')).toBeInTheDocument();

    // Filter by module
    fireEvent.change(screen.getByLabelText('Filter by module'), {
      target: { value: 'inventory' },
    });

    await waitFor(() => {
      expect(auditLogService.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ module: 'inventory' })
      );
    });
  });

  it('renders empty state when no audit logs match filters', async () => {
    auditLogService.list.mockResolvedValueOnce({
      auditLogs: [],
      pagination: { page: 1, limit: 25, total: 0, totalPages: 1 },
    });

    render(
      <MemoryRouter>
        <AuditLogsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('No audit events found')).toBeInTheDocument();
  });
});
