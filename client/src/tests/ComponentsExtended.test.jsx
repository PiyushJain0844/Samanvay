import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  Breadcrumbs,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
} from '../components/ui/index.js';
import { AuthContext } from '../context/AuthContext.jsx';
import { MainLayout } from '../layouts/MainLayout.jsx';

vi.mock('../services/notificationService.js', () => ({
  NOTIFICATIONS_CHANGED_EVENT: 'samanvay:notifications-changed',
  emitNotificationsChanged: vi.fn(),
  resolveNotificationRoute: vi.fn(() => '/notifications'),
  notificationService: {
    list: vi.fn().mockResolvedValue({
      notifications: [],
      unreadCount: 0,
      pagination: { page: 1, limit: 6, total: 0, totalPages: 1 },
    }),
    getUnreadCount: vi.fn().mockResolvedValue({ unreadCount: 0 }),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
  },
}));

function renderShellWithRole({ role = 'admin', initialPath = '/dashboard', width = 1440, logout = vi.fn() }) {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
  window.dispatchEvent(new Event('resize'));

  const authValue = {
    user: {
      id: `u-${role}`,
      fullName: 'Vikram Deshmukh',
      email: 'vikram@samanvay.example',
      role,
    },
    permissions: [],
    isAuthenticated: true,
    loading: false,
    logout,
    hasRole: (...allowed) => allowed.includes(role),
  };

  return {
    logout,
    ...render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route element={<MainLayout />}>
              <Route path="/dashboard" element={<div>Dashboard Body</div>} />
              <Route path="/inventory" element={<div>Inventory Body</div>} />
              <Route path="/account" element={<div>Account Body</div>} />
              <Route path="/settings" element={<div>Settings Body</div>} />
            </Route>
            <Route path="/login" element={<div>Login Screen</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    ),
  };
}

describe('Extended UI Components, Navigation Shell, Topbar & Responsive Layout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Select with accessible label, placeholder, disabled option, selection & alert error', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <Select
        label="Material Category"
        required
        placeholder="Choose category"
        value=""
        onChange={onChange}
        options={[
          { value: 'raw_material', label: 'Raw Material' },
          { value: 'deprecated', label: 'Legacy', disabled: true },
        ]}
      />
    );

    const select = screen.getByLabelText(/Material Category/);
    expect(select).toBeRequired();
    expect(screen.getByRole('option', { name: 'Legacy' })).toBeDisabled();

    fireEvent.change(select, { target: { value: 'raw_material' } });
    expect(onChange).toHaveBeenCalledTimes(1);

    rerender(
      <Select
        label="Material Category"
        error="Category is required"
        options={[{ value: 'raw_material', label: 'Raw Material' }]}
      />
    );
    expect(screen.getByLabelText(/Material Category/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Category is required');
  });

  it('renders Textarea with hint linkage and accessible error announcement', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <Textarea label="Inspection Remarks" hint="Up to 500 characters" onChange={onChange} />
    );

    const area = screen.getByLabelText('Inspection Remarks');
    expect(screen.getByText('Up to 500 characters')).toBeInTheDocument();
    fireEvent.change(area, { target: { value: 'Packaging verified intact' } });
    expect(onChange).toHaveBeenCalledTimes(1);

    rerender(<Textarea label="Inspection Remarks" error="Remarks required on rejection" />);
    expect(screen.getByLabelText('Inspection Remarks')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Remarks required on rejection');
  });

  it('renders semantic Table structure, numeric cells, Card composition & Breadcrumbs', () => {
    render(
      <MemoryRouter>
        <Breadcrumbs
          items={[
            { label: 'Samanvay', to: '/dashboard' },
            { label: 'Inventory', to: '/inventory' },
            { label: 'Stock Balances' },
          ]}
        />
        <Card>
          <CardHeader>
            <CardTitle>Available Inventory</CardTitle>
            <CardDescription>Verified stock balances</CardDescription>
          </CardHeader>
          <CardContent>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Material</TableHeaderCell>
                    <TableHeaderCell align="right">Available Qty</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <TableRow interactive>
                    <TableCell>MS Rod 12mm</TableCell>
                    <TableCell align="right" numeric>
                      450 KG
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
          <CardFooter>Footer Actions</CardFooter>
        </Card>
      </MemoryRouter>
    );

    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
    expect(screen.getByText('Stock Balances')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Available Inventory')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Material' })).toHaveAttribute('scope', 'col');
    expect(screen.getByRole('cell', { name: '450 KG' })).toHaveClass('tabular-nums');
    expect(screen.getByText('Footer Actions')).toBeInTheDocument();
  });

  it('prevents accidental action when ConfirmDialog Cancel button is clicked', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        open
        onClose={onClose}
        onConfirm={onConfirm}
        tone="warning"
        title="Deactivate Supplier?"
        message="Inactive suppliers cannot receive new purchase orders."
        confirmLabel="Deactivate"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('supports desktop Sidebar collapse/expand and mobile drawer navigation auto-close', async () => {
    renderShellWithRole({ role: 'admin', initialPath: '/dashboard', width: 1440 });

    const collapseBtn = screen.getByRole('button', { name: 'Collapse sidebar' });
    fireEvent.click(collapseBtn);
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeInTheDocument();

    // Mobile drawer opens on menu click, closes automatically when navigating to Inventory
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const drawer = screen.getByRole('dialog', { name: 'Navigation menu' });
    expect(drawer).toBeInTheDocument();
    const closeBtn = screen.getByRole('button', { name: 'Close navigation menu' });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.click(screen.getAllByRole('link', { name: 'Inventory' }).pop());
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Navigation menu' })).not.toBeInTheDocument();
    });
    expect(screen.getByText('Inventory Body')).toBeInTheDocument();
  });

  it('renders Topbar user menu with role-gated Settings link and logout navigation', async () => {
    // Admin sees Settings inside account dropdown
    const logoutSpy = vi.fn().mockResolvedValueOnce(undefined);
    const { unmount } = renderShellWithRole({ role: 'admin', logout: logoutSpy });

    fireEvent.click(screen.getByLabelText('Account menu'));
    expect(screen.getByText('vikram@samanvay.example')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Account & Password/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Settings/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('menuitem', { name: /Sign Out/i }));
    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText('Login Screen')).toBeInTheDocument();
    unmount();

    // Gate staff does NOT see Settings inside account dropdown
    renderShellWithRole({ role: 'gate_staff' });
    fireEvent.click(screen.getByLabelText('Account menu'));
    expect(screen.getByRole('menuitem', { name: /Account & Password/i })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Settings/i })).not.toBeInTheDocument();
  });
});
