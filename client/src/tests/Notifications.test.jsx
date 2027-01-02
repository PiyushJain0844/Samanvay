import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NotificationBell } from '../components/notifications/NotificationBell.jsx';
import { NotificationsPage } from '../pages/notifications/NotificationsPage.jsx';
import { notificationService } from '../services/notificationService.js';

vi.mock('../services/notificationService.js', async () => {
  const actual = await vi.importActual('../services/notificationService.js');
  return {
    ...actual,
    notificationService: {
      list: vi.fn(),
      getUnreadCount: vi.fn(),
      markAsRead: vi.fn(),
      markAllAsRead: vi.fn(),
    },
  };
});

const SAMPLE_NOTIFICATIONS = [
  {
    id: 'n-1',
    title: 'Approval Required: PO-2026-101',
    message: 'Purchase Order PO-2026-101 requires management approval.',
    notificationType: 'purchase_order_approval_required',
    module: 'purchase_orders',
    referenceId: 'po-101',
    priority: 'high',
    isRead: false,
    createdAt: '2026-03-08T10:00:00.000Z',
  },
  {
    id: 'n-2',
    title: 'Vehicle Arrived: GE-2026-09',
    message: 'Vehicle MH12AB1234 arrived at plant gate.',
    notificationType: 'vehicle_arrived',
    module: 'gate_arrivals',
    referenceId: 'ga-09',
    priority: 'medium',
    isRead: true,
    createdAt: '2026-03-08T09:00:00.000Z',
  },
];

describe('In-App Notification UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('displays unread count badge, opens dropdown preview, marks all read, and navigates on click', async () => {
    notificationService.getUnreadCount.mockResolvedValue({ unreadCount: 2 });
    notificationService.list.mockResolvedValue({
      notifications: SAMPLE_NOTIFICATIONS,
      unreadCount: 2,
      pagination: { page: 1, limit: 6, total: 2, totalPages: 1 },
    });
    notificationService.markAsRead.mockResolvedValue({
      notification: { ...SAMPLE_NOTIFICATIONS[0], isRead: true },
      unreadCount: 1,
    });
    notificationService.markAllAsRead.mockResolvedValue({ modifiedCount: 2, unreadCount: 0 });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<NotificationBell />} />
          <Route path="/purchase-orders/:id" element={<div>PO Detail Route</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('unread-badge')).toHaveTextContent('2');

    // Open notification bell dropdown
    fireEvent.click(screen.getByLabelText('Notifications'));

    expect(await screen.findByText('Approval Required: PO-2026-101')).toBeInTheDocument();

    // Mark all read inside dropdown
    fireEvent.click(screen.getByRole('button', { name: /Mark all read/i }));
    await waitFor(() => {
      expect(notificationService.markAllAsRead).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.queryByTestId('unread-badge')).not.toBeInTheDocument();
    });

    // Click unread notification (before state sync or re-test click navigation)
    fireEvent.click(screen.getByText('Approval Required: PO-2026-101'));
    expect(await screen.findByText('PO Detail Route')).toBeInTheDocument();
  });

  it('polls unread count periodically according to configured interval', async () => {
    vi.useFakeTimers();
    notificationService.getUnreadCount
      .mockResolvedValueOnce({ unreadCount: 1 })
      .mockResolvedValueOnce({ unreadCount: 4 });

    render(
      <MemoryRouter>
        <NotificationBell pollIntervalMs={5000} />
      </MemoryRouter>
    );

    await vi.waitFor(() => {
      expect(notificationService.getUnreadCount).toHaveBeenCalledTimes(1);
    });

    await vi.advanceTimersByTimeAsync(5100);

    await vi.waitFor(() => {
      expect(notificationService.getUnreadCount).toHaveBeenCalledTimes(2);
    });
  });

  it('renders NotificationsPage with filters, mark-as-read action, and empty state', async () => {
    notificationService.list.mockResolvedValueOnce({
      notifications: SAMPLE_NOTIFICATIONS,
      unreadCount: 1,
      pagination: { page: 1, limit: 15, total: 2, totalPages: 1 },
    });
    notificationService.markAsRead.mockResolvedValueOnce({
      notification: { ...SAMPLE_NOTIFICATIONS[0], isRead: true },
      unreadCount: 0,
    });

    render(
      <MemoryRouter initialEntries={['/notifications']}>
        <Routes>
          <Route path="/notifications" element={<NotificationsPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByText('Approval Required: PO-2026-101')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Mark Read$/i }));
    await waitFor(() => {
      expect(notificationService.markAsRead).toHaveBeenCalledWith('n-1');
    });

    // Trigger filter change to empty dataset
    notificationService.list.mockResolvedValueOnce({
      notifications: [],
      unreadCount: 0,
      pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
    });

    fireEvent.change(screen.getByLabelText('Filter by module'), {
      target: { value: 'inventory' },
    });

    expect(await screen.findByText('No notifications found')).toBeInTheDocument();
  });
});
