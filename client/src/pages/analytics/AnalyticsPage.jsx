import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Download } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button, ErrorState, Input, LoadingState } from '../../components/ui/index.js';
import { BarChartCard, DonutChartCard, LineChartCard } from '../../components/charts/AnalyticsCharts.jsx';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { analyticsService } from '../../services/analyticsService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';

const ALL_TABS = [
  { key: 'procurement', label: 'Procurement', roles: ['admin', 'purchase_manager', 'plant_manager'] },
  { key: 'suppliers', label: 'Suppliers', roles: ['admin', 'purchase_manager', 'plant_manager'] },
  { key: 'gate', label: 'Gate', roles: ['admin', 'gate_staff', 'warehouse_staff', 'plant_manager'] },
  { key: 'warehouse', label: 'Warehouse', roles: ['admin', 'purchase_manager', 'warehouse_staff', 'production_manager', 'plant_manager'] },
  { key: 'inventory', label: 'Inventory', roles: ['admin', 'purchase_manager', 'warehouse_staff', 'production_manager', 'plant_manager'] },
  { key: 'production', label: 'Production', roles: ['admin', 'production_manager', 'plant_manager'] },
  { key: 'shortages', label: 'Shortages', roles: ['admin', 'production_manager', 'plant_manager'] },
];

function KpiGrid({ items }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((kpi) => (
        <div key={kpi.label} className="rounded-panel border border-surface-border bg-white px-4 py-3 shadow-panel">
          <p className="text-[11px] font-medium text-ink-muted">{kpi.label}</p>
          <p className={`mt-1 text-xl font-semibold tabular-nums ${kpi.tone || 'text-ink-primary'}`}>{kpi.value}</p>
        </div>
      ))}
    </div>
  );
}

