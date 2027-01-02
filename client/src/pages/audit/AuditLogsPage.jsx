import { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, Eye, RefreshCw } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  Pagination,
  SearchFilterBar,
  Select,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { auditLogService } from '../../services/auditLogService.js';
import { extractApiError } from '../../services/apiClient.js';
import { formatRoleLabel } from '../../utils/roles.js';

const MODULE_OPTIONS = [
  { value: 'auth', label: 'Authentication' },
  { value: 'users', label: 'User Management' },
  { value: 'suppliers', label: 'Suppliers' },
  { value: 'materials', label: 'Materials' },
  { value: 'purchase_orders', label: 'Purchase Orders' },
  { value: 'dispatches', label: 'Dispatches' },
  { value: 'gate_arrivals', label: 'Gate Arrivals' },
  { value: 'goods_receipts', label: 'Goods Receipts' },
  { value: 'quality_inspections', label: 'Quality Inspections' },
  { value: 'discrepancies', label: 'Discrepancies' },
  { value: 'inventory', label: 'Inventory' },
  { value: 'production', label: 'Production' },
  { value: 'shortages', label: 'Material Shortages' },
  { value: 'settings', label: 'Settings' },
  { value: 'system', label: 'System' },
];

const EVENT_TYPE_OPTIONS = [
  { value: 'auth', label: 'Auth' },
  { value: 'user_management', label: 'User Management' },
  { value: 'procurement', label: 'Procurement' },
  { value: 'dispatch_gate', label: 'Dispatch & Gate' },
  { value: 'warehouse', label: 'Warehouse' },
  { value: 'inventory', label: 'Inventory' },
  { value: 'production', label: 'Production' },
  { value: 'system', label: 'System' },
];

function formatValue(value) {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
}

function buildComparisonRows(previousValues, newValues) {
  const prevObj =
    previousValues && typeof previousValues === 'object' && !Array.isArray(previousValues)
      ? previousValues
      : null;
  const nextObj =
    newValues && typeof newValues === 'object' && !Array.isArray(newValues) ? newValues : null;

  if (!prevObj && !nextObj) {
    if (previousValues === null && newValues === null) return [];
    return [
      {
        field: 'value',
        prev: previousValues,
        next: newValues,
        changed: JSON.stringify(previousValues) !== JSON.stringify(newValues),
      },
    ];
  }

  const keys = [...new Set([...Object.keys(prevObj || {}), ...Object.keys(nextObj || {})])];
  return keys.map((key) => {
    const prev = prevObj ? prevObj[key] : undefined;
    const next = nextObj ? nextObj[key] : undefined;
    const changed = JSON.stringify(prev ?? null) !== JSON.stringify(next ?? null);
    return { field: key, prev, next, changed };
  });
}

