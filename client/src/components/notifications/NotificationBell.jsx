import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, Check, CheckCheck, ArrowUpRight } from 'lucide-react';
import { DropdownMenu, StatusBadge } from '../ui/index.js';
import {
  notificationService,
  NOTIFICATIONS_CHANGED_EVENT,
  resolveNotificationRoute,
} from '../../services/notificationService.js';

function formatRelativeTime(iso) {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function NotificationBell({ pollIntervalMs = 30000 }) {
  const navigate = useNavigate();
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState([]);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const res = await notificationService.getUnreadCount();
      if (res && typeof res.unreadCount === 'number') {
        setUnreadCount(res.unreadCount);
      }
    } catch {
      // Background polling should degrade silently when unmounted/offline
    }
  }, []);

  const loadPreview = useCallback(async () => {
    setLoadingPreview(true);
    try {
      const res = await notificationService.list({ page: 1, limit: 6 });
      setItems(res?.notifications || []);
      if (typeof res?.unreadCount === 'number') {
        setUnreadCount(res.unreadCount);
      }
    } catch {
      setItems([]);
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  useEffect(() => {
    refreshUnreadCount();

    const intervalId = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        refreshUnreadCount();
      }
    }, pollIntervalMs);

    const handleSync = () => {
      refreshUnreadCount();
    };

    window.addEventListener('focus', handleSync);
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, handleSync);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleSync);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, handleSync);
    };
  }, [pollIntervalMs, refreshUnreadCount]);

  const handleMarkRead = async (event, item) => {
    event.stopPropagation();
    if (item.isRead) return;
    try {
      const res = await notificationService.markAsRead(item.id);
      setItems((prev) =>
        prev.map((entry) => (entry.id === item.id ? { ...entry, isRead: true } : entry))
      );
      if (typeof res?.unreadCount === 'number') {
        setUnreadCount(res.unreadCount);
      } else {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    } catch {
      // Ignore transient mark-read failures
    }
  };

  const handleMarkAllRead = async (event) => {
    event.stopPropagation();
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await notificationService.markAllAsRead();
      setItems((prev) => prev.map((entry) => ({ ...entry, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Ignore transient failures
    } finally {
      setMarkingAll(false);
    }
  };

  const handleOpenNotification = async (item, close) => {
    if (!item.isRead) {
      try {
        const res = await notificationService.markAsRead(item.id);
        setItems((prev) =>
          prev.map((entry) => (entry.id === item.id ? { ...entry, isRead: true } : entry))
        );
        if (typeof res?.unreadCount === 'number') {
          setUnreadCount(res.unreadCount);
        }
      } catch {
        // Proceed with navigation
      }
    }
    close();
    navigate(resolveNotificationRoute(item));
  };

  return (
    <DropdownMenu
      align="right"
      menuClassName="w-80 sm:w-96"
      trigger={
        <span
          aria-label="Notifications"
          onClick={loadPreview}
          className="relative inline-flex h-9 w-9 items-center justify-center rounded-control text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary transition-colors"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 ? (
            <span
              data-testid="unread-badge"
              className="absolute -right-0.5 -top-0.5 inline-flex min-w-[1.1rem] items-center justify-center rounded-full bg-red-600 px-1 py-0.5 text-[10px] font-semibold leading-none text-white"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          ) : null}
        </span>
      }
    >
      {({ close }) => (
        <>
          <div className="flex items-center justify-between border-b border-surface-border px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <p className="text-xs font-semibold text-ink-primary">Notifications</p>
              {unreadCount > 0 ? (
                <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-700">
                  {unreadCount} unread
                </span>
              ) : null}
            </div>
            <button
              type="button"
              disabled={unreadCount === 0 || markingAll}
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-600 hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          </div>

          <div className="max-h-80 divide-y divide-surface-border overflow-y-auto">
            {loadingPreview && items.length === 0 ? (
              <div className="px-3.5 py-6 text-center text-xs text-ink-muted">
                Loading alerts...
              </div>
            ) : items.length === 0 ? (
              <div className="px-3.5 py-6 text-center">
                <p className="text-xs text-ink-muted">
                  You&apos;re all caught up. No notifications yet.
                </p>
              </div>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleOpenNotification(item, close)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenNotification(item, close);
                    }
                  }}
                  className={`flex cursor-pointer items-start justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-subtle ${
                    item.isRead ? 'bg-white' : 'bg-brand-50/40'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      {!item.isRead ? (
                        <span
                          aria-label="Unread indicator"
                          className="h-2 w-2 shrink-0 rounded-full bg-brand-600"
                        />
                      ) : null}
                      <p className="truncate text-xs font-semibold text-ink-primary">
                        {item.title}
                      </p>
                    </div>
                    <p className="line-clamp-2 text-xs text-ink-secondary">{item.message}</p>
                    <div className="flex items-center gap-2 pt-0.5">
                      <StatusBadge status={item.priority} />
                      <span className="text-[11px] text-ink-muted">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {!item.isRead ? (
                      <button
                        type="button"
                        aria-label={`Mark ${item.title} as read`}
                        onClick={(e) => handleMarkRead(e, item)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-ink-muted hover:bg-surface-muted hover:text-ink-primary"
                        title="Mark as read"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                    <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" />
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-surface-border px-3 py-2 text-center">
            <Link
              to="/notifications"
              onClick={close}
              className="text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline"
            >
              View all notifications
            </Link>
          </div>
        </>
      )}
    </DropdownMenu>
  );
}
