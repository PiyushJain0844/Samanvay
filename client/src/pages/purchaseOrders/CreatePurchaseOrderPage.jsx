import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Info, Plus, Trash2 } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Textarea,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { purchaseOrderService } from '../../services/purchaseOrderService.js';
import { supplierService } from '../../services/supplierService.js';
import { materialService } from '../../services/materialService.js';
import { extractApiError } from '../../services/apiClient.js';
import { computePreviewTotals, formatCurrency } from '../../utils/purchaseOrders.js';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function makeEmptyItem() {
  return {
    material: '',
    description: '',
    orderedQuantity: '1',
    unitPrice: '0',
    taxPercentage: '0',
  };
}

export function CreatePurchaseOrderPage() {
  const navigate = useNavigate();

  const [suppliers, setSuppliers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loadingMasters, setLoadingMasters] = useState(true);

  const [poNumber, setPoNumber] = useState('');
  const [supplier, setSupplier] = useState('');
  const [orderDate, setOrderDate] = useState(todayIso());
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(todayIso());
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [termsAndConditions, setTermsAndConditions] = useState('');
  const [items, setItems] = useState([makeEmptyItem()]);

  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([
      supplierService.list({ limit: 100, status: 'active' }),
      materialService.list({ limit: 100, status: 'active' }),
    ])
      .then(([supRes, matRes]) => {
        setSuppliers(supRes.suppliers);
        setMaterials(matRes.materials);
      })
      .catch(() => {
        setFormError('Unable to load active suppliers or materials. Please try again.');
      })
      .finally(() => setLoadingMasters(false));
  }, []);

  const supplierOptions = suppliers.map((s) => ({
    value: s.id,
    label: `${s.supplierCode} – ${s.companyName}`,
  }));

  const materialOptions = materials.map((m) => ({
    value: m.id,
    label: `${m.materialCode} – ${m.materialName} (${m.unitOfMeasurement})`,
  }));

  const preview = useMemo(() => computePreviewTotals(items), [items]);

  function updateItem(index, field, value) {
    setItems((prev) => {
      const next = [...prev];
      const updated = { ...next[index], [field]: value };
      if (field === 'material') {
        const found = materials.find((m) => m.id === value);
        if (found && found.standardUnitPrice !== null && found.standardUnitPrice !== undefined) {
          updated.unitPrice = String(found.standardUnitPrice);
        }
      }
      next[index] = updated;
      return next;
    });
  }

  function addItemRow() {
    setItems((prev) => [...prev, makeEmptyItem()]);
  }

  function removeItemRow(index) {
    setItems((prev) => (prev.length === 1 ? prev : prev.filter((_, idx) => idx !== index)));
  }

  function validate() {
    const errors = {};
    if (poNumber.trim().length < 3) {
      errors.poNumber = 'Enter a PO number (at least 3 characters).';
    }
    if (!supplier) {
      errors.supplier = 'Select an active supplier.';
    }
    if (expectedDeliveryDate < orderDate) {
      errors.expectedDeliveryDate = 'Expected delivery date cannot precede order date.';
    }
    const seen = new Set();
    items.forEach((item, idx) => {
      if (!item.material) {
        errors[`item_material_${idx}`] = 'Select a material.';
      } else if (seen.has(item.material)) {
        errors[`item_material_${idx}`] = 'Duplicate material line.';
      }
      seen.add(item.material);
      if (Number(item.orderedQuantity) <= 0) {
        errors[`item_qty_${idx}`] = 'Qty must be > 0.';
      }
      if (Number(item.unitPrice) < 0) {
        errors[`item_price_${idx}`] = 'Price >= 0.';
      }
      if (Number(item.taxPercentage) < 0 || Number(item.taxPercentage) > 100) {
        errors[`item_tax_${idx}`] = 'Tax 0–100%.';
      }
    });
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(targetStatus) {
    setFormError('');
    if (!validate()) return;

    const payload = {
      poNumber: poNumber.trim().toUpperCase(),
      supplier,
      orderDate,
      expectedDeliveryDate,
      deliveryAddress: deliveryAddress.trim(),
      notes: notes.trim(),
      termsAndConditions: termsAndConditions.trim(),
      status: targetStatus,
      items: items.map((item) => ({
        material: item.material,
        description: item.description.trim(),
        orderedQuantity: Number(item.orderedQuantity),
        unitPrice: Number(item.unitPrice),
        taxPercentage: Number(item.taxPercentage || 0),
      })),
    };

    setSubmitting(true);
    try {
      const created = await purchaseOrderService.create(payload);
      navigate(`/purchase-orders/${created.id}`, { replace: true });
    } catch (err) {
      setFormError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer
      title="Create Purchase Order"
      description="Only active suppliers and active materials can be selected. Totals are verified server-side."
      actions={
        <Link to="/purchase-orders">
          <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
            Back to POs
          </Button>
        </Link>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit('draft');
        }}
        className="space-y-6"
        noValidate
      >
        <div className="flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
          <p>
            Submitting a Purchase Order records a procurement commitment only. It does <span className="font-semibold">not</span> add stock to inventory.
          </p>
        </div>

        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Order Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                label="PO Number"
                placeholder="e.g. PO-2026-0001"
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value.toUpperCase())}
                error={fieldErrors.poNumber}
                required
              />
              <Select
                label="Active Supplier"
                placeholder={loadingMasters ? 'Loading suppliers...' : 'Select supplier'}
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                options={supplierOptions}
                error={fieldErrors.supplier}
                required
              />
              <Input
                label="Order Date"
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                required
              />
              <Input
                label="Expected Delivery Date"
                type="date"
                value={expectedDeliveryDate}
                min={orderDate}
                onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                error={fieldErrors.expectedDeliveryDate}
                required
              />
            </div>

            <Input
              label="Delivery Address"
              placeholder="Plant gate / warehouse dock address"
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Line Items</CardTitle>
              <CardDescription>Add active materials with ordered quantity, unit price, and tax %.</CardDescription>
            </div>
            <Button variant="secondary" size="sm" leftIcon={Plus} onClick={addItemRow}>
              Add Line Item
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {items.map((item, idx) => (
              <div
                key={idx}
                className="rounded-control border border-surface-border bg-slate-50/50 p-3.5 space-y-3"
              >
                <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-start">
                  <div className="md:col-span-5">
                    <Select
                      label={`Material #${idx + 1}`}
                      placeholder={loadingMasters ? 'Loading materials...' : 'Select material'}
                      value={item.material}
                      onChange={(e) => updateItem(idx, 'material', e.target.value)}
                      options={materialOptions}
                      error={fieldErrors[`item_material_${idx}`]}
                      required
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Input
                      label="Quantity"
                      type="number"
                      min="0.01"
                      step="any"
                      value={item.orderedQuantity}
                      onChange={(e) => updateItem(idx, 'orderedQuantity', e.target.value)}
                      error={fieldErrors[`item_qty_${idx}`]}
                      required
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Input
                      label="Unit Price"
                      type="number"
                      min="0"
                      step="0.01"
                      value={item.unitPrice}
                      onChange={(e) => updateItem(idx, 'unitPrice', e.target.value)}
                      error={fieldErrors[`item_price_${idx}`]}
                      required
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Input
                      label="Tax %"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={item.taxPercentage}
                      onChange={(e) => updateItem(idx, 'taxPercentage', e.target.value)}
                      error={fieldErrors[`item_tax_${idx}`]}
                    />
                  </div>
                  <div className="flex items-end justify-between md:col-span-1 md:justify-end md:pt-6">
                    <span className="text-xs font-medium text-ink-muted md:hidden">
                      Line: {formatCurrency(preview.lines[idx]?.lineTotal)}
                    </span>
                    <Button
                      variant="ghost"
                      size="iconSm"
                      aria-label={`Remove line item ${idx + 1}`}
                      disabled={items.length === 1}
                      onClick={() => removeItemRow(idx)}
                    >
                      <Trash2 className="h-4 w-4 text-rose-600" />
                    </Button>
                  </div>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <Input
                    placeholder="Optional line item notes or description"
                    aria-label={`Description line ${idx + 1}`}
                    value={item.description}
                    onChange={(e) => updateItem(idx, 'description', e.target.value)}
                    containerClassName="sm:max-w-md"
                  />
                  <p className="text-xs font-semibold text-ink-primary tabular-nums whitespace-nowrap">
                    Line Total (Preview): {formatCurrency(preview.lines[idx]?.lineTotal)}
                  </p>
                </div>
              </div>
            ))}

            <div className="flex justify-end border-t border-surface-border pt-4">
              <dl className="w-full max-w-xs space-y-1.5 text-sm">
                <div className="flex justify-between text-ink-muted">
                  <dt>Subtotal</dt>
                  <dd className="tabular-nums">{formatCurrency(preview.subtotal)}</dd>
                </div>
                <div className="flex justify-between text-ink-muted">
                  <dt>Tax Amount</dt>
                  <dd className="tabular-nums">{formatCurrency(preview.taxAmount)}</dd>
                </div>
                <div className="flex justify-between border-t border-surface-border pt-2 font-semibold text-ink-primary">
                  <dt>Total (Preview)</dt>
                  <dd className="tabular-nums">{formatCurrency(preview.totalAmount)}</dd>
                </div>
              </dl>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Terms &amp; Notes</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Textarea
              label="Notes"
              rows={3}
              placeholder="Internal procurement or delivery instructions..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <Textarea
              label="Terms and Conditions"
              rows={3}
              placeholder="Payment terms, inspection clauses, delivery penalties..."
              value={termsAndConditions}
              onChange={(e) => setTermsAndConditions(e.target.value)}
            />
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Link to="/purchase-orders">
            <Button variant="secondary" disabled={submitting}>
              Cancel
            </Button>
          </Link>
          <Button type="submit" variant="secondary" loading={submitting}>
            Save as Draft
          </Button>
          <Button
            type="button"
            loading={submitting}
            onClick={() => handleSubmit('pending_approval')}
          >
            Submit for Approval
          </Button>
        </div>
      </form>
    </PageContainer>
  );
}
