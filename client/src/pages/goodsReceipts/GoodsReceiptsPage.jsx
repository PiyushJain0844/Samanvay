import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, Eye, Info, Plus } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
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
import { goodsReceiptService } from '../../services/goodsReceiptService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatDate } from '../../utils/purchaseOrders.js';

const STATUS_FILTER_OPTIONS = [
  { value: 'draft', label: 'Draft' },
  { value: 'under_verification', label: 'Under Verification' },
  { value: 'posted', label: 'Posted' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function GoodsReceiptsPage() {
  const { hasRole } = useAuth();
  const canCreate = hasRole('admin', 'warehouse_staff');

  const [receipts, setReceipts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadReceipts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await goodsReceiptService.list({
        page,
        limit: 10,
        search,
        receiptStatus: statusFilter,
        fromDate,
        toDate,
      });
      setReceipts(result.goodsReceipts);
      setPagination(result.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, fromDate, toDate]);

  useEffect(() => {
    loadReceipts();
  }, [loadReceipts]);

  const pageCounts = {
    pending: receipts.filter((r) => ['draft', 'under_verification'].includes(r.receiptStatus)).length,
    posted: receipts.filter((r) => r.receiptStatus === 'posted').length,
    acceptedTotal: receipts.reduce((sum, r) => sum + (r.totals?.acceptedQuantity || 0), 0),
  };

  const hasActiveFilters = Boolean(statusFilter || fromDate || toDate);

  return (
    <PageContainer
      title="Goods Receipts"
      description="Count physically received quantities against verified gate arrivals, record quality discrepancies, and post accepted receipts once."
      actions={
        canCreate && (
          <Link to="/goods-receipts/new">
            <Button leftIcon={Plus}>Create GRN</Button>
          </Link>
        )
      }
    >
      <div className="mb-4 flex flex-wrap gap-2 border-b border-surface-border pb-2 text-xs font-medium">
        <Link
          to="/goods-receipts"
          className="rounded-control bg-brand-50 px-3 py-1.5 text-brand-700"
        >
          Receipts
        </Link>
        <Link
          to="/goods-receipts/quality"
          className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary"
        >
          Quality Inspections
        </Link>
        <Link
          to="/goods-receipts/discrepancies"
          className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary"
        >
          Discrepancies
        </Link>
      </div>

      <div className="mb-4 flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p>
          Preparing a Goods Receipt <span className="font-semibold">does not increase inventory</span>. Only <span className="font-semibold">accepted quantities</span> from successfully posted GRNs feed the subsequent inventory posting workflow.
        </p>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Matching GRNs', value: pagination.total, tone: 'text-ink-primary' },
          { label: 'Draft / In Check (Page)', value: pageCounts.pending, tone: 'text-amber-700' },
          { label: 'Posted (Page)', value: pageCounts.posted, tone: 'text-emerald-700' },
          { label: 'Accepted Qty (Page)', value: pageCounts.acceptedTotal, tone: 'text-brand-700' },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-panel border border-surface-border bg-white px-4 py-3 shadow-panel"
          >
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
            searchPlaceholder="Search GRN #, gate entry #, dispatch #, PO #, or supplier..."
            hasActiveFilters={hasActiveFilters}
            onReset={() => {
              setSearchInput('');
              setSearch('');
              setStatusFilter('');
              setFromDate('');
              setToDate('');
              setPage(1);
            }}
            filters={
              <>
                <Select
                  aria-label="Filter by receipt status"
                  placeholder="All Statuses"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  options={STATUS_FILTER_OPTIONS}
                  containerClassName="w-44"
                />
                <Input
                  type="date"
                  aria-label="From date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  containerClassName="w-36"
                />
                <Input
                  type="date"
                  aria-label="To date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  containerClassName="w-36"
                />
              </>
            }
          />
        </div>

        {loading ? (
          <div className="p-6">
            <LoadingState label="Loading goods receipts..." className="border-0 py-8" />
          </div>
        ) : error ? (
          <div className="p-6">
            <ErrorState title="Unable to load goods receipts" message={error} onRetry={loadReceipts} />
          </div>
        ) : receipts.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ClipboardCheck}
              title={search || hasActiveFilters ? 'No matching goods receipts' : 'No goods receipts recorded yet'}
              description="Prepare a GRN from a verified gate arrival to begin warehouse physical counting and reconciliation."
              className="border-0 py-10"
            />
          </div>
        ) : (
          <>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>GRN #</TableHeaderCell>
                    <TableHeaderCell>Gate / PO Ref</TableHeaderCell>
                    <TableHeaderCell>Supplier</TableHeaderCell>
                    <TableHeaderCell>Received Date</TableHeaderCell>
                    <TableHeaderCell align="right">Physically Received</TableHeaderCell>
                    <TableHeaderCell align="right">Accepted</TableHeaderCell>
                    <TableHeaderCell align="right">Rej / Dmg</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell align="right">Action</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {receipts.map((grn) => (
                    <TableRow key={grn.id} interactive>
                      <TableCell className="font-mono text-xs font-semibold text-ink-primary whitespace-nowrap">
                        <Link
                          to={`/goods-receipts/${grn.id}`}
                          className="hover:text-brand-600 hover:underline"
                        >
                          {grn.grnNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="font-mono text-xs whitespace-nowrap">
                        <p>{grn.gateEntryNumberSnapshot}</p>
                        <p className="text-ink-muted">{grn.poNumberSnapshot}</p>
                      </TableCell>
                      <TableCell>{grn.supplierNameSnapshot}</TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {formatDate(grn.receivedDate)}
                      </TableCell>
                      <TableCell align="right" className="tabular-nums font-medium text-ink-primary">
                        {grn.totals?.currentReceivedQuantity ?? 0}
                      </TableCell>
                      <TableCell align="right" className="tabular-nums font-semibold text-emerald-700">
                        {grn.totals?.acceptedQuantity ?? 0}
                      </TableCell>
                      <TableCell align="right" className="tabular-nums text-xs text-rose-700">
                        {(grn.totals?.rejectedQuantity ?? 0) + (grn.totals?.damagedQuantity ?? 0)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={grn.receiptStatus?.toUpperCase()} />
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip content="View reconciliation">
                          <Link to={`/goods-receipts/${grn.id}`}>
                            <Button
                              variant="ghost"
                              size="iconSm"
                              aria-label={`View ${grn.grnNumber}`}
                            >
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
    </PageContainer>
  );
}
