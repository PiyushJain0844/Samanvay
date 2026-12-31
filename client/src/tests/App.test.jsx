import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import App from '../App.jsx';

describe('Samanvay application shell', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/');
  });

  it('renders the Overview page, 12 navigation groups, and core workflow stages', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
    expect(screen.getByText('Core Material Tracking Workflow')).toBeInTheDocument();

    // Spot-check all key sidebar links
    const expectedLinks = [
      'Overview',
      'Suppliers',
      'Materials',
      'Purchase Orders',
      'Dispatches',
      'Gate Arrivals',
      'Goods Receipts',
      'Inventory',
      'Production Readiness',
      'Reports',
      'User Management',
      'Settings',
    ];
    for (const label of expectedLinks) {
      expect(screen.getAllByRole('link', { name: label }).length).toBeGreaterThan(0);
    }
  });

  it('navigates to module placeholder page and renders honest empty state', () => {
    render(<App />);

    fireEvent.click(screen.getAllByRole('link', { name: 'Goods Receipts' })[0]);
    expect(screen.getByRole('heading', { name: 'Goods Receipts' })).toBeInTheDocument();
    expect(screen.getByText('Goods Receipts is not active yet')).toBeInTheDocument();
  });

  it('filters module readiness table via search bar', () => {
    render(<App />);

    const searchInput = screen.getByPlaceholderText('Filter modules...');
    fireEvent.change(searchInput, { target: { value: 'Gate' } });
    expect(screen.getByRole('cell', { name: 'Gate Arrivals' })).toBeInTheDocument();
  });

  it('opens and closes mobile navigation drawer', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(screen.getByRole('dialog', { name: 'Navigation menu' })).toBeInTheDocument();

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
    expect(screen.getByRole('link', { name: 'Return to Overview' })).toBeInTheDocument();
  });
});
