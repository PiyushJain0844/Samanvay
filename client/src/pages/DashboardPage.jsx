import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RefreshCw } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../components/ui/index.js';
import { PageContainer } from '../layouts/PageContainer.jsx';
import { dashboardService } from '../services/dashboardService.js';
import { extractApiError } from '../services/apiClient.js';
import { useAuth } from '../hooks/useAuth.js';
import { formatRoleLabel } from '../utils/roles.js';

const BAR_COLORS = ['bg-brand-600', 'bg-emerald-600', 'bg-amber-500', 'bg-rose-600', 'bg-slate-600'];

function DistributionChart({ title, description, items = [] }) {
  const maxVal = Math.max(1, ...items.map((i) => Number(i.value || 0)));
  const allZero = items.every((i) => !i.value);

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
      </CardHeader>
      <CardContent>
        {items.length === 0 || allZero ? (
          <p className="py-6 text-center text-xs text-ink-muted">No recorded data yet.</p>
        ) : (
          <div className="space-y-3">
            {items.map((item, idx) => {
              const pct = Math.round(((item.value || 0) / maxVal) * 100);
              return (
                <div key={item.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="capitalize text-ink-secondary">{item.label}</span>
                    <span className="font-semibold tabular-nums text-ink-primary">{item.value}</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${BAR_COLORS[idx % BAR_COLORS.length]}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function getRoleConfig(role, m) {
  switch (role) {
    case 'admin':
      return {
        kpis: [
          { label: 'Active Users', value: m.totalActiveUsers ?? 0, tone: 'text-ink-primary' },
          { label: 'Suppliers', value: m.totalSuppliers ?? 0, tone: 'text-ink-primary' },
          { label: 'Materials', value: m.totalMaterials ?? 0, tone: 'text-ink-primary' },
          { label: 'Purchase Orders', value: m.totalPurchaseOrders ?? 0, tone: 'text-brand-700' },
          { label: 'Pending Approvals', value: m.pendingApprovals ?? 0, tone: 'text-amber-700' },
          { label: 'Available Stock', value: m.inventory?.availableQuantity ?? 0, tone: 'text-emerald-700' },
          { label: 'Open Discrepancies', value: m.openDiscrepancies ?? 0, tone: 'text-rose-700' },
          { label: 'Open Shortages', value: m.openShortages ?? 0, tone: 'text-rose-700' },
        ],
        actions: [
          { label: 'Manage POs', to: '/purchase-orders' },
          { label: 'Inventory Balances', to: '/inventory' },
          { label: 'Production Readiness', to: '/production/readiness' },
          { label: 'Material Shortages', to: '/production/shortages' },
        ],
      };
    case 'purchase_manager':
      return {
        kpis: [
          { label: 'Total POs', value: m.totalPurchaseOrders ?? 0, tone: 'text-ink-primary' },
          { label: 'Pending Approvals', value: m.pendingApprovals ?? 0, tone: 'text-amber-700' },
          { label: 'Approved POs', value: m.approvedOrders ?? 0, tone: 'text-emerald-700' },
          { label: 'Awaiting Dispatch', value: m.ordersAwaitingDispatch ?? 0, tone: 'text-brand-700' },
          { label: 'Delayed Dispatches', value: m.delayedDispatches ?? 0, tone: 'text-rose-700' },
          { label: 'Active Suppliers', value: m.activeSuppliers ?? 0, tone: 'text-ink-primary' },
        ],
        actions: [
          { label: 'Create PO', to: '/purchase-orders/new' },
          { label: 'Record Dispatch', to: '/dispatches/new' },
          { label: 'Suppliers', to: '/suppliers' },
          { label: 'Materials', to: '/materials' },
        ],
      };
    case 'gate_staff':
      return {
        kpis: [
          { label: 'Expected Arrivals', value: m.expectedArrivals ?? 0, tone: 'text-brand-700' },
          { label: "Today's Arrivals", value: m.todayArrivals ?? 0, tone: 'text-ink-primary' },
          { label: 'Pending Verification', value: m.pendingVerification ?? 0, tone: 'text-amber-700' },
          { label: 'Verified Arrivals', value: m.verifiedArrivals ?? 0, tone: 'text-emerald-700' },
          { label: 'Gate Discrepancies', value: m.discrepanciesAtGate ?? 0, tone: 'text-rose-700' },
        ],
        actions: [
          { label: 'Gate Arrivals', to: '/gate-arrivals' },
          { label: 'Expected Dispatches', to: '/dispatches' },
        ],
      };
    case 'warehouse_staff':
      return {
        kpis: [
          { label: 'Pending GRNs', value: m.pendingGoodsReceipts ?? 0, tone: 'text-amber-700' },
          { label: 'Awaiting Inspection', value: m.receiptsAwaitingInspection ?? 0, tone: 'text-amber-700' },
          { label: 'Accepted Qty', value: m.acceptedQuantity ?? 0, tone: 'text-emerald-700' },
          { label: 'Rejected Qty', value: m.rejectedQuantity ?? 0, tone: 'text-rose-700' },
          { label: 'Open Discrepancies', value: m.openDiscrepancies ?? 0, tone: 'text-rose-700' },
          { label: 'Available Stock', value: m.inventory?.availableQuantity ?? 0, tone: 'text-brand-700' },
        ],
        actions: [
          { label: 'Create GRN', to: '/goods-receipts/new' },
          { label: 'Quality Inspections', to: '/goods-receipts/quality' },
          { label: 'Inventory Balances', to: '/inventory' },
          { label: 'Locations', to: '/inventory/locations' },
        ],
      };
    case 'production_manager':
      return {
        kpis: [
          { label: 'Active Requirements', value: m.activeRequirements ?? 0, tone: 'text-ink-primary' },
          { label: 'Ready', value: m.readyRequirements ?? 0, tone: 'text-emerald-700' },
          { label: 'Partially Ready', value: m.partiallyReadyRequirements ?? 0, tone: 'text-amber-700' },
          { label: 'Not Ready', value: m.notReadyRequirements ?? 0, tone: 'text-rose-700' },
          { label: 'Open Shortages', value: m.openShortages ?? 0, tone: 'text-rose-700' },
          { label: 'Active Reservations', value: m.reservations?.activeCount ?? 0, tone: 'text-brand-700' },
        ],
        actions: [
          { label: 'New Requirement', to: '/production/new' },
          { label: 'Production Readiness', to: '/production/readiness' },
          { label: 'Material Shortages', to: '/production/shortages' },
          { label: 'Reservations', to: '/inventory/reservations' },
        ],
      };
    case 'plant_manager':
      return {
        kpis: [
          { label: 'Stock Transactions', value: m.materialMovement?.totalTransactions ?? 0, tone: 'text-ink-primary' },
          { label: 'Total POs', value: m.procurement?.totalPurchaseOrders ?? 0, tone: 'text-brand-700' },
          { label: 'Pending PO Approvals', value: m.pendingActions?.pendingPoApprovals ?? 0, tone: 'text-amber-700' },
          { label: 'Available Stock', value: m.inventory?.availableQuantity ?? 0, tone: 'text-emerald-700' },
          { label: 'Ready Requirements', value: m.readiness?.readyCount ?? 0, tone: 'text-emerald-700' },
          { label: 'Open Shortages', value: m.openShortages ?? 0, tone: 'text-rose-700' },
        ],
        actions: [
          { label: 'PO Approval Queue', to: '/purchase-orders' },
          { label: 'Production Readiness', to: '/production/readiness' },
          { label: 'Inventory Balances', to: '/inventory' },
          { label: 'Material Shortages', to: '/production/shortages' },
        ],
      };
    default:
      return { kpis: [], actions: [] };
  }
}

export function DashboardPage() {
  const { user } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await dashboardService.getMyDashboard({ page, limit: 8 });
      setDashboard(data);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !dashboard) {
    return <LoadingState label="Loading operational dashboard..." />;
  }

  if (error) {
    return (
      <PageContainer title="Platform Overview" description="Role-based operational metrics.">
        <ErrorState title="Unable to load dashboard" message={error} onRetry={loadDashboard} />
      </PageContainer>
    );
  }

  const role = dashboard?.role || user?.role || 'admin';
  const metrics = dashboard?.metrics || {};
  const charts = dashboard?.charts || {};
  const { kpis, actions } = getRoleConfig(role, metrics);
  const activities = dashboard?.recentActivities || [];
  const pagination = dashboard?.activitiesPagination || { page: 1, limit: 8, total: 0, totalPages: 1 };

  return (
    <PageContainer
      title="Platform Overview"
      description={`${formatRoleLabel(role)} operational snapshot — live MongoDB metrics, zero sample data.`}
      actions={
        <Button variant="secondary" size="sm" leftIcon={RefreshCw} onClick={loadDashboard}>
          Refresh
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Quick Actions */}
        {actions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {actions.map((act) => (
              <Link key={act.to} to={act.to}>
                <Button variant="secondary" size="sm" rightIcon={ArrowRight}>
                  {act.label}
                </Button>
              </Link>
            ))}
          </div>
        )}

        {/* Role-specific KPI Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {kpis.map((kpi) => (
            <div
              key={kpi.label}
              className="rounded-panel border border-surface-border bg-white px-4 py-3.5 shadow-panel"
            >
              <p className="text-[11px] font-medium text-ink-muted">{kpi.label}</p>
              <p className={`mt-1 text-2xl font-semibold tabular-nums ${kpi.tone}`}>{kpi.value}</p>
            </div>
          ))}
        </div>

        {/* Role-specific Charts */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {charts.inventoryBreakdown && (
            <DistributionChart
              title="Inventory Allocation"
              description="Freely available vs. reserved verified stock."
              items={charts.inventoryBreakdown}
            />
          )}
          {charts.pendingItems && (
            <DistributionChart
              title="Pending Operational Items"
              description="Approvals, discrepancies, and shortages awaiting action."
              items={charts.pendingItems}
            />
          )}
          {charts.poStatusBreakdown && (
            <DistributionChart
              title="Purchase Order Breakdown"
              description="Distribution across procurement lifecycle statuses."
              items={charts.poStatusBreakdown}
            />
          )}
          {charts.gateStatusBreakdown && (
            <DistributionChart
              title="Gate Security Queue"
              description="Expected dispatches vs. arrival verification state."
              items={charts.gateStatusBreakdown}
            />
          )}
          {charts.qualityBreakdown && (
            <DistributionChart
              title="Quality Outcome Breakdown"
              description="Accepted, rejected, and damaged receipt quantities."
              items={charts.qualityBreakdown}
            />
          )}
          {charts.readinessBreakdown && (
            <DistributionChart
              title="Production Readiness Distribution"
              description="Evaluated strictly from available verified inventory."
              items={charts.readinessBreakdown}
            />
          )}
          {charts.movementBreakdown && (
            <DistributionChart
              title="Stock Movement Totals"
              description="Aggregate inbound vs. outbound ledger quantities."
              items={charts.movementBreakdown}
            />
          )}
        </div>

        {/* Paginated Recent Activity */}
        <Card className="overflow-hidden">
          <CardHeader>
            <div>
              <CardTitle>Recent Operational Activities</CardTitle>
              <CardDescription>Latest events relevant to {formatRoleLabel(role)}.</CardDescription>
            </div>
            {dashboard?.generatedAt && (
              <span className="text-[11px] text-ink-muted">
                Updated: {new Date(dashboard.generatedAt).toLocaleTimeString()}
              </span>
            )}
          </CardHeader>
          {activities.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No operational activities yet"
                description="Live procurement, gate, warehouse, and production events will appear here as teams record transactions."
                className="border-0 py-8"
              />
            </div>
          ) : (
            <>
              <TableContainer className="border-0 rounded-none shadow-none">
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Module</TableHeaderCell>
                      <TableHeaderCell>Reference</TableHeaderCell>
                      <TableHeaderCell>Summary</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell align="right">Timestamp</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {activities.map((item, idx) => (
                      <TableRow key={`${item.reference}-${idx}`}>
                        <TableCell className="text-xs font-medium whitespace-nowrap">{item.module}</TableCell>
                        <TableCell className="font-mono text-xs font-semibold whitespace-nowrap">{item.reference}</TableCell>
                        <TableCell className="text-xs text-ink-secondary">{item.summary}</TableCell>
                        <TableCell><StatusBadge status={String(item.status || '').toUpperCase()} /></TableCell>
                        <TableCell align="right" className="text-xs text-ink-muted whitespace-nowrap">
                          {item.timestamp ? new Date(item.timestamp).toLocaleString() : '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
              <Pagination
                page={pagination.page}
                totalPages={pagination.totalPages}
                totalItems={pagination.total}
                pageSize={pagination.limit}
                onPageChange={setPage}
              />
            </>
          )}
        </Card>
      </div>
    </PageContainer>
  );
}
