import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, Gauge, Info, RefreshCw } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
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
  Tooltip,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { productionService } from '../../services/productionService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatDate } from '../../utils/purchaseOrders.js';

const READINESS_FILTER_OPTIONS = [
  { value: 'ready', label: 'Ready' },
  { value: 'partially_ready', label: 'Partially Ready' },
  { value: 'not_ready', label: 'Not Ready' },
];

const PRIORITY_OPTIONS = [
  { value: 'urgent', label: 'Urgent' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

export function ProductionReadinessPage() {
  const { hasRole } = useAuth();
  const canEvaluate = hasRole('admin', 'production_manager', 'plant_manager');

  const [summary, setSummary] = useState({
    totalRequirements: 0,
    readyCount: 0,
    partiallyReadyCount: 0,
    notReadyCount: 0,
    totalShortageLines: 0,
  });
  const [requirements, setRequirements] = useState([]);
  const [calculatedAt, setCalculatedAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState('');
  const [recalcId, setRecalcId] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [readinessFilter, setReadinessFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [detailItem, setDetailItem] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await productionService.getReadinessDashboard({
        search,
        readinessStatus: readinessFilter,
        priority: priorityFilter,
      });
      setSummary(data.summary);
      setRequirements(data.requirements || []);
      setCalculatedAt(data.calculatedAt || null);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [search, readinessFilter, priorityFilter]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function handleRecalculate(requirementId) {
    setRecalcId(requirementId);
    setActionError('');
    setActionMsg('');
    try {
      const updated = await productionService.recalculateReadiness(requirementId);
      setActionMsg(
        `Recalculated ${updated.requirementNumber}: ${updated.readinessStatus.replace(/_/g, ' ')} (${updated.readinessPercentage}%).`
      );
      if (detailItem?.requirementId === requirementId) setDetailItem(updated);
      await loadDashboard();
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setRecalcId('');
    }
  }

  return (
    <PageContainer
      title="Production – Readiness"
      description="Real-time material sufficiency evaluated strictly against freely available verified inventory across all warehouses."
      actions={
        <Button variant="secondary" size="sm" leftIcon={RefreshCw} onClick={loadDashboard}>
          Refresh
        </Button>
      }
    >
      <div className="mb-4 flex flex-wrap gap-2 border-b border-surface-border pb-2 text-xs font-medium">
        <Link to="/production" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Requirements
        </Link>
        <Link to="/production/readiness" className="rounded-control bg-brand-50 px-3 py-1.5 text-brand-700">
          Readiness
        </Link>
        <Link to="/production/shortages" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Shortages
        </Link>
      </div>

      <div className="mb-4 flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p>
          Readiness uses <span className="font-semibold">actual available verified stock only</span> (never POs, dispatches, gate arrivals, unposted GRNs, or rejected/damaged quantities). Requirements compete in priority order with <span className="font-semibold">zero double-counting</span>.
        </p>
      </div>

      {actionError && (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-control border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}
      {actionMsg && (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-control border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionMsg}</span>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Total Evaluated', value: summary.totalRequirements, tone: 'text-ink-primary' },
          { label: 'Ready', value: summary.readyCount, tone: 'text-emerald-700' },
          { label: 'Partially Ready', value: summary.partiallyReadyCount, tone: 'text-amber-700' },
          { label: 'Not Ready', value: summary.notReadyCount, tone: 'text-rose-700' },
        ].map((stat) => (
          <div key={stat.label} className="rounded-panel border border-surface-border bg-white px-4 py-3 shadow-panel">
            <p className="text-[11px] font-medium text-ink-muted">{stat.label}</p>
            <p className={`mt-1 text-xl font-semibold tabular-nums ${stat.tone}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border bg-slate-50/50 px-4 py-3 sm:px-5">
          <SearchFilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search requirement #, order #, or product..."
            hasActiveFilters={Boolean(readinessFilter || priorityFilter)}
            onReset={() => {
              setSearchInput('');
              setSearch('');
              setReadinessFilter('');
              setPriorityFilter('');
            }}
            filters={
              <>
                <Select
                  aria-label="Filter by readiness status"
                  placeholder="All Readiness"
                  value={readinessFilter}
                  onChange={(e) => setReadinessFilter(e.target.value)}
                  options={READINESS_FILTER_OPTIONS}
                  containerClassName="w-40"
                />
                <Select
                  aria-label="Filter by priority"
                  placeholder="All Priorities"
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  options={PRIORITY_OPTIONS}
                  containerClassName="w-36"
                />
              </>
            }
          />
          {calculatedAt && (
            <span className="text-[11px] text-ink-muted">
              Calculated: {new Date(calculatedAt).toLocaleString()}
            </span>
          )}
        </div>

        {loading ? (
          <div className="p-6"><LoadingState label="Calculating production readiness..." className="border-0 py-8" /></div>
        ) : error ? (
          <div className="p-6"><ErrorState title="Unable to calculate readiness" message={error} onRetry={loadDashboard} /></div>
        ) : requirements.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Gauge}
              title="No approved requirements to evaluate"
              description="Approve a production requirement to evaluate material readiness against live warehouse inventory."
              className="border-0 py-10"
            />
          </div>
        ) : (
          <TableContainer className="border-0 rounded-none shadow-none">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Requirement #</TableHeaderCell>
                  <TableHeaderCell>Product</TableHeaderCell>
                  <TableHeaderCell>Priority</TableHeaderCell>
                  <TableHeaderCell>Start Date</TableHeaderCell>
                  <TableHeaderCell align="right">Materials Ready</TableHeaderCell>
                  <TableHeaderCell align="right">Readiness %</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell align="right">Actions</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {requirements.map((item) => (
                  <TableRow key={item.requirementId} interactive>
                    <TableCell className="font-mono text-xs font-semibold whitespace-nowrap">
                      {item.requirementNumber}
                    </TableCell>
                    <TableCell>
                      <p className="text-xs font-medium text-ink-primary">{item.productName}</p>
                      <p className="font-mono text-[11px] text-ink-muted">{item.productionOrderNumber}</p>
                    </TableCell>
                    <TableCell><StatusBadge status={item.priority?.toUpperCase()} /></TableCell>
                    <TableCell className="text-xs whitespace-nowrap">{formatDate(item.plannedStartDate)}</TableCell>
                    <TableCell align="right" className="tabular-nums text-xs">
                      {item.readyMaterialsCount} / {item.totalMaterials}
                    </TableCell>
                    <TableCell align="right" className="tabular-nums text-xs font-semibold">
                      {item.readinessPercentage}%
                    </TableCell>
                    <TableCell><StatusBadge status={item.readinessStatus?.toUpperCase()} /></TableCell>
                    <TableCell align="right" className="whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Tooltip content="View material breakdown">
                          <Button variant="ghost" size="iconSm" aria-label={`Inspect readiness ${item.requirementNumber}`} onClick={() => setDetailItem(item)}>
                            <Eye className="h-4 w-4" />
                          </Button>
                        </Tooltip>
                        {canEvaluate && (
                          <Tooltip content="Recalculate & persist shortages">
                            <Button
                              variant="ghost"
                              size="iconSm"
                              aria-label={`Recalculate ${item.requirementNumber}`}
                              loading={recalcId === item.requirementId}
                              onClick={() => handleRecalculate(item.requirementId)}
                            >
                              <RefreshCw className="h-4 w-4" />
                            </Button>
                          </Tooltip>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Card>

      <Modal
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        size="lg"
        title={detailItem ? `Readiness – ${detailItem.requirementNumber}` : ''}
        description={detailItem ? `${detailItem.productName} • ${detailItem.readinessPercentage}% ready` : ''}
      >
        {detailItem && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <StatusBadge status={detailItem.readinessStatus?.toUpperCase()} />
              <span className="text-ink-muted">
                Last calculated: {detailItem.lastCalculatedAt ? new Date(detailItem.lastCalculatedAt).toLocaleString() : '—'}
              </span>
            </div>

            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Material</TableHeaderCell>
                    <TableHeaderCell align="right">Required</TableHeaderCell>
                    <TableHeaderCell align="right">Own Resv.</TableHeaderCell>
                    <TableHeaderCell align="right">Avail Alloc.</TableHeaderCell>
                    <TableHeaderCell align="right">Shortage</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {detailItem.materials.map((m) => (
                    <TableRow key={m.material}>
                      <TableCell>
                        <p className="font-mono text-xs font-semibold">{m.materialCodeSnapshot}</p>
                        <p className="text-[11px] text-ink-muted">{m.materialNameSnapshot}</p>
                      </TableCell>
                      <TableCell align="right" className="tabular-nums text-xs">{m.remainingRequiredQuantity} {m.unitOfMeasurement}</TableCell>
                      <TableCell align="right" className="tabular-nums text-xs text-brand-700">{m.ownReservedQuantity}</TableCell>
                      <TableCell align="right" className="tabular-nums text-xs text-emerald-700">{m.allocatedAvailableQuantity}</TableCell>
                      <TableCell align="right" className="tabular-nums text-xs font-semibold text-rose-700">{m.shortageQuantity}</TableCell>
                      <TableCell>
                        <StatusBadge status={m.readinessStatus === 'ready' ? 'READY' : 'SHORT'} label={m.readinessStatus === 'ready' ? 'Ready' : 'Shortage'} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            {canEvaluate && (
              <div className="flex justify-end">
                <Button
                  size="sm"
                  leftIcon={RefreshCw}
                  loading={recalcId === detailItem.requirementId}
                  onClick={() => handleRecalculate(detailItem.requirementId)}
                >
                  Recalculate Now
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </PageContainer>
  );
}
