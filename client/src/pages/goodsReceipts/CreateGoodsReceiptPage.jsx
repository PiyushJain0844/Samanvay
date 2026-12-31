import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Info } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  LoadingState,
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
import { gateArrivalService } from '../../services/gateArrivalService.js';
import { dispatchService } from '../../services/dispatchService.js';
import { purchaseOrderService } from '../../services/purchaseOrderService.js';
import { goodsReceiptService } from '../../services/goodsReceiptService.js';
import { extractApiError } from '../../services/apiClient.js';

function roundQty(val) {
  return Math.round((Number(val || 0) + Number.EPSILON) * 10000) / 10000;
}

export function CreateGoodsReceiptPage() {
  const navigate = useNavigate();

  const [verifiedArrivals, setVerifiedArrivals] = useState([]);
  const [loadingArrivals, setLoadingArrivals] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [grnNumber, setGrnNumber] = useState('');
  const [receivedDate, setReceivedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedArrivalId, setSelectedArrivalId] = useState('');
  const [selectedArrival, setSelectedArrival] = useState(null);
  const [linkedDispatch, setLinkedDispatch] = useState(null);
  const [linkedPo, setLinkedPo] = useState(null);
  const [rows, setRows] = useState([]);
  const [remarks, setRemarks] = useState('');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    gateArrivalService
      .list({ verificationStatus: 'verified', limit: 50 })
      .then((res) => setVerifiedArrivals(res.gateArrivals || []))
      .catch((err) => setError(extractApiError(err).message))
      .finally(() => setLoadingArrivals(false));
  }, []);

  async function handleSelectArrival(arrivalId) {
    setSelectedArrivalId(arrivalId);
    setSelectedArrival(null);
    setLinkedDispatch(null);
    setLinkedPo(null);
    setRows([]);
    setError('');

    if (!arrivalId) return;

    const arrival = verifiedArrivals.find((a) => a.id === arrivalId);
    if (!arrival) return;
    setSelectedArrival(arrival);

    setLoadingDetails(true);
    try {
      const [dispatch, po, postedGrnsRes] = await Promise.all([
        dispatchService.getById(arrival.dispatch),
        purchaseOrderService.getById(arrival.purchaseOrder),
        goodsReceiptService.list({
          purchaseOrder: arrival.purchaseOrder,
          receiptStatus: 'posted',
          limit: 100,
        }),
      ]);

      setLinkedDispatch(dispatch);
      setLinkedPo(po);

      const prevByPo = new Map();
      const prevByDispatch = new Map();
      for (const grn of postedGrnsRes.goodsReceipts || []) {
        const sameDispatch = grn.dispatch === dispatch.id;
        for (const item of grn.items || []) {
          prevByPo.set(item.material, roundQty((prevByPo.get(item.material) || 0) + item.currentReceivedQuantity));
          if (sameDispatch) {
            prevByDispatch.set(
              item.material,
              roundQty((prevByDispatch.get(item.material) || 0) + item.currentReceivedQuantity)
            );
          }
        }
      }

      const poItemMap = new Map((po.items || []).map((i) => [String(i.material), i]));
      const initialRows = (dispatch.items || []).map((dItem) => {
        const poItem = poItemMap.get(String(dItem.material)) || {};
        const prevPo = prevByPo.get(String(dItem.material)) || 0;
        const prevDisp = prevByDispatch.get(String(dItem.material)) || 0;
        const remainingExpected = Math.max(0, roundQty(dItem.dispatchedQuantity - prevDisp));
        return {
          material: String(dItem.material),
          materialCodeSnapshot: dItem.materialCodeSnapshot,
          materialNameSnapshot: dItem.materialNameSnapshot,
          unitOfMeasurement: dItem.unitOfMeasurement,
          orderedQuantity: poItem.orderedQuantity ?? dItem.dispatchedQuantity,
          dispatchedQuantity: dItem.dispatchedQuantity,
          previouslyReceivedQuantity: prevPo,
          remainingExpectedQuantity: remainingExpected,
          // Explicit physical count — never assumes dispatched qty was received
          currentReceivedQuantity: '',
          acceptedQuantity: '',
          rejectedQuantity: '0',
          damagedQuantity: '0',
          remarks: '',
        };
      });

      setRows(initialRows);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoadingDetails(false);
    }
  }

  function updateRow(idx, field, val) {
    setRows((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      return next;
    });
  }

  function getRowCheck(row) {
    const rec = roundQty(row.currentReceivedQuantity === '' ? 0 : row.currentReceivedQuantity);
    const acc = roundQty(row.acceptedQuantity === '' ? 0 : row.acceptedQuantity);
    const rej = roundQty(row.rejectedQuantity === '' ? 0 : row.rejectedQuantity);
    const dmg = roundQty(row.damagedQuantity === '' ? 0 : row.damagedQuantity);
    const sum = roundQty(acc + rej + dmg);
    const shortQty = Math.max(0, roundQty(row.remainingExpectedQuantity - rec));
    const excessQty = Math.max(0, roundQty(rec - row.remainingExpectedQuantity));
    const balanced = row.currentReceivedQuantity !== '' && Math.abs(sum - rec) <= 0.0001;
    return { rec, acc, rej, dmg, sum, shortQty, excessQty, balanced };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!grnNumber.trim() || !selectedArrivalId) {
      setError('GRN number and verified gate arrival selection are required.');
      return;
    }
    if (rows.length === 0) {
      setError('Select a verified gate arrival with dispatch items.');
      return;
    }

    for (const row of rows) {
      if (row.currentReceivedQuantity === '' || row.acceptedQuantity === '') {
        setError(`Enter actual physically received and accepted quantities for ${row.materialCodeSnapshot}.`);
        return;
      }
      const check = getRowCheck(row);
      if (!check.balanced) {
        setError(
          `${row.materialCodeSnapshot}: Accepted (${check.acc}) + Rejected (${check.rej}) + Damaged (${check.dmg}) must equal Physically Received (${check.rec}).`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const created = await goodsReceiptService.create({
        grnNumber: grnNumber.trim().toUpperCase(),
        gateArrival: selectedArrivalId,
        receivedDate,
        remarks: remarks.trim(),
        items: rows.map((row) => {
          const check = getRowCheck(row);
          return {
            material: row.material,
            currentReceivedQuantity: check.rec,
            acceptedQuantity: check.acc,
            rejectedQuantity: check.rej,
            damagedQuantity: check.dmg,
            shortQuantity: check.shortQty,
            excessQuantity: check.excessQty,
            remarks: row.remarks.trim(),
          };
        }),
      });
      navigate(`/goods-receipts/${created.id}`);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer
      title="Create Goods Receipt"
      description="Prepare a warehouse goods receipt against a gate-verified arrival with explicit physical counts and quality breakdown."
      actions={
        <Link to="/goods-receipts">
          <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
            Back to Goods Receipts
          </Button>
        </Link>
      }
    >
      <div className="mb-4 flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p>
          Enter actual warehouse counts explicitly. <span className="font-semibold">Physically received</span> quantities do not automatically equal dispatched or <span className="font-semibold">accepted</span> quantities. Draft receipts do not increase inventory.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        <Card>
          <CardHeader>
            <CardTitle>GRN Header &amp; Gate Arrival Selection</CardTitle>
            <CardDescription>Only gate-verified arrivals are eligible for goods receipt preparation.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {loadingArrivals ? (
              <LoadingState label="Loading verified gate arrivals..." className="border-0 py-4" />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input
                  label="GRN Number"
                  placeholder="e.g. GRN-2026-0001"
                  value={grnNumber}
                  onChange={(e) => setGrnNumber(e.target.value.toUpperCase())}
                  required
                />
                <Select
                  label="Verified Gate Arrival"
                  placeholder="Select verified arrival"
                  value={selectedArrivalId}
                  onChange={(e) => handleSelectArrival(e.target.value)}
                  options={verifiedArrivals.map((a) => ({
                    value: a.id,
                    label: `${a.gateEntryNumber} – ${a.vehicleNumber} (${a.poNumberSnapshot})`,
                  }))}
                  required
                />
                <Input
                  label="Received Date"
                  type="date"
                  value={receivedDate}
                  onChange={(e) => setReceivedDate(e.target.value)}
                  required
                />
              </div>
            )}

            {selectedArrival && linkedPo && linkedDispatch && (
              <div className="grid grid-cols-2 gap-3 rounded-control border border-surface-border bg-slate-50 p-3.5 text-xs sm:grid-cols-4">
                <div>
                  <p className="text-ink-muted">Purchase Order</p>
                  <p className="font-mono font-semibold text-ink-primary">{linkedPo.poNumber}</p>
                </div>
                <div>
                  <p className="text-ink-muted">Supplier Dispatch</p>
                  <p className="font-mono font-semibold text-ink-primary">{linkedDispatch.dispatchNumber}</p>
                </div>
                <div>
                  <p className="text-ink-muted">Supplier</p>
                  <p className="font-medium text-ink-primary">{linkedPo.supplierNameSnapshot}</p>
                </div>
                <div>
                  <p className="text-ink-muted">Vehicle #</p>
                  <p className="font-mono text-ink-primary">{selectedArrival.vehicleNumber}</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {loadingDetails && (
          <LoadingState label="Loading PO and dispatch line items..." />
        )}

        {rows.length > 0 && (
          <Card className="overflow-hidden">
            <CardHeader>
              <div>
                <CardTitle>Material-Wise Quantity Reconciliation</CardTitle>
                <CardDescription>
                  Accepted + Rejected + Damaged must equal Physically Received. Short and Excess reconcile automatically against remaining expected dispatch quantity.
                </CardDescription>
              </div>
            </CardHeader>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Material</TableHeaderCell>
                    <TableHeaderCell align="right">Ordered</TableHeaderCell>
                    <TableHeaderCell align="right">Dispatched</TableHeaderCell>
                    <TableHeaderCell align="right">Prev. Recv</TableHeaderCell>
                    <TableHeaderCell align="right">Physically Received *</TableHeaderCell>
                    <TableHeaderCell align="right">Accepted *</TableHeaderCell>
                    <TableHeaderCell align="right">Rejected</TableHeaderCell>
                    <TableHeaderCell align="right">Damaged</TableHeaderCell>
                    <TableHeaderCell align="right">Short / Excess</TableHeaderCell>
                    <TableHeaderCell>Balance</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((row, idx) => {
                    const check = getRowCheck(row);
                    return (
                      <TableRow key={row.material}>
                        <TableCell>
                          <p className="font-mono text-xs font-semibold text-ink-primary">
                            {row.materialCodeSnapshot}
                          </p>
                          <p className="text-xs text-ink-muted">{row.materialNameSnapshot}</p>
                        </TableCell>
                        <TableCell align="right" className="tabular-nums text-xs">
                          {row.orderedQuantity} {row.unitOfMeasurement}
                        </TableCell>
                        <TableCell align="right" className="tabular-nums text-xs">
                          {row.dispatchedQuantity}
                        </TableCell>
                        <TableCell align="right" className="tabular-nums text-xs text-ink-muted">
                          {row.previouslyReceivedQuantity}
                        </TableCell>
                        <TableCell align="right">
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={`Physically received ${row.materialCodeSnapshot}`}
                            value={row.currentReceivedQuantity}
                            onChange={(e) => updateRow(idx, 'currentReceivedQuantity', e.target.value)}
                            containerClassName="w-24 ml-auto"
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={`Accepted ${row.materialCodeSnapshot}`}
                            value={row.acceptedQuantity}
                            onChange={(e) => updateRow(idx, 'acceptedQuantity', e.target.value)}
                            containerClassName="w-24 ml-auto"
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={`Rejected ${row.materialCodeSnapshot}`}
                            value={row.rejectedQuantity}
                            onChange={(e) => updateRow(idx, 'rejectedQuantity', e.target.value)}
                            containerClassName="w-20 ml-auto"
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={`Damaged ${row.materialCodeSnapshot}`}
                            value={row.damagedQuantity}
                            onChange={(e) => updateRow(idx, 'damagedQuantity', e.target.value)}
                            containerClassName="w-20 ml-auto"
                          />
                        </TableCell>
                        <TableCell align="right" className="tabular-nums text-xs whitespace-nowrap">
                          {check.shortQty > 0 && (
                            <span className="text-amber-700 font-medium">Short: {check.shortQty}</span>
                          )}
                          {check.excessQty > 0 && (
                            <span className="text-rose-700 font-medium">Excess: {check.excessQty}</span>
                          )}
                          {check.shortQty === 0 && check.excessQty === 0 && (
                            <span className="text-ink-muted">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {check.balanced ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              OK
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-rose-700">
                              Sum: {check.sum}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>

            <CardContent className="border-t border-surface-border space-y-4">
              <Textarea
                label="Receipt Remarks"
                rows={2}
                placeholder="Notes on unloading condition, weighing slips, or inspection observations..."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />

              <div className="flex justify-end gap-2">
                <Link to="/goods-receipts">
                  <Button variant="secondary" disabled={submitting}>Cancel</Button>
                </Link>
                <Button type="submit" loading={submitting}>
                  Save Draft GRN
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </form>
    </PageContainer>
  );
}
