import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MainLayout } from '../layouts/MainLayout.jsx';
import { Modal, DropdownMenu, Pagination } from '../components/ui/index.js';
import { AuthContext } from '../context/AuthContext.jsx';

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

const MOCK_AUTH = {
  user: {
    id: 'u-1',
    fullName: 'Vikram Deshmukh',
    email: 'vikram@samanvay.example',
    role: 'admin',
  },
  permissions: [],
  isAuthenticated: true,
  loading: false,
  logout: vi.fn(),
  hasRole: () => true,
};

function renderShellAtWidth(width) {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
  window.dispatchEvent(new Event('resize'));

  return render(
    <AuthContext.Provider value={MOCK_AUTH}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/dashboard" element={<div>Dashboard Workspace</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe('UI/UX Refinement & Accessibility Verification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders skip-to-content link, semantic main landmark, and mobile search/drawer controls across viewports', async () => {
    for (const width of [1440, 768, 375]) {
      const { unmount } = renderShellAtWidth(width);

      const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
      expect(skipLink).toHaveAttribute('href', '#main-content');
      expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
      expect(screen.getByLabelText('Global search')).toBeInTheDocument();

      // Open and Escape-close mobile navigation drawer
      fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
      expect(screen.getByRole('dialog', { name: 'Navigation menu' })).toBeInTheDocument();
      fireEvent.keyDown(document, { key: 'Escape' });
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Navigation menu' })).not.toBeInTheDocument();
      });

      unmount();
    }
  });

  it('traps Tab focus inside open Modal and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Accessible Modal">
        <input aria-label="First field" />
        <button type="button">Second button</button>
      </Modal>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const closeBtn = screen.getByRole('button', { name: 'Close dialog' });
    const lastBtn = screen.getByRole('button', { name: 'Second button' });

    lastBtn.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports menuClassName on DropdownMenu and total/limit aliases on Pagination', () => {
    render(
      <>
        <DropdownMenu trigger={<span>Actions</span>} menuClassName="w-80">
          {() => <div role="menuitem">Item 1</div>}
        </DropdownMenu>
        <Pagination page={2} totalPages={4} total={40} limit={10} onPageChange={vi.fn()} />
      </>
    );

    fireEvent.click(screen.getByText('Actions'));
    expect(screen.getByRole('menu')).toHaveClass('w-80');
    expect(screen.getByText('Showing 11–20 of 40')).toBeInTheDocument();
  });
});
