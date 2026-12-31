import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Edit2,
  Eye,
  Package,
  Plus,
  Power,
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
import { MaterialFormModal } from '../../components/materials/MaterialFormModal.jsx';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { materialService } from '../../services/materialService.js';
import { supplierService } from '../../services/supplierService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import {
  MATERIAL_CATEGORY_OPTIONS,
  MATERIAL_SORT_OPTIONS,
  MATERIAL_STATUS_OPTIONS,
  formatMaterialCategory,
} from '../../utils/materials.js';

export function MaterialsPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole('admin', 'purchase_manager');
  const canFilterBySupplier = hasRole(
    'admin',
    'purchase_manager',
    'gate_staff',
    'warehouse_staff',
    'plant_manager'
  );

  const [materials, setMaterials] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [supplierOptions, setSupplierOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(null);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [sortValue, setSortValue] = useState('createdAt:desc');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!canFilterBySupplier) return;
    supplierService
      .list({ limit: 100, status: 'active' })
      .then((res) => {
        setSupplierOptions(
          res.suppliers.map((sup) => ({
            value: sup.id,
            label: `${sup.supplierCode} – ${sup.companyName}`,
          }))
        );
      })
      .catch(() => {
        setSupplierOptions([]);
      });
  }, [canFilterBySupplier]);

  const loadMaterials = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sortBy, sortOrder] = sortValue.split(':');
      const result = await materialService.list({
        page,
        limit: 10,
        search,
        category: categoryFilter,
        status: statusFilter,
        supplierId: supplierFilter,
        sortBy,
        sortOrder,
      });
      setMaterials(result.materials);
      setPagination(result.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, categoryFilter, statusFilter, supplierFilter, sortValue]);

  useEffect(() => {
    loadMaterials();
  }, [loadMaterials]);

  async function handleFormSubmit(payload) {
    try {
      if (editingMaterial) {
        await materialService.update(editingMaterial.id, payload);
        setFeedback({ type: 'success', message: `Material ${payload.materialCode} updated.` });
      } else {
        await materialService.create(payload);
        setFeedback({ type: 'success', message: `Material ${payload.materialCode} created.` });
      }
      await loadMaterials();
    } catch (err) {
      throw extractApiError(err);
    }
  }

  async function handleConfirmStatusChange() {
    if (!statusTarget) return;
    const nextStatus = statusTarget.status === 'active' ? 'inactive' : 'active';
    setStatusUpdating(true);
    try {
      await materialService.updateStatus(statusTarget.id, nextStatus);
      setFeedback({
        type: 'success',
        message: `Material ${statusTarget.materialCode} ${nextStatus === 'active' ? 'activated' : 'deactivated'}.`,
      });
      setStatusTarget(null);
      await loadMaterials();
    } catch (err) {
      setFeedback({ type: 'error', message: extractApiError(err).message });
      setStatusTarget(null);
    } finally {
      setStatusUpdating(false);
    }
  }

  function handleReset() {
    setSearchInput('');
    setSearch('');
    setCategoryFilter('');
    setStatusFilter('');
    setSupplierFilter('');
    setSortValue('createdAt:desc');
    setPage(1);
  }

  const hasActiveFilters = Boolean(
    categoryFilter || statusFilter || supplierFilter || sortValue !== 'createdAt:desc'
  );

  return (
    <PageContainer
      title="Materials"
      description="Standardise raw materials, components, units of measure, and reference stock thresholds. Live inventory is tracked separately."
      actions={
        canManage && (
          <Button
            leftIcon={Plus}
            onClick={() => {
              setEditingMaterial(null);
              setFormOpen(true);
            }}
          >
            Add Material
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
            className="font-medium underline hover:no-underline"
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
            searchPlaceholder="Search by material code or name..."
            hasActiveFilters={hasActiveFilters}
            onReset={handleReset}
            filters={
              <>
                <Select
                  aria-label="Filter by category"
                  placeholder="All Categories"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  options={MATERIAL_CATEGORY_OPTIONS}
                  containerClassName="w-40"
                />
                <Select
                  aria-label="Filter by status"
                  placeholder="All Statuses"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  options={MATERIAL_STATUS_OPTIONS}
                  containerClassName="w-36"
                />
                {canFilterBySupplier && (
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
                  aria-label="Sort materials"
                  value={sortValue}
                  onChange={(e) => {
                    setSortValue(e.target.value);
                    setPage(1);
                  }}
                  options={MATERIAL_SORT_OPTIONS}
                  containerClassName="w-44"
                />
              </>
            }
          />
        </div>

        {loading ? (
          <div className="p-6">
            <LoadingState label="Loading materials..." className="border-0 py-8" />
          </div>
        ) : error ? (
          <div className="p-6">
            <ErrorState title="Unable to load materials" message={error} onRetry={loadMaterials} />
          </div>
        ) : materials.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Package}
              title={search || hasActiveFilters ? 'No matching materials' : 'No materials defined yet'}
              description={
                search || hasActiveFilters
                  ? 'Adjust search terms or filters to locate material master records.'
                  : canManage
                    ? 'Create your first material SKU to enable purchase orders and inventory tracking.'
                    : 'Materials defined by Procurement or Admin will appear here.'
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
                    <TableHeaderCell>Material Name</TableHeaderCell>
                    <TableHeaderCell>Category</TableHeaderCell>
                    <TableHeaderCell>UoM</TableHeaderCell>
                    <TableHeaderCell align="right">Min / Reorder (Ref.)</TableHeaderCell>
                    <TableHeaderCell>Preferred Supplier</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell align="right">Actions</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {materials.map((mat) => {
                    const isActive = mat.status === 'active';
                    return (
                      <TableRow key={mat.id} interactive>
                        <TableCell className="font-mono text-xs font-semibold text-ink-primary whitespace-nowrap">
                          {mat.materialCode}
                        </TableCell>
                        <TableCell>
                          <Link
                            to={`/materials/${mat.id}`}
                            className="font-medium text-ink-primary hover:text-brand-600 hover:underline"
                          >
                            {mat.materialName}
                          </Link>
                          {mat.subCategory && (
                            <p className="text-xs text-ink-muted">{mat.subCategory}</p>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatMaterialCategory(mat.category)}
                        </TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {mat.unitOfMeasurement}
                        </TableCell>
                        <TableCell align="right" numeric className="whitespace-nowrap text-xs">
                          {mat.minimumStockLevel} / {mat.reorderLevel}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-ink-muted">
                          {mat.preferredSupplier?.companyName || '—'}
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
                              <Link to={`/materials/${mat.id}`}>
                                <Button
                                  variant="ghost"
                                  size="iconSm"
                                  aria-label={`View ${mat.materialName}`}
                                >
                                  <Eye className="h-4 w-4" />
                                </Button>
                              </Link>
                            </Tooltip>
                            {canManage && (
                              <>
                                <Tooltip content="Edit material">
                                  <Button
                                    variant="ghost"
                                    size="iconSm"
                                    aria-label={`Edit ${mat.materialName}`}
                                    onClick={() => {
                                      setEditingMaterial(mat);
                                      setFormOpen(true);
                                    }}
                                  >
                                    <Edit2 className="h-4 w-4" />
                                  </Button>
                                </Tooltip>
                                <Tooltip content={isActive ? 'Deactivate' : 'Activate'}>
                                  <Button
                                    variant="ghost"
                                    size="iconSm"
                                    aria-label={`${isActive ? 'Deactivate' : 'Activate'} ${mat.materialName}`}
                                    onClick={() => setStatusTarget(mat)}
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

      <MaterialFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmit={handleFormSubmit}
        material={editingMaterial}
        supplierOptions={supplierOptions}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={handleConfirmStatusChange}
        loading={statusUpdating}
        tone={statusTarget?.status === 'active' ? 'warning' : 'primary'}
        title={statusTarget?.status === 'active' ? 'Deactivate Material?' : 'Activate Material?'}
        message={
          statusTarget?.status === 'active'
            ? `Deactivating ${statusTarget?.materialName} (${statusTarget?.materialCode}) prevents adding it to new purchase orders while preserving historical records.`
            : `Activating ${statusTarget?.materialName} (${statusTarget?.materialCode}) makes it selectable for new purchase orders.`
        }
        confirmLabel={statusTarget?.status === 'active' ? 'Deactivate' : 'Activate'}
      />
    </PageContainer>
  );
}
