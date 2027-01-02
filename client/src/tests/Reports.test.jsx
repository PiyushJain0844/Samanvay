import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AppRouteTree } from '../routes/AppRoutes.jsx';
import { authService } from '../services/authService.js';
import { reportService } from '../services/reportService.js';

vi.mock('../services/authService.js', () => ({
  authService: {
    login: vi.fn(),
    fetchCurrentUser: vi.fn(),
    fetchPermissions: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock('../services/reportService.js', () => ({
  reportService: {
    fetchReport: vi.fn(),
    downloadExport: vi.fn(),
  },
}));

function renderExports(role = 'admin') {
  const user = { id: `u-${role}`, fullName: `${role} User`, email: `${role}@samanvay.example`, role, isActive: true };
  authService.fetchCurrentUser.mockResolvedValueOnce(user);
  authService.fetchPermissions.mockResolvedValueOnce({ role, permissions: ['reports:procurement'] });
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/reports/exports']}>
        <AppRouteTree />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Reports & Export Center UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    reportService.fetchReport.mockResolvedValue({
      category: 'suppliers',
      title: 'Suppliers Report',
      columns: [
        { key: 'supplierCode', label: 'Code', type: 'text' },
        { key: 'companyName', label: 'Company Name', type: 'text' },
      ],
      summary: { totalRecords: 1 },
      rows: [{ supplierCode: 'SUP-001', companyName: 'Bharat Steel' }],
      pagination: { page: 1, limit: 15, total: 1, totalPages: 1 },
    });
    reportService.downloadExport.mockResolvedValue('samanvay_suppliers.csv');
  });

  it('previews report rows and triggers CSV, Excel, and PDF exports', async () => {
    renderExports('admin');
    await waitFor(() => {
      expect(screen.getByText('Bharat Steel')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() => {
      expect(reportService.downloadExport).toHaveBeenCalledWith('suppliers', 'csv', expect.any(Object));
    });

    fireEvent.click(screen.getByRole('button', { name: 'Export Excel' }));
    await waitFor(() => {
      expect(reportService.downloadExport).toHaveBeenCalledWith('suppliers', 'xlsx', expect.any(Object));
    });

    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
    await waitFor(() => {
      expect(reportService.downloadExport).toHaveBeenCalledWith('suppliers', 'pdf', expect.any(Object));
    });
  });
});
