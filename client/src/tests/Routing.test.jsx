import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect } from 'vitest';
import { AppRouteTree } from '../routes/AppRoutes.jsx';

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouteTree />
    </MemoryRouter>
  );
}

describe('Samanvay routing architecture', () => {
  it('renders public auth routes (/login and /forgot-password)', () => {
    const { unmount } = renderAt('/login');
    expect(screen.getByRole('heading', { name: 'Sign in to Samanvay' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toBeInTheDocument();
    unmount();

    renderAt('/forgot-password');
    expect(screen.getByRole('heading', { name: 'Password recovery' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Sign In' })).toBeInTheDocument();
  });

  it('redirects / to /dashboard', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
  });

  it('redirects legacy /production-readiness to nested /production/readiness', () => {
    renderAt('/production-readiness');
    expect(screen.getByRole('heading', { name: 'Production – Readiness' })).toBeInTheDocument();
  });

  it.each([
    ['/suppliers', 'Suppliers'],
    ['/materials', 'Materials'],
    ['/purchase-orders', 'Purchase Orders'],
    ['/dispatches', 'Dispatches'],
    ['/gate-arrivals', 'Gate Arrivals'],
    ['/goods-receipts', 'Goods Receipts'],
    ['/inventory', 'Inventory'],
    ['/inventory/ledger', 'Inventory – Stock Ledger'],
    ['/inventory/adjustments', 'Inventory – Adjustments'],
    ['/production', 'Production'],
    ['/production/readiness', 'Production – Readiness'],
    ['/production/shortages', 'Production – Shortages'],
    ['/reports', 'Reports'],
    ['/notifications', 'Notifications'],
    ['/users', 'User Management'],
    ['/audit-logs', 'Audit Logs'],
    ['/settings', 'Settings'],
  ])('loads route %s with heading %s', (path, heading) => {
    renderAt(path);
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
  });

  it('keeps parent sidebar link active when navigating nested tabs', () => {
    renderAt('/production');
    const prodLink = screen.getAllByRole('link', { name: 'Production' })[0];
    expect(prodLink).toHaveAttribute('aria-current', 'page');

    fireEvent.click(screen.getByRole('link', { name: 'Shortages' }));
    expect(screen.getByRole('heading', { name: 'Production – Shortages' })).toBeInTheDocument();
    expect(prodLink).toHaveAttribute('aria-current', 'page');
  });

  it('shows 404 page for /register since public registration is disabled', () => {
    renderAt('/register');
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