export function AnalyticsPage() {
  const { user } = useAuth();
  const allowedTabs = useMemo(
    () => ALL_TABS.filter((t) => !user?.role || t.roles.includes(user.role)),
    [user?.role]
  );

  const [activeTab, setActiveTab] = useState(allowedTabs[0]?.key || 'procurement');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.some((t) => t.key === activeTab)) {
      setActiveTab(allowedTabs[0].key);
    }
  }, [allowedTabs, activeTab]);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await analyticsService.fetchModule(activeTab, { fromDate, toDate });
      setData(res);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [activeTab, fromDate, toDate]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const m = data?.metrics || {};
  const c = data?.charts || {};

  return (
    <PageContainer
      title="Reports"
      description="Operational analytics and real-time plant performance visualizations across procurement, gate, warehouse, inventory, and production."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link to="/reports/exports">
            <Button size="sm" leftIcon={Download}>
              Export Center
            </Button>
          </Link>
          <Button variant="secondary" size="sm" leftIcon={RefreshCw} onClick={loadAnalytics}>
            Refresh
          </Button>
        </div>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-surface-border pb-3">
        <div className="flex flex-wrap gap-1.5 text-xs font-medium">
          {allowedTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`rounded-control px-3 py-1.5 transition-colors ${
                activeTab === tab.key
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" aria-label="From date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} containerClassName="w-36" />
          <Input type="date" aria-label="To date" value={toDate} onChange={(e) => setToDate(e.target.value)} containerClassName="w-36" />
          {(fromDate || toDate) && (
            <Button variant="ghost" size="sm" onClick={() => { setFromDate(''); setToDate(''); }}>
              Reset
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingState label="Aggregating operational analytics..." />
      ) : error ? (
        <ErrorState title="Unable to load analytics" message={error} onRetry={loadAnalytics} />
      ) : (
        <div className="space-y-6">
          {activeTab === 'procurement' && (
            <>
              <KpiGrid items={[
                { label: 'Total POs (Excl. Cancelled)', value: m.totalOrders ?? 0 },
                { label: 'Total Ordered Value', value: (m.totalOrderedValue ?? 0).toLocaleString(), tone: 'text-brand-700' },
                { label: 'Pending Approval Value', value: (m.pendingApprovalValue ?? 0).toLocaleString(), tone: 'text-amber-700' },
                { label: 'Avg Approval (hrs)', value: m.avgApprovalDurationHours ?? 0 },
                { label: 'Awaiting Dispatch', value: m.ordersAwaitingDispatch ?? 0, tone: 'text-brand-700' },
                { label: 'Delayed Orders', value: m.delayedOrders ?? 0, tone: 'text-rose-700' },
              ]} />
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <BarChartCard title="Purchase Orders by Status" data={c.ordersByStatus || []} />
                <DonutChartCard title="PO Status Share" data={c.ordersByStatus || []} />
              </div>
            </>
          )}

          {activeTab === 'suppliers' && (
            <>
              <KpiGrid items={[
                { label: 'Total Dispatches', value: m.totalDispatches ?? 0 },
                { label: 'On-Time Dispatch %', value: `${m.onTimeDispatchPct ?? 0}%`, tone: 'text-emerald-700' },
                { label: 'Delayed Dispatches', value: m.delayedDispatches ?? 0, tone: 'text-rose-700' },
                { label: 'Qty Discrepancies', value: m.quantityDiscrepancies ?? 0, tone: 'text-amber-700' },
                { label: 'Rejection Frequency %', value: `${m.rejectionFrequencyPct ?? 0}%`, tone: 'text-rose-700' },
              ]} />
              <BarChartCard title="Supplier Dispatch Volume" description="Top suppliers by non-cancelled dispatches." data={c.supplierTrends || []} />
            </>
          )}

          {activeTab === 'gate' && (
            <>
              <KpiGrid items={[
                { label: 'Total Gate Arrivals', value: m.totalArrivals ?? 0 },
                { label: 'Verified Arrivals', value: m.verifiedCount ?? 0, tone: 'text-emerald-700' },
                { label: 'Verification Rate %', value: `${m.verificationRatePct ?? 0}%`, tone: 'text-brand-700' },
                { label: 'Discrepancies', value: m.discrepancyCount ?? 0, tone: 'text-amber-700' },
                { label: 'Rejected at Gate', value: m.rejectedAtGateCount ?? 0, tone: 'text-rose-700' },
              ]} />
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <LineChartCard title="Daily Gate Arrivals Trend" data={c.dailyTrend || []} />
                <DonutChartCard title="Verification Outcome Share" data={c.verificationBreakdown || []} />
              </div>
            </>
          )}

          {activeTab === 'warehouse' && (
            <>
              <KpiGrid items={[
                { label: 'Total GRNs (Excl. Cancelled)', value: m.totalReceipts ?? 0 },
                { label: 'Accepted Qty', value: m.acceptedQuantity ?? 0, tone: 'text-emerald-700' },
                { label: 'Rejected Qty', value: m.rejectedQuantity ?? 0, tone: 'text-rose-700' },
                { label: 'Damaged Qty', value: m.damagedQuantity ?? 0, tone: 'text-amber-700' },
                { label: 'Avg Receiving (hrs)', value: m.avgReceivingDurationHours ?? 0 },
                { label: 'Pending Inspections', value: m.pendingInspections ?? 0, tone: 'text-amber-700' },
              ]} />
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <DonutChartCard title="Quality Outcome Breakdown" data={c.qualityBreakdown || []} />
                <LineChartCard title="Discrepancy Trend" data={c.discrepancyTrend || []} />
              </div>
            </>
          )}

          {activeTab === 'inventory' && (
            <>
              <KpiGrid items={[
                { label: `Inventory Value (${m.valuedSkuCount ?? 0}/${m.totalSkuCount ?? 0} priced)`, value: (m.totalInventoryValue ?? 0).toLocaleString(), tone: 'text-brand-700' },
                { label: 'Available Stock', value: m.availableQuantity ?? 0, tone: 'text-emerald-700' },
                { label: 'Reserved Stock', value: m.reservedQuantity ?? 0, tone: 'text-amber-700' },
                { label: 'Low-Stock SKUs', value: m.lowStockCount ?? 0, tone: 'text-rose-700' },
                { label: 'Overstock SKUs', value: m.overstockCount ?? 0, tone: 'text-amber-700' },
              ]} />
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <DonutChartCard title="Available vs. Reserved Stock" data={c.allocationBreakdown || []} />
                <LineChartCard title="Stock Movement Volume Trend" data={c.movementTrend || []} />
              </div>
            </>
          )}

          {activeTab === 'production' && (
            <>
              <KpiGrid items={[
                { label: 'Active Requirements', value: m.totalRequirements ?? 0 },
                { label: 'Ready', value: m.readyCount ?? 0, tone: 'text-emerald-700' },
                { label: 'Partially Ready', value: m.partiallyReadyCount ?? 0, tone: 'text-amber-700' },
                { label: 'Not Ready', value: m.notReadyCount ?? 0, tone: 'text-rose-700' },
                { label: 'Reservation Utilisation %', value: `${m.reservationUtilisationPct ?? 0}%`, tone: 'text-brand-700' },
              ]} />
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <DonutChartCard title="Readiness Distribution" data={c.readinessBreakdown || []} />
                <LineChartCard title="Material Shortage Trend" data={c.shortageTrend || []} />
              </div>
            </>
          )}

          {activeTab === 'shortages' && (
            <>
              <KpiGrid items={[
                { label: 'Total Shortages', value: m.totalShortages ?? 0 },
                { label: 'Resolved / Closed', value: m.resolvedCount ?? 0, tone: 'text-emerald-700' },
                { label: 'Resolution Rate %', value: `${m.resolutionRatePct ?? 0}%`, tone: 'text-brand-700' },
              ]} />
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <BarChartCard title="Shortages by Status" data={c.byStatus || []} />
                <BarChartCard title="Top Shortage Materials" data={c.topMaterials || []} />
              </div>
            </>
          )}

          {data?.definitions && Object.keys(data.definitions).length > 0 && (
            <div className="rounded-panel border border-surface-border bg-slate-50 p-3.5 text-[11px] text-ink-muted space-y-1">
              <p className="font-semibold text-ink-secondary">Metric Definitions</p>
              {Object.entries(data.definitions).map(([k, v]) => (
                <p key={k}><span className="font-mono">{k}:</span> {v}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </PageContainer>
  );
}
