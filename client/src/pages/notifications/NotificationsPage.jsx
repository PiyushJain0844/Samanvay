import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  CheckCheck,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  Select,
  StatusBadge,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import {
  notificationService,
  NOTIFICATIONS_CHANGED_EVENT,
  resolveNotificationRoute,
} from '../../services/notificationService.js';
import { extractApiError } from '../../services/apiClient.js';

const READ_OPTIONS = [
  { value: 'false', label: 'Unread Only' },
  { value: 'true', label: 'Read Only' },
];

const MODULE_OPTIONS = [
  { value: 'purchase_orders', label: 'Purchase Orders' },
  { value: 'dispatches', label: 'Dispatches' },
  { value: 'gate_arrivals', label: 'Gate Arrivals' },
  { value: 'goods_receipts', label: 'Goods Receipts' },
  { value: 'discrepancies', label: 'Discrepancies' },
  { value: 'inventory', label: 'Inventory' },
  { value: 'production', label: 'Production Readiness' },
  { value: 'shortages', label: 'Material Shortages' },
  { value: 'system', label: 'System Alerts' },
];

const PRIORITY_OPTIONS = [
  { value: 'urgent', label: 'Urgent' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

function formatModuleLabel(mod) {
  return String(mod || 'system')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);

  const [isReadFilter, setIsReadFilter] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  const fetchNotifications = useCallback(
    async (page = 1) => {
      setLoading(true);
      setError('');
      try {
        const res = await notificationService.list({
          page,
          limit: pagination.limit,
          isRead: isReadFilter,
          module: moduleFilter,
          priority: priorityFilter,
        });
        setNotifications(res.notifications || []);
        setUnreadCount(res.unreadCount ?? 0);
        setPagination(res.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 });
      } catch (err) {
        setError(extractApiError(err).message || 'Failed to load notifications.');
      } finally {
        setLoading(false);
      }
    },
    [isReadFilter, moduleFilter, priorityFilter, pagination.limit]
  );

  useEffect(() => {
    fetchNotifications(1);
  }, [fetchNotifications]);

  useEffect(() => {
    const sync = () => {
      fetchNotifications(pagination.page);
    };
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, sync);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, sync);
  }, [fetchNotifications, pagination.page]);

  const handleMarkRead = async (item) => {
    if (item.isRead) return;
    try {
      const res = await notificationService.markAsRead(item.id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true, readAt: new Date().toISOString() } : n))
      );
      setUnreadCount(res?.unreadCount ?? Math.max(0, unreadCount - 1));
    } catch (err) {
      setError(extractApiError(err).message || 'Failed to mark notification as read.');
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await notificationService.markAllAsRead();
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, isRead: true, readAt: n.readAt || new Date().toISOString() }))
      );
      setUnreadCount(0);
    } catch (err) {
      setError(extractApiError(err).message || 'Failed to mark all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleNavigate = async (item) => {
    if (!item.isRead) {
      try {
        await notificationService.markAsRead(item.id);
      } catch {
        // Still allow navigation
      }
    }
    navigate(resolveNotificationRoute(item));
  };

  return (
    <PageContainer
      title="Notifications"
      description="Operational alerts, approval requests, gate arrival notices, discrepancies, low-stock warnings, and production readiness updates."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => fetchNotifications(pagination.page)}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          <Button
            variant="primary"
            disabled={unreadCount === 0 || markingAll}
            loading={markingAll}
            onClick={handleMarkAllRead}
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read ({unreadCount})
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Card className="p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select
              aria-label="Filter by read status"
              placeholder="All Statuses"
              options={READ_OPTIONS}
              value={isReadFilter}
              onChange={(e) => setIsReadFilter(e.target.value)}
            />
            <Select
              aria-label="Filter by module"
              placeholder="All Modules"
              options={MODULE_OPTIONS}
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
            />
            <Select
              aria-label="Filter by priority"
              placeholder="All Priorities"
              options={PRIORITY_OPTIONS}
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
            />
          </div>
        </Card>

        {loading ? (
          <Card>
            <LoadingState label="Loading notifications..." />
          </Card>
        ) : error ? (
          <Card>
            <ErrorState message={error} onRetry={() => fetchNotifications(pagination.page)} />
          </Card>
        ) : notifications.length === 0 ? (
          <Card>
            <EmptyState
              icon={Bell}
              title="No notifications found"
              description="No operational alerts match the selected filters. You are caught up."
            />
          </Card>
        ) : (
          <div className="space-y-2.5">
            {notifications.map((item) => (
              <Card
                key={item.id}
                className={`p-4 transition-colors ${
                  item.isRead
                    ? 'bg-white'
                    : 'border-l-4 border-l-brand-600 bg-brand-50/30'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {!item.isRead ? (
                        <span className="inline-flex items-center rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                          Unread
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-ink-muted">
                          Read
                        </span>
                      )}
                      <StatusBadge status={item.priority} />
                      <span className="rounded bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                        {formatModuleLabel(item.module)}
                      </span>
                      <span className="text-xs text-ink-muted">
                        {item.createdAt ? new Date(item.createdAt).toLocaleString() : '—'}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-ink-primary">{item.title}</h3>
                    <p className="text-sm text-ink-secondary">{item.message}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {!item.isRead ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleMarkRead(item)}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Mark Read
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => handleNavigate(item)}
                    >
                      Open
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}

            <Card className="p-0 overflow-hidden">
              <Pagination
                page={pagination.page}
                totalPages={pagination.totalPages}
                total={pagination.total}
                limit={pagination.limit}
                onPageChange={(nextPage) => fetchNotifications(nextPage)}
              />
            </Card>
          </div>
        )}
      </div>
    </PageContainer>
  );
}
