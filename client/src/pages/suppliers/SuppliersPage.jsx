import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Edit2,
  Eye,
  Plus,
  Power,
  AlertCircle,
} from 'lucide-react';
import {
  Button,
  Card,
  ConfirmDialog,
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
import { SupplierFormModal } from '../../components/suppliers/SupplierFormModal.jsx';
import { SupplierDetailModal } from '../../components/suppliers/SupplierDetailModal.jsx';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { supplierService } from '../../services/supplierService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import {
  SUPPLIER_CATEGORY_OPTIONS,
  SUPPLIER_SORT_OPTIONS,
  SUPPLIER_STATUS_OPTIONS,
  formatSupplierCategory,
} from '../../utils/suppliers.js';

export function SuppliersPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole('admin', 'purchase_manager');

  const [suppliers, setSuppliers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(null);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [sortValue, setSortValue] = useState('createdAt:desc');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [viewingSupplier, setViewingSupplier] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  // Debounce search typing
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sortBy, sortOrder] = sortValue.split(':');
      const result = await supplierService.list({
        page,
        limit: 10,
        search,
        status: statusFilter,
        supplierCategory: categoryFilter,
        sortBy,
        sortOrder,
      });
      setSuppliers(result.suppliers);
      setPagination(result.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, categoryFilter, sortValue]);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  function openAddModal() {
    setEditingSupplier(null);
    setFormOpen(true);
  }

  function openEditModal(supplier) {
    setViewingSupplier(null);
    setEditingSupplier(supplier);
    setFormOpen(true);
  }

  async function handleFormSubmit(payload) {
    try {
      if (editingSupplier) {
        await supplierService.update(editingSupplier.id, payload);
        setFeedback({ type: 'success', message: `Supplier ${payload.supplierCode} updated successfully.` });
      } else {
        await supplierService.create(payload);
        setFeedback({ type: 'success', message: `Supplier ${payload.supplierCode} created successfully.` });
      }
      await loadSuppliers();
    } catch (err) {
      throw extractApiError(err);
    }
  }

  async function handleConfirmStatusChange() {
    if (!statusTarget) return;
    const nextStatus = statusTarget.status === 'active' ? 'inactive' : 'active';
    setStatusUpdating(true);
    try {
      await supplierService.updateStatus(statusTarget.id, nextStatus);
      setFeedback({
        type: 'success',
        message: `Supplier ${statusTarget.supplierCode} ${nextStatus === 'active' ? 'activated' : 'deactivated'} successfully.`,
      });
      setStatusTarget(null);
      setViewingSupplier(null);
      await loadSuppliers();
    } catch (err) {
      setFeedback({ type: 'error', message: extractApiError(err).message });
      setStatusTarget(null);
    } finally {
      setStatusUpdating(false);
    }
  }

  function handleResetFilters() {
    setSearchInput('');
    setSearch('');
    setStatusFilter('');
    setCategoryFilter('');
    setSortValue('createdAt:desc');
    setPage(1);
  }

  const hasActiveFilters = Boolean(statusFilter || categoryFilter || sortValue !== 'createdAt:desc');

  return (
    <PageContainer
      title="Suppliers"
      description="Manage verified vendors, contacts, procurement categories, and active eligibility for purchase orders."
      actions={
        canManage && (
          <Button leftIcon={Plus} onClick={openAddModal}>
            Add Supplier
          </Button>
        )
      }
    >
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mb-4 flex items-center justify-between gap-3 rounded-control border px-3.5 py-2.5 text-xs ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {feedback.message}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium underline hover:no-underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="border-b border-surface-border bg-slate-50/50 px-4 py-3 sm:px-5">
          <SearchFilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search by name, code, contact, or email..."
            hasActiveFilters={hasActiveFilters}
            onReset={handleResetFilters}
            filters={
              <>
                <Select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  placeholder="All Statuses"
                  options={SUPPLIER_STATUS_OPTIONS}
                  containerClassName="w-36"
                />
                <Select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  placeholder="All Categories"
                  options={SUPPLIER_CATEGORY_OPTIONS}
                  containerClassName="w-40"
                />
                <Select
                  aria-label="Sort suppliers"
                  value={sortValue}
                  onChange={(e) => {
                    setSortValue(e.target.value);
                    setPage(1);
                  }}
                  options={SUPPLIER_SORT_OPTIONS}
                  containerClassName="w-44"
                />
              </>
            }
          />
        </div>

        {loading ? (
          <div className="p-6">
            <LoadingState label="Loading suppliers..." className="border-0 py-8" />
          </div>
        ) : error ? (
          <div className="p-6">
            <ErrorState title="Unable to load suppliers" message={error} onRetry={loadSuppliers} />
          </div>
        ) : suppliers.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Building2}
              title={search || hasActiveFilters ? 'No matching suppliers' : 'No suppliers registered yet'}
              description={
                search || hasActiveFilters
                  ? 'Adjust your search term or filters to view more vendor records.'
                  : canManage
                    ? 'Add your first verified supplier to begin issuing purchase orders.'
                    : 'Suppliers added by Procurement or Admin will appear here.'
              }
              action={
                canManage && !(search || hasActiveFilters) ? (
                  <Button leftIcon={Plus} onClick={openAddModal}>
                    Add Supplier
                  </Button>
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
                    <TableHeaderCell>Code</TableHeaderCell>
                    <TableHeaderCell>Company</TableHeaderCell>
                    <TableHeaderCell>Contact</TableHeaderCell>
                    <TableHeaderCell>Category</TableHeaderCell>
                    <TableHeaderCell>Location</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell align="right">Actions</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {suppliers.map((supplier) => {
                    const isActive = supplier.status === 'active';
                    return (
                      <TableRow key={supplier.id} interactive>
                        <TableCell className="font-mono text-xs font-semibold text-ink-primary whitespace-nowrap">
                          {supplier.supplierCode}
                        </TableCell>
                        <TableCell>
                          <p className="font-medium text-ink-primary">{supplier.companyName}</p>
                          <p className="text-xs text-ink-muted">{supplier.email}</p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <p className="text-sm text-ink-primary">{supplier.contactPerson}</p>
                          <p className="text-xs text-ink-muted tabular-nums">{supplier.phoneNumber}</p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatSupplierCategory(supplier.supplierCategory)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-ink-muted">
                          {[supplier.city, supplier.state].filter(Boolean).join(', ') || '—'}
                        </TableCell>
                        <TableCell>
                          <StatusBadge
                            status={isActive ? 'ACTIVE' : 'INACTIVE'}
                            label={isActive ? 'Active' : 'Inactive'}
                          />
                        </TableCell>
                        <TableCell align="right" className="whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Tooltip content="View details">
                              <Button
                                variant="ghost"
                                size="iconSm"
                                aria-label={`View ${supplier.companyName}`}
                                onClick={() => setViewingSupplier(supplier)}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </Tooltip>
                            {canManage && (
                              <>
                                <Tooltip content="Edit supplier">
                                  <Button
                                    variant="ghost"
                                    size="iconSm"
                                    aria-label={`Edit ${supplier.companyName}`}
                                    onClick={() => openEditModal(supplier)}
                                  >
                                    <Edit2 className="h-4 w-4" />
                                  </Button>
                                </Tooltip>
                                <Tooltip content={isActive ? 'Deactivate' : 'Activate'}>
                                  <Button
                                    variant="ghost"
                                    size="iconSm"
                                    aria-label={`${isActive ? 'Deactivate' : 'Activate'} ${supplier.companyName}`}
                                    onClick={() => setStatusTarget(supplier)}
                                  >
                                    <Power
                                      className={`h-4 w-4 ${isActive ? 'text-amber-600' : 'text-emerald-600'}`}
                                    />
                                  </Button>
                                </Tooltip>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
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

      <SupplierFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmit={handleFormSubmit}
        supplier={editingSupplier}
      />

      <SupplierDetailModal
        open={Boolean(viewingSupplier)}
        onClose={() => setViewingSupplier(null)}
        supplier={viewingSupplier}
        canManage={canManage}
        onEdit={openEditModal}
        onToggleStatus={(target) => setStatusTarget(target)}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={handleConfirmStatusChange}
        loading={statusUpdating}
        tone={statusTarget?.status === 'active' ? 'warning' : 'primary'}
        title={
          statusTarget?.status === 'active' ? 'Deactivate Supplier?' : 'Activate Supplier?'
        }
        message={
          statusTarget?.status === 'active'
            ? `Deactivating ${statusTarget?.companyName} (${statusTarget?.supplierCode}) prevents selecting them for new purchase orders. Existing purchase order history will remain intact.`
            : `Activating ${statusTarget?.companyName} (${statusTarget?.supplierCode}) allows procurement to select them for new purchase orders.`
        }
        confirmLabel={statusTarget?.status === 'active' ? 'Deactivate' : 'Activate'}
      />
    </PageContainer>
  );
}