function formatModuleLabel(value) {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function AuditLogsPage() {
  const [auditLogs, setAuditLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortOrder, setSortOrder] = useState('desc');

  const [selectedLog, setSelectedLog] = useState(null);

  const fetchAuditLogs = useCallback(
    async (page = 1) => {
      setLoading(true);
      setError('');
      try {
        const res = await auditLogService.list({
          page,
          limit: pagination.limit,
          search,
          module: moduleFilter,
          eventType: eventTypeFilter,
          action: actionFilter.trim().toUpperCase(),
          fromDate,
          toDate,
          sortBy: 'timestamp',
          sortOrder,
        });
        setAuditLogs(res.auditLogs || []);
        setPagination(res.pagination || { page: 1, limit: 25, total: 0, totalPages: 1 });
      } catch (err) {
        setError(extractApiError(err).message || 'Failed to load audit logs.');
      } finally {
        setLoading(false);
      }
    },
    [
      pagination.limit,
      search,
      moduleFilter,
      eventTypeFilter,
      actionFilter,
      fromDate,
      toDate,
      sortOrder,
    ]
  );

  useEffect(() => {
    fetchAuditLogs(1);
  }, [fetchAuditLogs]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setSearch(searchInput.trim());
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setSearch('');
    setModuleFilter('');
    setEventTypeFilter('');
    setActionFilter('');
    setFromDate('');
    setToDate('');
    setSortOrder('desc');
  };

  const comparisonRows = selectedLog
    ? buildComparisonRows(selectedLog.previousValues, selectedLog.newValues)
    : [];

  return (
    <PageContainer
      title="Audit Logs"
      description="Centralized immutable traceability log across authentication, master data, procurement, gate verification, warehouse inspection, inventory, and production readiness."
      actions={
        <Button variant="secondary" onClick={() => fetchAuditLogs(pagination.page)}>
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      }
    >
      <div className="space-y-4">
        <Card className="p-4">
          <form onSubmit={handleSearchSubmit} className="space-y-3">
            <SearchFilterBar
              searchValue={searchInput}
              onSearchChange={(val) => {
                setSearchInput(val);
                if (!val) setSearch('');
              }}
              searchPlaceholder="Search by PO/GRN/Dispatch reference, actor, action, or description..."
              onReset={handleResetFilters}
              hasActiveFilters={Boolean(
                search ||
                  moduleFilter ||
                  eventTypeFilter ||
                  actionFilter ||
                  fromDate ||
                  toDate ||
                  sortOrder !== 'desc'
              )}
              filters={
                <Button type="submit" size="sm" variant="secondary">
                  Apply Search
                </Button>
              }
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Select
                aria-label="Filter by module"
                placeholder="All Modules"
                options={MODULE_OPTIONS}
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
              />
              <Select
                aria-label="Filter by event type"
                placeholder="All Event Types"
                options={EVENT_TYPE_OPTIONS}
                value={eventTypeFilter}
                onChange={(e) => setEventTypeFilter(e.target.value)}
              />
              <Input
                aria-label="Filter by action"
                placeholder="Action (e.g. PO_APPROVED)"
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
              />
              <Input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
              <div className="flex gap-2">
                <Input
                  type="date"
                  aria-label="To date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
                <Select
                  aria-label="Sort order"
                  options={[
                    { value: 'desc', label: 'Newest' },
                    { value: 'asc', label: 'Oldest' },
                  ]}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                />
              </div>
            </div>
          </form>
        </Card>

        <Card className="overflow-hidden p-0">
          {loading ? (
            <LoadingState label="Loading audit trail..." />
          ) : error ? (
            <ErrorState message={error} onRetry={() => fetchAuditLogs(pagination.page)} />
          ) : auditLogs.length === 0 ? (
            <EmptyState
              icon={ShieldAlert}
              title="No audit events found"
              description="No audit trail entries match the active filters."
            />
          ) : (
            <>
              <TableContainer>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Timestamp</TableHeaderCell>
                      <TableHeaderCell>Actor</TableHeaderCell>
                      <TableHeaderCell>Module</TableHeaderCell>
                      <TableHeaderCell>Action</TableHeaderCell>
                      <TableHeaderCell>Entity</TableHeaderCell>
                      <TableHeaderCell>Description</TableHeaderCell>
                      <TableHeaderCell align="right">Details</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {auditLogs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="whitespace-nowrap text-xs text-ink-secondary">
                          {log.timestamp ? new Date(log.timestamp).toLocaleString() : '—'}
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-medium text-ink-primary">
                            {log.actorName || log.actorEmail || 'System / Anonymous'}
                          </div>
                          <div className="text-[11px] text-ink-muted">
                            {formatRoleLabel(log.userRole)}
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="rounded bg-surface-subtle px-2 py-0.5 text-xs font-medium text-ink-secondary">
                            {formatModuleLabel(log.module)}
                          </span>
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={log.action} />
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-semibold text-ink-primary">
                            {log.entityReference || log.entityId || '—'}
                          </div>
                          <div className="text-[11px] text-ink-muted">{log.entityType}</div>
                        </TableCell>
                        <TableCell className="max-w-xs truncate text-xs text-ink-secondary">
                          {log.description}
                        </TableCell>
                        <TableCell align="right">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setSelectedLog(log)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Inspect
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              <Pagination
                page={pagination.page}
                totalPages={pagination.totalPages}
                total={pagination.total}
                limit={pagination.limit}
                onPageChange={(nextPage) => fetchAuditLogs(nextPage)}
              />
            </>
          )}
        </Card>
      </div>

      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? `Audit Event: ${selectedLog.action}` : 'Audit Event Details'}
        size="lg"
      >
        {selectedLog ? (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 gap-3 rounded-card border border-surface-border bg-surface-subtle p-3.5 sm:grid-cols-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">Actor</p>
                <p className="font-medium text-ink-primary">
                  {selectedLog.actorName || selectedLog.actorEmail || 'Anonymous'} (
                  {formatRoleLabel(selectedLog.userRole)})
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">Timestamp</p>
                <p className="font-medium text-ink-primary">
                  {selectedLog.timestamp ? new Date(selectedLog.timestamp).toLocaleString() : '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                  Module / Event Type
                </p>
                <p className="font-medium text-ink-primary">
                  {formatModuleLabel(selectedLog.module)} · {formatModuleLabel(selectedLog.eventType)}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                  Entity Reference
                </p>
                <p className="font-medium text-ink-primary">
                  {selectedLog.entityType}: {selectedLog.entityReference || selectedLog.entityId || '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">IP Address</p>
                <p className="font-mono text-xs text-ink-secondary">
                  {selectedLog.ipAddress || '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">User Agent</p>
                <p className="truncate font-mono text-xs text-ink-secondary">
                  {selectedLog.userAgent || '—'}
                </p>
              </div>
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Activity Description
              </p>
              <p className="rounded-control border border-surface-border bg-white p-3 text-xs text-ink-primary">
                {selectedLog.description}
              </p>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Previous vs New Values Comparison
              </p>
              {comparisonRows.length === 0 ? (
                <p className="rounded-control border border-surface-border bg-surface-subtle p-3 text-xs text-ink-muted">
                  No field-level state snapshots recorded for this event.
                </p>
              ) : (
                <div className="overflow-hidden rounded-control border border-surface-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-surface-subtle text-ink-muted">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Field</th>
                        <th className="px-3 py-2 font-semibold">Previous Value</th>
                        <th className="px-3 py-2 font-semibold">New Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-border">
                      {comparisonRows.map((row) => (
                        <tr
                          key={row.field}
                          className={row.changed ? 'bg-amber-50/60' : 'bg-white'}
                        >
                          <td className="px-3 py-2 font-mono font-medium text-ink-primary">
                            {row.field}
                          </td>
                          <td className="whitespace-pre-wrap break-all px-3 py-2 font-mono text-ink-secondary">
                            {formatValue(row.prev)}
                          </td>
                          <td className="whitespace-pre-wrap break-all px-3 py-2 font-mono text-ink-primary">
                            {formatValue(row.next)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </PageContainer>
  );
}
