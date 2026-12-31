import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Info, Lock } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Input,
  Select,
  Textarea,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { inventoryService } from '../../services/inventoryService.js';
import { materialService } from '../../services/materialService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';

export function InventoryAdjustmentsPage() {
  const { hasRole } = useAuth();
  const canAdjust = hasRole('admin', 'plant_manager');

  const [materials, setMaterials] = useState([]);
  const [material, setMaterial] = useState('');
  const [warehouseLocation, setWarehouseLocation] = useState('MAIN');
  const [transactionType, setTransactionType] = useState('adjustment_in');
  const [quantity, setQuantity] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [remarks, setRemarks] = useState('');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!canAdjust) return;
    materialService
      .list({ status: 'active', limit: 100 })
      .then((res) => setMaterials(res.materials || []))
      .catch(() => setMaterials([]));
  }, [canAdjust]);

  function handlePreSubmit(event) {
    event.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!material || !quantity || Number(quantity) <= 0 || remarks.trim().length < 5) {
      setError('Material, positive quantity, and reason (minimum 5 characters) are required.');
      return;
    }
    setConfirmOpen(true);
  }

  async function handleConfirmAdjustment() {
    setSubmitting(true);
    setError('');
    try {
      const res = await inventoryService.createAdjustment({
        material,
        warehouseLocation: warehouseLocation.trim().toUpperCase() || 'MAIN',
        transactionType,
        quantity: Number(quantity),
        referenceNumber: referenceNumber.trim().toUpperCase() || undefined,
        remarks: remarks.trim(),
      });
      setConfirmOpen(false);
      setSuccessMsg(
        `Adjustment posted (${res.transaction.transactionNumber}). New available qty: ${res.inventory.availableQuantity} ${res.inventory.unitOfMeasurement}.`
      );
      setQuantity('');
      setReferenceNumber('');
      setRemarks('');
    } catch (err) {
      setError(extractApiError(err).message);
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer
      title="Inventory – Adjustments"
      description="Controlled manual stock adjustments requiring Admin or Plant Manager authorization and a mandatory reason."
    >
      <div className="mb-4 flex flex-wrap gap-2 border-b border-surface-border pb-2 text-xs font-medium">
        <Link to="/inventory" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Stock Balances
        </Link>
        <Link to="/inventory/ledger" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Stock Ledger
        </Link>
        <Link to="/inventory/locations" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Locations
        </Link>
        <Link to="/inventory/reservations" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Reservations
        </Link>
        <Link to="/inventory/adjustments" className="rounded-control bg-brand-50 px-3 py-1.5 text-brand-700">
          Adjustments
        </Link>
      </div>

      {!canAdjust ? (
        <Card>
          <CardContent className="flex items-start gap-3 py-8 text-sm text-ink-secondary">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
            <div>
              <p className="font-semibold text-ink-primary">Authorization required</p>
              <p className="mt-1 text-xs">Only Admins and Plant Managers can post manual stock adjustments. View balances in Stock Balances or history in Stock Ledger.</p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Post Manual Stock Adjustment</CardTitle>
              <CardDescription>Every adjustment creates an immutable StockTransaction entry and cannot push available stock below zero.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <div className="mb-4 flex items-start gap-2 rounded-control border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-900">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
              <span>Adjustment Out deducts strictly from freely available stock (Total − Reserved).</span>
            </div>

            {error && (
              <div role="alert" className="mb-4 flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div role="status" className="mb-4 flex items-start gap-2 rounded-control border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{successMsg}</span>
              </div>
            )}

            <form onSubmit={handlePreSubmit} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select
                  label="Material"
                  placeholder="Select active material"
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                  options={materials.map((m) => ({
                    value: m.id,
                    label: `${m.materialCode} – ${m.materialName} (${m.unitOfMeasurement})`,
                  }))}
                  required
                />
                <Input
                  label="Warehouse Location"
                  value={warehouseLocation}
                  onChange={(e) => setWarehouseLocation(e.target.value.toUpperCase())}
                  required
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select
                  label="Adjustment Type"
                  value={transactionType}
                  onChange={(e) => setTransactionType(e.target.value)}
                  options={[
                    { value: 'adjustment_in', label: 'Adjustment In (+)' },
                    { value: 'adjustment_out', label: 'Adjustment Out (−)' },
                  ]}
                  required
                />
                <Input
                  label="Quantity"
                  type="number"
                  min="0.0001"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  required
                />
              </div>
              <Input
                label="Supporting Reference # (optional)"
                placeholder="e.g. CC-2026-04"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value.toUpperCase())}
              />
              <Textarea
                label="Mandatory Reason"
                rows={3}
                placeholder="Cycle count variance, damaged-in-storage write-off, etc..."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                required
              />
              <div className="flex justify-end">
                <Button type="submit" loading={submitting}>Review &amp; Post Adjustment</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleConfirmAdjustment}
        loading={submitting}
        title="Confirm Stock Adjustment?"
        message={`Post ${transactionType === 'adjustment_in' ? 'increase' : 'decrease'} of ${quantity} at ${warehouseLocation}? An immutable StockTransaction ledger record will be created.`}
        confirmLabel="Post Adjustment"
      />
    </PageContainer>
  );
}
