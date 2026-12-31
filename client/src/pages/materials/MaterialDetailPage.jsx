import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Edit2, Info, Power } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  ErrorState,
  LoadingState,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../components/ui/index.js';
import { MaterialFormModal } from '../../components/materials/MaterialFormModal.jsx';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { materialService } from '../../services/materialService.js';
import { supplierService } from '../../services/supplierService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatMaterialCategory, formatUnitLabel } from '../../utils/materials.js';

export function MaterialDetailPage() {
  const { id } = useParams();
  const { hasRole } = useAuth();
  const canManage = hasRole('admin', 'purchase_manager');

  const [material, setMaterial] = useState(null);
  const [supplierOptions, setSupplierOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const loadMaterial = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await materialService.getById(id);
      setMaterial(data);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadMaterial();
  }, [loadMaterial]);

  useEffect(() => {
    if (!canManage) return;
    supplierService
      .list({ limit: 100, status: 'active' })
      .then((res) =>
        setSupplierOptions(
          res.suppliers.map((sup) => ({
            value: sup.id,
            label: `${sup.supplierCode} – ${sup.companyName}`,
          }))
        )
      )
      .catch(() => setSupplierOptions([]));
  }, [canManage]);

  async function handleUpdate(payload) {
    try {
      await materialService.update(id, payload);
      await loadMaterial();
    } catch (err) {
      throw extractApiError(err);
    }
  }

  async function handleToggleStatus() {
    if (!material) return;
    const nextStatus = material.status === 'active' ? 'inactive' : 'active';
    setStatusUpdating(true);
    try {
      await materialService.updateStatus(id, nextStatus);
      setStatusOpen(false);
      await loadMaterial();
    } catch (err) {
      setError(extractApiError(err).message);
      setStatusOpen(false);
    } finally {
      setStatusUpdating(false);
    }
  }

  if (loading) {
    return <LoadingState label="Loading material details..." />;
  }

  if (error || !material) {
    return (
      <div className="space-y-4">
        <Link to="/materials">
          <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
            Back to Materials
          </Button>
        </Link>
        <ErrorState
          title="Unable to load material"
          message={error || 'Material record not found.'}
          onRetry={loadMaterial}
        />
      </div>
    );
  }

  const isActive = material.status === 'active';

  return (
    <PageContainer
      title={material.materialName}
      description={`Code: ${material.materialCode} • ${formatMaterialCategory(material.category)}`}
      badgeStatus={isActive ? 'ACTIVE' : 'INACTIVE'}
      badgeLabel={isActive ? 'Active' : 'Inactive'}
      actions={
        <>
          <Link to="/materials">
            <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
              Materials
            </Button>
          </Link>
          {canManage && (
            <>
              <Button
                variant={isActive ? 'dangerOutline' : 'secondary'}
                size="sm"
                leftIcon={Power}
                onClick={() => setStatusOpen(true)}
              >
                {isActive ? 'Deactivate' : 'Activate'}
              </Button>
              <Button size="sm" leftIcon={Edit2} onClick={() => setEditOpen(true)}>
                Edit Material
              </Button>
            </>
          )}
        </>
      }
    >
      <div className="space-y-6">
        <div className="flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs leading-5 text-blue-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
          <p>
            Minimum stock level and reorder level are <span className="font-semibold">reference thresholds only</span>. Actual on-hand, reserved, and available stock quantities are managed strictly inside the Inventory module.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Material Details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="divide-y divide-surface-border text-sm">
                {[
                  ['Material Code', material.materialCode],
                  ['Category', formatMaterialCategory(material.category)],
                  ['Sub-Category', material.subCategory || '—'],
                  ['Unit of Measurement', formatUnitLabel(material.unitOfMeasurement)],
                  ['Minimum Stock Level (Ref.)', `${material.minimumStockLevel} ${material.unitOfMeasurement}`],
                  ['Reorder Level (Ref.)', `${material.reorderLevel} ${material.unitOfMeasurement}`],
                  ...('standardUnitPrice' in material
                    ? [
                        [
                          'Standard Unit Price',
                          material.standardUnitPrice !== null
                            ? String(material.standardUnitPrice)
                            : '—',
                        ],
                      ]
                    : []),
                  ['Description', material.description || '—'],
                ].map(([label, val]) => (
                  <div key={label} className="grid grid-cols-2 gap-3 py-2.5">
                    <dt className="text-xs font-medium text-ink-muted">{label}</dt>
                    <dd className="text-right font-medium text-ink-primary">{val}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Suppliers</CardTitle>
                <CardDescription>Preferred and alternative vendor references.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-xs font-medium text-ink-muted mb-1">Preferred Supplier</p>
                {material.preferredSupplier?.companyName ? (
                  <div className="flex items-center justify-between rounded-control border border-surface-border bg-slate-50 px-3 py-2">
                    <div>
                      <p className="text-sm font-medium text-ink-primary">
                        {material.preferredSupplier.companyName}
                      </p>
                      <p className="font-mono text-xs text-ink-muted">
                        {material.preferredSupplier.supplierCode}
                      </p>
                    </div>
                    <StatusBadge
                      status={material.preferredSupplier.status === 'active' ? 'ACTIVE' : 'INACTIVE'}
                      label={material.preferredSupplier.status}
                    />
                  </div>
                ) : (
                  <p className="text-sm text-ink-muted">None assigned</p>
                )}
              </div>

              <div>
                <p className="text-xs font-medium text-ink-muted mb-1">Alternative Suppliers</p>
                {material.alternativeSuppliers?.length > 0 ? (
                  <ul className="space-y-1.5">
                    {material.alternativeSuppliers.map((sup) => (
                      <li
                        key={sup.id}
                        className="flex items-center justify-between rounded-control border border-surface-border px-3 py-2 text-sm"
                      >
                        <span className="font-medium text-ink-primary">
                          {sup.companyName || sup.id}
                        </span>
                        {sup.status && (
                          <StatusBadge
                            status={sup.status === 'active' ? 'ACTIVE' : 'INACTIVE'}
                            label={sup.status}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-ink-muted">None assigned</p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <CardHeader>
            <div>
              <CardTitle>Technical Specifications</CardTitle>
              <CardDescription>Material properties recorded in the master catalog.</CardDescription>
            </div>
          </CardHeader>
          {material.specifications?.length > 0 ? (
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Property</TableHeaderCell>
                    <TableHeaderCell>Value</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {material.specifications.map((spec, idx) => (
                    <TableRow key={`${spec.key}-${idx}`}>
                      <TableCell className="font-medium text-ink-primary">{spec.key}</TableCell>
                      <TableCell>{spec.value}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            <CardContent>
              <p className="text-sm text-ink-muted">No technical specifications recorded.</p>
            </CardContent>
          )}
        </Card>
      </div>

      <MaterialFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSubmit={handleUpdate}
        material={material}
        supplierOptions={supplierOptions}
      />

      <ConfirmDialog
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        onConfirm={handleToggleStatus}
        loading={statusUpdating}
        tone={isActive ? 'warning' : 'primary'}
        title={isActive ? 'Deactivate Material?' : 'Activate Material?'}
        message={
          isActive
            ? `Deactivating ${material.materialName} prevents selecting it for new purchase orders. Historical records remain intact.`
            : `Activating ${material.materialName} allows adding it to new purchase orders.`
        }
        confirmLabel={isActive ? 'Deactivate' : 'Activate'}
      />
    </PageContainer>
  );
}
