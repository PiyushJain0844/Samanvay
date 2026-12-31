import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Info, Plus, Truck } from 'lucide-react';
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
import { dispatchService } from '../../services/dispatchService.js';
import { supplierService } from '../../services/supplierService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { DISPATCH_SORT_OPTIONS, DISPATCH_STATUS_OPTIONS } from '../../utils/dispatches.js';
import { formatDate } from '../../utils/purchaseOrders.js';

export function DispatchesPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole('admin', 'purchase_manager');
  const canLoadSuppliers = hasRole(
    'admin',
    'purchase_manager',
    'gate_staff',
    'warehouse_staff',
    'plant_manager'
  );

  const [dispatches, setDispatches] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [supplierOptions, setSupplierOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortValue, setSortValue] = useState('createdAt:desc');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!canLoadSuppliers) return;
    supplierService
      .list({ limit: 100 })
      .then((res) =>
        setSupplierOptions(
          res.suppliers.map((sup) => ({
            value: sup.id,
            label: `${sup.supplierCode} – ${sup.companyName}`,
          }))
        )
      )
      .catch(() => setSupplierOptions([]));
  }, [canLoadSuppliers]);

  const loadDispatches = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sortBy, sortOrder] = sortValue.split(':');
      const result = await dispatchService.list({
        page,
        limit: 10,
        search,
        supplierId: supplierFilter,
        dispatchStatus: statusFilter,
        fromDate,
        toDate,
        sortBy,
        sortOrder,
      });
      setDispatches(result.dispatches);
      setPagination(result.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, supplierFilter, statusFilter, fromDate, toDate, sortValue]);

  useEffect(() => {
    loadDispatches();
  }, [loadDispatches]);

  function handleReset() {
    setSearchInput('');
    setSearch('');
    setStatusFilter('');
    setSupplierFilter('');
    setFromDate('');
    setToDate('');
    setSortValue('createdAt:desc');
    setPage(1);
  }

  const hasActiveFilters = Boolean(
    statusFilter || supplierFilter || fromDate || toDate || sortValue !== 'createdAt:desc'
  );

  return (
    <PageContainer
      title="Dispatches"
      description="Track advance supplier shipments, vehicle numbers, invoices, and expected gate arrival dates."
      actions={
        canManage && (
          <Link to="/dispatches/new">
            <Button leftIcon={Plus}>Record Dispatch</Button>
          </Link>
        )
      }
    >
      <div className="mb-4 flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p>
          Supplier dispatches provide in-transit visibility only and <span className="font-semibold">never increase available inventory</span>.
        </p>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-surface-border bg-slate-50/50 px-4 py-3 sm:px-5 space-y-2.5">
          <SearchFilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search dispatch #, PO #, vehicle, or invoice..."
            hasActiveFilters={hasActiveFilters}
            onReset={handleReset}
            filters={
              <>
                <Select
                  aria-label="Filter by dispatch status"
                  placeholder="All Statuses"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  options={DISPATCH_STATUS_OPTIONS}
                  containerClassName="w-40"
                />
                {canLoadSuppliers && (
                  <Select
                    aria-label="Filter by supplier"
                    placeholder="All Suppliers"
                    value={supplierFilter}
                    onChange={(e) => {
                      setSupplierFilter(e.target.value);
                      setPage(1);
                    }}
                    options={supplierOptions}
                    containerClassName="w-44"
                  />
                )}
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
                <Select
                  aria-label="Sort dispatches"
                  value={sortValue}
                  onChange={(e) => {
                    setSortValue(e.target.value);
                    setPage(1);
                  }}
                  options={DISPATCH_SORT_OPTIONS}
                  containerClassName="w-48"
                />
              </>
            }
          />
        </div>

        {loading ? (
          <div className="p-6">
            <LoadingState label="Loading dispatches..." className="border-0 py-8" />
          </div>
        ) : error ? (
          <div className="p-6">
            <ErrorState title="Unable to load dispatches" message={error} onRetry={loadDispatches} />
          </div>
        ) : dispatches.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Truck}
              title={search || hasActiveFilters ? 'No matching dispatches' : 'No supplier dispatches recorded'}
              description={
                search || hasActiveFilters
                  ? 'Clear filters or search with another dispatch number, PO number, or vehicle.'
                  : 'Dispatches recorded against approved purchase orders will appear here.'
              }
              className="border-0 py-10"
            />
          </div>
        ) : (
          <>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Dispatch #</TableHeaderCell>
                    <TableHeaderCell>PO #</TableHeaderCell>
                    <TableHeaderCell>Supplier</TableHeaderCell>
                    <TableHeaderCell>Vehicle / Transporter</TableHeaderCell>
                    <TableHeaderCell>Expected Arrival</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell align="right">Action</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {dispatches.map((dispatch) => (
                    <TableRow key={dispatch.id} interactive>
                      <TableCell className="font-mono text-xs font-semibold text-ink-primary whitespace-nowrap">
                        <Link
                          to={`/dispatches/${dispatch.id}`}
                          className="hover:text-brand-600 hover:underline"
                        >
                          {dispatch.dispatchNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="font-mono text-xs whitespace-nowrap">
                        {dispatch.poNumberSnapshot}
                      </TableCell>
                      <TableCell>
                        <p className="font-medium text-ink-primary">{dispatch.supplierNameSnapshot}</p>
                        <p className="font-mono text-xs text-ink-muted">{dispatch.supplierCodeSnapshot}</p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <p className="font-mono text-xs font-medium text-ink-primary">
                          {dispatch.vehicleNumber}
                        </p>
                        <p className="text-xs text-ink-muted">{dispatch.transporterName || '—'}</p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {formatDate(dispatch.expectedArrivalDate)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={dispatch.dispatchStatus?.toUpperCase()} />
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip content="View dispatch">
                          <Link to={`/dispatches/${dispatch.id}`}>
                            <Button
                              variant="ghost"
                              size="iconSm"
                              aria-label={`View ${dispatch.dispatchNumber}`}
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
