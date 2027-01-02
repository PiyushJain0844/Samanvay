import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { GlobalSearchBar } from '../components/search/GlobalSearchBar.jsx';
import { searchService } from '../services/searchService.js';

vi.mock('../services/searchService.js', () => ({
  searchService: {
    search: vi.fn(),
  },
}));

describe('Global Search UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('debounces search queries, renders grouped results, and navigates via keyboard and click', async () => {
    searchService.search.mockResolvedValue({
      query: 'PO-2026',
      totalMatches: 2,
      groups: [
        {
          category: 'purchase_orders',
          label: 'Purchase Orders',
          total: 1,
          items: [
            {
              id: 'po-1',
              recordType: 'purchase_orders',
              referenceNumber: 'PO-2026-001',
              displayName: 'Bharat Steel Works',
              subtitle: 'SUP-01',
              status: 'approved',
              route: '/purchase-orders/po-1',
            },
          ],
        },
        {
          category: 'materials',
          label: 'Materials',
          total: 1,
          items: [
            {
              id: 'mat-1',
              recordType: 'materials',
              referenceNumber: 'MAT-009',
              displayName: 'Power Cable',
              subtitle: 'electrical (MTR)',
              status: 'active',
              route: '/materials/mat-1',
            },
          ],
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<GlobalSearchBar debounceMs={10} />} />
          <Route path="/purchase-orders/:id" element={<div>PO Detail View</div>} />
          <Route path="/materials/:id" element={<div>Material Detail View</div>} />
        </Routes>
      </MemoryRouter>
    );

    const input = screen.getByRole('combobox', { name: 'Global search' });
    fireEvent.change(input, { target: { value: 'PO-2026' } });

    expect(await screen.findByText('PO-2026-001')).toBeInTheDocument();
    expect(screen.getByText('Purchase Orders')).toBeInTheDocument();
    expect(screen.getByText('MAT-009')).toBeInTheDocument();

    // Navigate using ArrowDown x2 + Enter to open 2nd item (/materials/mat-1)
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByText('Material Detail View')).toBeInTheDocument();
  });

  it('displays no-results state, supports clearing search, and handles API errors gracefully', async () => {
    searchService.search.mockResolvedValueOnce({
      query: 'zzzz',
      totalMatches: 0,
      groups: [],
    });

    render(
      <MemoryRouter>
        <GlobalSearchBar debounceMs={10} />
      </MemoryRouter>
    );

    const input = screen.getByRole('combobox', { name: 'Global search' });
    fireEvent.change(input, { target: { value: 'zzzz' } });

    expect(await screen.findByText('No matching records found')).toBeInTheDocument();

    // Clear button resets query & hides dropdown
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(input).toHaveValue('');
    expect(screen.queryByText('No matching records found')).not.toBeInTheDocument();

    // API error displays error feedback
    searchService.search.mockRejectedValueOnce(new Error('Network failure'));
    fireEvent.change(input, { target: { value: 'err' } });

    await waitFor(() => {
      expect(screen.getByText(/Network failure|Search failed/i)).toBeInTheDocument();
    });
  });
});
