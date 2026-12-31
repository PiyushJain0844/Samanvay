import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Eye, Info } from 'lucide-react';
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
import { shortageService } from '../../services/shortageService.js';
import { extractApiError } from '../../services/apiClient.js';

const STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'procurement_initiated', label: 'Procurement Initiated' },
  { value: 'partially_resolved', label: 'Partially Resolved' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
];

const PRIORITY_OPTIONS = [
  { value: 'urgent', label: 'Urgent' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

export function ShortagesPage() {
  const [summary, setSummary] = useState({
    totalOpen: 0,
    criticalCount: 0,
    procurementCount: 0,
    partiallyResolvedCount: 0,
    resolvedCount: 0,
  });
  const [shortages, setShortages] = useState([]);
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
      const res = await shortageService.list({
        page,
        limit: 10,
        search,
        shortageStatus: statusFilter,
        priority: priorityFilter,
      });
      setSummary(res.summary);
      setShortages(res.shortages);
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

  return (
    <PageContainer
      title="Production – Shortages"
      description="Track actionable material shortfalls derived strictly from verified available inventory, link procurement orders, and manage resolutions."
    >
      <div className="mb-4 flex flex-wrap gap-2 border-b border-surface-border pb-2 text-xs font-medium">
        <Link to="/production" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Requirements
        </Link>
        <Link to="/production/readiness" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Readiness
        </Link>
        <Link to="/production/shortages" className="rounded-control bg-brand-50 px-3 py-1.5 text-brand-700">
          Shortages
        </Link>
      </div>

      <div className="mb-4 flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p>
          Supplier dispatches and unposted goods receipts <span className="font-semibold">never reduce shortages</span>. Only actual available verified inventory reduces or resolves material shortfalls.
        </p>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { label: 'Total Open', value: summary.totalOpen, tone: 'text-amber-700' },
          { label: 'Critical / Urgent', value: summary.criticalCount, tone: 'text-rose-700' },
          { label: 'Under Procurement', value: summary.procurementCount, tone: 'text-brand-700' },
          { label: 'Partially Resolved', value: summary.partiallyResolvedCount, tone: 'text-amber-700' },
          { label: 'Resolved', value: summary.resolvedCount, tone: 'text-emerald-700' },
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
            searchPlaceholder="Search shortage #, req #, material, or PO #..."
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
                  aria-label="Filter by shortage status"
                  placeholder="All Statuses"
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                  options={STATUS_OPTIONS}
                  containerClassName="w-48"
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
          <div className="p-6"><LoadingState label="Loading material shortages..." className="border-0 py-8" /></div>
        ) : error ? (
          <div className="p-6"><ErrorState title="Unable to load shortages" message={error} onRetry={loadData} /></div>
        ) : shortages.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={AlertTriangle}
              title="No material shortages found"
              description="Shortages are created automatically when production readiness detects insufficient available stock."
              className="border-0 py-10"
            />
          </div>
        ) : (
          <>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Shortage #</TableHeaderCell>
                    <TableHeaderCell>Requirement #</TableHeaderCell>
                    <TableHeaderCell>Material</TableHeaderCell>
                    <TableHeaderCell align="right">Req / Avail / Short</TableHeaderCell>
                    <TableHeaderCell>Linked PO</TableHeaderCell>
                    <TableHeaderCell>Priority</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell align="right">Action</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {shortages.map((s) => (
                    <TableRow key={s.id} interactive>
                      <TableCell className="font-mono text-xs font-semibold whitespace-nowrap">
                        <Link to={`/production/shortages/${s.id}`} className="hover:text-brand-600 hover:underline">
                          {s.shortageNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{s.requirementNumberSnapshot}</TableCell>
                      <TableCell>
                        <p className="font-mono text-xs font-semibold">{s.materialCodeSnapshot}</p>
                        <p className="text-xs text-ink-muted">{s.materialNameSnapshot}</p>
                      </TableCell>
                      <TableCell align="right" className="tabular-nums text-xs whitespace-nowrap">
                        {s.requiredQuantity} / {s.availableQuantity} / <span className="font-semibold text-rose-700">{s.shortageQuantity} {s.unitOfMeasurement}</span>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-ink-muted">{s.linkedPoNumberSnapshot || '—'}</TableCell>
                      <TableCell><StatusBadge status={s.priority?.toUpperCase()} /></TableCell>
                      <TableCell><StatusBadge status={s.shortageStatus?.toUpperCase()} /></TableCell>
                      <TableCell align="right">
                        <Tooltip content="Manage shortage">
                          <Link to={`/production/shortages/${s.id}`}>
                            <Button variant="ghost" size="iconSm" aria-label={`View shortage ${s.shortageNumber}`}>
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
