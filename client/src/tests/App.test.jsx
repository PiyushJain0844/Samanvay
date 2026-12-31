import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import App from '../App.jsx';

describe('Samanvay application shell', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/dashboard');
  });

  it('renders the Dashboard overview, 14 sidebar links, and core workflow stages', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
    expect(screen.getByText('Core Material Tracking Workflow')).toBeInTheDocument();

    const expectedLinks = [
      'Dashboard',
      'Suppliers',
      'Materials',
      'Purchase Orders',
      'Dispatches',
      'Gate Arrivals',
      'Goods Receipts',
      'Inventory',
      'Production',
      'Reports',
      'Notifications',
      'User Management',
      'Audit Logs',
      'Settings',
    ];
    for (const label of expectedLinks) {
      expect(screen.getAllByRole('link', { name: label }).length).toBeGreaterThan(0);
    }
  });

  it('navigates to module placeholder page and highlights active sidebar link', () => {
    render(<App />);

    const link = screen.getAllByRole('link', { name: 'Goods Receipts' })[0];
    fireEvent.click(link);
    expect(screen.getByRole('heading', { name: 'Goods Receipts' })).toBeInTheDocument();
    expect(screen.getByText('Goods Receipts is not active yet')).toBeInTheDocument();
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('filters module readiness table via search bar', () => {
    render(<App />);

    const searchInput = screen.getByPlaceholderText('Filter modules...');
    fireEvent.change(searchInput, { target: { value: 'Audit' } });
    expect(screen.getByRole('cell', { name: 'Audit Logs' })).toBeInTheDocument();
  });

  it('opens, navigates via, and closes mobile navigation drawer', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const drawer = screen.getByRole('dialog', { name: 'Navigation menu' });
    expect(drawer).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close navigation menu' }));
    expect(screen.queryByRole('dialog', { name: 'Navigation menu' })).not.toBeInTheDocument();
  });

  it('switches feedback state tabs cleanly', () => {
    render(<App />);

    expect(screen.getByText('No operational records yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Loading' }));
    expect(screen.getByText('Fetching records from server...')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Error' }));
    expect(screen.getByText('Sample recoverable error')).toBeInTheDocument();
  });

  it('renders NotFoundPage for unknown routes', () => {
    window.history.pushState({}, '', '/does-not-exist');
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Return to Dashboard' })).toBeInTheDocument();
  });
});
