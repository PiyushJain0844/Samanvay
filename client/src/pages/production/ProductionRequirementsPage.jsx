import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Gauge, Info, Plus } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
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
  Tooltip,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { productionService } from '../../services/productionService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatDate } from '../../utils/purchaseOrders.js';

const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'approved', label: 'Approved' },
  { value: 'material_pending', label: 'Material Pending' },
  { value: 'ready_for_production', label: 'Ready for Production' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

export function ProductionRequirementsPage() {
  const { hasRole } = useAuth();
  const canCreate = hasRole('admin', 'production_manager');

  const [requirements, setRequirements] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await productionService.list({
        page,
        limit: 10,
        search,
        status: statusFilter,
        priority: priorityFilter,
      });
      setRequirements(res.requirements);
      setPagination(res.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, priorityFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const pageCounts = {
    draft: requirements.filter((r) => r.status === 'draft').length,
    submitted: requirements.filter((r) => r.status === 'submitted').length,
    approved: requirements.filter((r) => r.status === 'approved').length,
  };

  return (
    <PageContainer
      title="Production"
      description="Manage manufacturing production requirements, required material quantities, and approval workflows."
      actions={
        canCreate && (
          <Link to="/production/new">
            <Button leftIcon={Plus}>New Requirement</Button>
          </Link>
        )
      }
    >
      <div className="mb-4 flex flex-wrap gap-2 border-b border-surface-border pb-2 text-xs font-medium">
        <Link to="/production" className="rounded-control bg-brand-50 px-3 py-1.5 text-brand-700">
          Requirements
        </Link>
        <Link to="/production/readiness" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Readiness
        </Link>
        <Link to="/production/shortages" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Shortages
        </Link>
      </div>

      <div className="mb-4 flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p>
          Production requirements <span className="font-semibold">never create inventory</span>. Approved requirements feed material readiness evaluations against freely available verified stock.
        </p>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Matching Requirements', value: pagination.total, tone: 'text-ink-primary' },
          { label: 'Draft (Page)', value: pageCounts.draft, tone: 'text-ink-secondary' },
          { label: 'Submitted (Page)', value: pageCounts.submitted, tone: 'text-amber-700' },
          { label: 'Approved (Page)', value: pageCounts.approved, tone: 'text-emerald-700' },
        ].map((stat) => (
          <div key={stat.label} className="rounded-panel border border-surface-border bg-white px-4 py-3 shadow-panel">
            <p className="text-[11px] font-medium text-ink-muted">{stat.label}</p>
            <p className={`mt-1 text-xl font-semibold tabular-nums ${stat.tone}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-surface-border bg-slate-50/50 px-4 py-3 sm:px-5">
          <SearchFilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search req #, prod order #, product, or line..."
            hasActiveFilters={Boolean(statusFilter || priorityFilter)}
            onReset={() => {
              setSearchInput('');
              setSearch('');
              setStatusFilter('');
              setPriorityFilter('');
              setPage(1);
            }}
            filters={
              <>
                <Select
                  aria-label="Filter by status"
                  placeholder="All Statuses"
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                  options={STATUS_OPTIONS}
                  containerClassName="w-44"
                />
                <Select
                  aria-label="Filter by priority"
                  placeholder="All Priorities"
                  value={priorityFilter}
                  onChange={(e) => { setPriorityFilter(e.target.value); setPage(1); }}
                  options={PRIORITY_OPTIONS}
                  containerClassName="w-36"
                />
              </>
            }
          />
        </div>

        {loading ? (
          <div className="p-6"><LoadingState label="Loading production requirements..." className="border-0 py-8" /></div>
        ) : error ? (
          <div className="p-6"><ErrorState title="Unable to load production requirements" message={error} onRetry={loadData} /></div>
        ) : requirements.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Gauge}
              title="No production requirements yet"
              description="Draft a production requirement with required materials to submit for approval and readiness checks."
              className="border-0 py-10"
            />
          </div>
        ) : (
          <>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Requirement #</TableHeaderCell>
                    <TableHeaderCell>Product / Order</TableHeaderCell>
                    <TableHeaderCell>Line</TableHeaderCell>
                    <TableHeaderCell align="right">Planned Qty</TableHeaderCell>
                    <TableHeaderCell align="right">Materials</TableHeaderCell>
                    <TableHeaderCell>Start Date</TableHeaderCell>
                    <TableHeaderCell>Priority</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell align="right">Action</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {requirements.map((req) => (
                    <TableRow key={req.id} interactive>
                      <TableCell className="font-mono text-xs font-semibold whitespace-nowrap">
                        <Link to={`/production/${req.id}`} className="hover:text-brand-600 hover:underline">
                          {req.requirementNumber}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <p className="text-xs font-medium text-ink-primary">{req.productName}</p>
                        <p className="font-mono text-[11px] text-ink-muted">{req.productionOrderNumber}</p>
                      </TableCell>
                      <TableCell className="text-xs">{req.productionLine || '—'}</TableCell>
                      <TableCell align="right" className="tabular-nums text-xs font-medium">{req.plannedProductionQuantity}</TableCell>
                      <TableCell align="right" className="tabular-nums text-xs">{req.materialRequirements?.length ?? 0}</TableCell>
                      <TableCell className="text-xs whitespace-nowrap">{formatDate(req.plannedStartDate)}</TableCell>
                      <TableCell><StatusBadge status={req.priority?.toUpperCase()} /></TableCell>
                      <TableCell><StatusBadge status={req.status?.toUpperCase()} /></TableCell>
                      <TableCell align="right">
                        <Tooltip content="View details">
                          <Link to={`/production/${req.id}`}>
                            <Button variant="ghost" size="iconSm" aria-label={`View ${req.requirementNumber}`}>
                              <Eye className="h-4 w-4" />
                            </Button>
                          </Link>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <Pagination page={pagination.page} totalPages={pagination.totalPages} totalItems={pagination.total} pageSize={pagination.limit} onPageChange={setPage} />
          </>
        )}
      </Card>
    </PageContainer>
  );
}
