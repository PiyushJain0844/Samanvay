import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Info } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { dispatchService } from '../../services/dispatchService.js';
import { purchaseOrderService } from '../../services/purchaseOrderService.js';
import { extractApiError } from '../../services/apiClient.js';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function CreateDispatchPage() {
  const navigate = useNavigate();

  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [loadingPos, setLoadingPos] = useState(true);
  const [selectedPoId, setSelectedPoId] = useState('');
  const [selectedPo, setSelectedPo] = useState(null);

  const [dispatchNumber, setDispatchNumber] = useState('');
  const [dispatchDate, setDispatchDate] = useState(todayIso());
  const [expectedArrivalDate, setExpectedArrivalDate] = useState(todayIso());
  const [transporterName, setTransporterName] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [eWayBillNumber, setEWayBillNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [itemQuantities, setItemQuantities] = useState({});
  const [itemBatches, setItemBatches] = useState({});

  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([
      purchaseOrderService.list({ status: 'approved', limit: 100 }),
      purchaseOrderService.list({ status: 'partially_dispatched', limit: 100 }),
    ])
      .then(([approvedRes, partialRes]) => {
        setPurchaseOrders([...approvedRes.purchaseOrders, ...partialRes.purchaseOrders]);
      })
      .catch(() => setFormError('Unable to load approved purchase orders.'))
      .finally(() => setLoadingPos(false));
  }, []);

  function handleSelectPo(poId) {
    setSelectedPoId(poId);
    const po = purchaseOrders.find((p) => p.id === poId) || null;
    setSelectedPo(po);
    const qtyMap = {};
    const batchMap = {};
    if (po?.items) {
      for (const item of po.items) {
        qtyMap[item.material] = '';
        batchMap[item.material] = '';
      }
    }
    setItemQuantities(qtyMap);
    setItemBatches(batchMap);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');

    if (!dispatchNumber.trim() || dispatchNumber.trim().length < 3) {
      setFormError('Enter a valid dispatch number (at least 3 characters).');
      return;
    }
    if (!selectedPo) {
      setFormError('Select an approved purchase order.');
      return;
    }
    if (!vehicleNumber.trim()) {
      setFormError('Vehicle number is required.');
      return;
    }
    if (expectedArrivalDate < dispatchDate) {
      setFormError('Expected arrival date cannot be earlier than dispatch date.');
      return;
    }

    const itemsPayload = [];
    for (const item of selectedPo.items || []) {
      const rawQty = itemQuantities[item.material];
      if (rawQty === '' || rawQty === undefined) continue;
      const qty = Number(rawQty);
      const remaining = Math.max(0, item.orderedQuantity - (item.dispatchedQuantity ?? 0));
      if (!Number.isFinite(qty) || qty <= 0) {
        setFormError(`Enter a valid quantity > 0 for ${item.materialCodeSnapshot}.`);
        return;
      }
      if (qty > remaining) {
        setFormError(
          `Dispatched quantity for ${item.materialCodeSnapshot} cannot exceed remaining quantity (${remaining} ${item.unitOfMeasurement}).`
        );
        return;
      }
      itemsPayload.push({
        material: item.material,
        dispatchedQuantity: qty,
        batchNumber: itemBatches[item.material]?.trim() || undefined,
      });
    }

    if (itemsPayload.length === 0) {
      setFormError('Enter a dispatched quantity for at least one material.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await dispatchService.create({
        dispatchNumber: dispatchNumber.trim().toUpperCase(),
        purchaseOrder: selectedPo.id,
        supplier:
          typeof selectedPo.supplier === 'object' ? selectedPo.supplier.id : selectedPo.supplier,
        dispatchDate,
        expectedArrivalDate,
        transporterName: transporterName.trim(),
        vehicleNumber: vehicleNumber.trim().toUpperCase(),
        driverName: driverName.trim(),
        driverPhone: driverPhone.trim(),
        trackingNumber: trackingNumber.trim(),
        invoiceNumber: invoiceNumber.trim(),
        invoiceDate: invoiceDate || null,
        eWayBillNumber: eWayBillNumber.trim(),
        notes: notes.trim(),
        items: itemsPayload,
      });
      navigate(`/dispatches/${created.id}`, { replace: true });
    } catch (err) {
      setFormError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer
      title="Record Supplier Dispatch"
      description="Log advance shipment details against an approved purchase order before gate arrival."
      actions={
        <Link to="/dispatches">
          <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
            Back to Dispatches
          </Button>
        </Link>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        <div className="flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
          <p>
            Recording a supplier dispatch updates PO fulfillment tracking only and does <span className="font-semibold">not</span> add inventory.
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
            <CardTitle>Dispatch &amp; Purchase Order</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                label="Dispatch Number"
                placeholder="e.g. DSP-2026-0001"
                value={dispatchNumber}
                onChange={(e) => setDispatchNumber(e.target.value.toUpperCase())}
                required
              />
              <Select
                label="Approved Purchase Order"
                placeholder={loadingPos ? 'Loading POs...' : 'Select PO'}
                value={selectedPoId}
                onChange={(e) => handleSelectPo(e.target.value)}
                options={purchaseOrders.map((po) => ({
                  value: po.id,
                  label: `${po.poNumber} – ${po.supplierNameSnapshot}`,
                }))}
                required
              />
              <Input
                label="Dispatch Date"
                type="date"
                value={dispatchDate}
                onChange={(e) => setDispatchDate(e.target.value)}
                required
              />
              <Input
                label="Expected Arrival Date"
                type="date"
                min={dispatchDate}
                value={expectedArrivalDate}
                onChange={(e) => setExpectedArrivalDate(e.target.value)}
                required
              />
            </div>

            {selectedPo && (
              <div className="rounded-control border border-surface-border bg-slate-50 px-3.5 py-2.5 text-xs text-ink-secondary">
                <span className="font-semibold text-ink-primary">Supplier:</span>{' '}
                {selectedPo.supplierNameSnapshot} ({selectedPo.supplierCodeSnapshot})
              </div>
            )}
          </CardContent>
        </Card>

        {selectedPo && (
          <Card className="overflow-hidden">
            <CardHeader>
              <div>
                <CardTitle>Materials to Dispatch</CardTitle>
                <CardDescription>
                  Enter quantities for materials included in this shipment. Partial dispatches are supported.
                </CardDescription>
              </div>
            </CardHeader>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Material</TableHeaderCell>
                    <TableHeaderCell align="right">Ordered</TableHeaderCell>
                    <TableHeaderCell align="right">Prev. Dispatched</TableHeaderCell>
                    <TableHeaderCell align="right">Remaining</TableHeaderCell>
                    <TableHeaderCell>Dispatch Qty</TableHeaderCell>
                    <TableHeaderCell>Batch #</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(selectedPo.items || []).map((item) => {
                    const prevDisp = item.dispatchedQuantity ?? 0;
                    const remaining = Math.max(0, item.orderedQuantity - prevDisp);
                    return (
                      <TableRow key={item.material}>
                        <TableCell>
                          <p className="font-medium text-ink-primary">{item.materialNameSnapshot}</p>
                          <p className="font-mono text-xs text-ink-muted">
                            {item.materialCodeSnapshot} ({item.unitOfMeasurement})
                          </p>
                        </TableCell>
                        <TableCell align="right" numeric>
                          {item.orderedQuantity}
                        </TableCell>
                        <TableCell align="right" numeric>
                          {prevDisp}
                        </TableCell>
                        <TableCell align="right" numeric className="font-semibold text-ink-primary">
                          {remaining}
                        </TableCell>
                        <TableCell className="w-36">
                          <Input
                            type="number"
                            min="0"
                            max={remaining}
                            step="any"
                            placeholder="0"
                            aria-label={`Dispatch qty for ${item.materialCodeSnapshot}`}
                            value={itemQuantities[item.material] ?? ''}
                            onChange={(e) =>
                              setItemQuantities((prev) => ({
                                ...prev,
                                [item.material]: e.target.value,
                              }))
                            }
                            disabled={remaining === 0}
                          />
                        </TableCell>
                        <TableCell className="w-36">
                          <Input
                            placeholder="Optional"
                            aria-label={`Batch for ${item.materialCodeSnapshot}`}
                            value={itemBatches[item.material] ?? ''}
                            onChange={(e) =>
                              setItemBatches((prev) => ({
                                ...prev,
                                [item.material]: e.target.value,
                              }))
                            }
                            disabled={remaining === 0}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Transport &amp; Invoice Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                label="Vehicle Number"
                placeholder="e.g. MH12AB1234"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                required
              />
              <Input
                label="Transporter Name"
                value={transporterName}
                onChange={(e) => setTransporterName(e.target.value)}
              />
              <Input
                label="Driver Name"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
              />
              <Input
                label="Driver Phone"
                value={driverPhone}
                onChange={(e) => setDriverPhone(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                label="Invoice Number"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
              />
              <Input
                label="Invoice Date"
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
              />
              <Input
                label="Tracking / LR Number"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
              />
              <Input
                label="E-Way Bill Number"
                placeholder="Optional"
                value={eWayBillNumber}
                onChange={(e) => setEWayBillNumber(e.target.value)}
              />
            </div>

            <Textarea
              label="Notes"
              rows={2}
              placeholder="Optional shipment remarks..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </CardContent>
        </Card>

        <div className="flex flex-wrap justify-end gap-2">
          <Link to="/dispatches">
            <Button variant="secondary" disabled={submitting}>
              Cancel
            </Button>
          </Link>
          <Button type="submit" loading={submitting}>
            Record Dispatch
          </Button>
        </div>
      </form>
    </PageContainer>
  );
}
