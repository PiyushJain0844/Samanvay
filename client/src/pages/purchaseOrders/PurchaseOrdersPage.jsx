import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, FileText, Info, Plus } from 'lucide-react';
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
import { purchaseOrderService } from '../../services/purchaseOrderService.js';
import { supplierService } from '../../services/supplierService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import {
  PO_SORT_OPTIONS,
  PO_STATUS_OPTIONS,
  formatCurrency,
  formatDate,
} from '../../utils/purchaseOrders.js';

export function PurchaseOrdersPage() {
  const { hasRole } = useAuth();
  const canCreate = hasRole('admin', 'purchase_manager');
  const canApprove = hasRole('admin', 'plant_manager');
  const canViewPricing = hasRole('admin', 'purchase_manager', 'plant_manager');
  const canLoadSuppliers = hasRole(
    'admin',
    'purchase_manager',
    'gate_staff',
    'warehouse_staff',
    'plant_manager'
  );

  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [supplierOptions, setSupplierOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeTab, setActiveTab] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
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

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sortBy, sortOrder] = sortValue.split(':');
      const result = await purchaseOrderService.list({
        page,
        limit: 10,
        search,
        status: activeTab === 'approval_queue' ? 'pending_approval' : statusFilter,
        supplierId: supplierFilter,
        sortBy,
        sortOrder,
      });
      setOrders(result.purchaseOrders);
      setPagination(result.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, activeTab, statusFilter, supplierFilter, sortValue]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  function handleReset() {
    setSearchInput('');
    setSearch('');
    setStatusFilter('');
    setSupplierFilter('');
    setSortValue('createdAt:desc');
    setPage(1);
  }

  const hasActiveFilters = Boolean(statusFilter || supplierFilter || sortValue !== 'createdAt:desc');

  return (
    <PageContainer
      title="Purchase Orders"
      description="Create, approve, and monitor procurement commitments across suppliers and materials."
      actions={
        canCreate && (
          <Link to="/purchase-orders/new">
            <Button leftIcon={Plus}>Create PO</Button>
          </Link>
        )
      }
    >
      <div className="mb-4 flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p>
          Creating or approving a purchase order <span className="font-semibold">never increases inventory</span>. Only warehouse-verified Goods Receipts post accepted stock.
        </p>
      </div>

      {canApprove && (
        <div className="mb-4 flex gap-2 border-b border-surface-border">
          <button
            type="button"
            onClick={() => {
              setActiveTab('all');
              setPage(1);
            }}
            className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              activeTab === 'all'
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-ink-muted hover:text-ink-primary'
            }`}
          >
            All Purchase Orders
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('approval_queue');
              setPage(1);
            }}
            className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              activeTab === 'approval_queue'
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-ink-muted hover:text-ink-primary'
            }`}
          >
            Approval Queue
          </button>
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="border-b border-surface-border bg-slate-50/50 px-4 py-3 sm:px-5">
          <SearchFilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search PO number, supplier, or material..."
            hasActiveFilters={hasActiveFilters}
            onReset={handleReset}
            filters={
              <>
                <Select
                  aria-label="Filter by status"
                  placeholder="All Statuses"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  options={PO_STATUS_OPTIONS}
                  containerClassName="w-44"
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
                <Select
                  aria-label="Sort purchase orders"
                  value={sortValue}
                  onChange={(e) => {
                    setSortValue(e.target.value);
                    setPage(1);
                  }}
                  options={PO_SORT_OPTIONS}
                  containerClassName="w-48"
                />
              </>
            }
          />
        </div>

        {loading ? (
          <div className="p-6">
            <LoadingState label="Loading purchase orders..." className="border-0 py-8" />
          </div>
        ) : error ? (
          <div className="p-6">
            <ErrorState title="Unable to load purchase orders" message={error} onRetry={loadOrders} />
          </div>
        ) : orders.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={FileText}
              title={search || hasActiveFilters ? 'No matching purchase orders' : 'No purchase orders created yet'}
              description={
                search || hasActiveFilters
                  ? 'Try clearing filters or searching with another PO number or supplier.'
                  : canCreate
                    ? 'Create your first purchase order to begin tracking incoming materials.'
                    : 'Purchase orders issued by Procurement will appear here.'
              }
              action={
                canCreate && !(search || hasActiveFilters) ? (
                  <Link to="/purchase-orders/new">
                    <Button leftIcon={Plus}>Create PO</Button>
                  </Link>
                ) : null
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
                    <TableHeaderCell>PO Number</TableHeaderCell>
                    <TableHeaderCell>Supplier</TableHeaderCell>
                    <TableHeaderCell>Order Date</TableHeaderCell>
                    <TableHeaderCell>Expected Delivery</TableHeaderCell>
                    <TableHeaderCell align="center">Items</TableHeaderCell>
                    {canViewPricing && <TableHeaderCell align="right">Total</TableHeaderCell>}
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell align="right">Action</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {orders.map((po) => (
                    <TableRow key={po.id} interactive>
                      <TableCell className="font-mono text-xs font-semibold text-ink-primary whitespace-nowrap">
                        <Link
                          to={`/purchase-orders/${po.id}`}
                          className="hover:text-brand-600 hover:underline"
                        >
                          {po.poNumber}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <p className="font-medium text-ink-primary">{po.supplierNameSnapshot}</p>
                        <p className="font-mono text-xs text-ink-muted">{po.supplierCodeSnapshot}</p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {formatDate(po.orderDate)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {formatDate(po.expectedDeliveryDate)}
                      </TableCell>
                      <TableCell align="center" numeric>
                        {po.items?.length || 0}
                      </TableCell>
                      {canViewPricing && (
                        <TableCell align="right" numeric className="font-medium text-ink-primary whitespace-nowrap">
                          {formatCurrency(po.totalAmount)}
                        </TableCell>
                      )}
                      <TableCell>
                        <StatusBadge status={po.status?.toUpperCase()} />
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip content="View purchase order">
                          <Link to={`/purchase-orders/${po.id}`}>
                            <Button
                              variant="ghost"
                              size="iconSm"
                              aria-label={`View ${po.poNumber}`}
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
