import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  Plus,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  ErrorState,
  Input,
  LoadingState,
  Select,
  StatusBadge,
  Textarea,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { gateArrivalService } from '../../services/gateArrivalService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatRoleLabel } from '../../utils/roles.js';
import { WorkflowStepper } from '../../components/workflow/WorkflowStepper.jsx';

const DISCREPANCY_TYPE_OPTIONS = [
  { value: 'missing_document', label: 'Missing Document' },
  { value: 'vehicle_mismatch', label: 'Vehicle Mismatch' },
  { value: 'supplier_mismatch', label: 'Supplier Mismatch' },
  { value: 'package_shortage', label: 'Package Shortage' },
  { value: 'package_excess', label: 'Package Excess' },
  { value: 'physical_damage', label: 'Physical Damage' },
  { value: 'seal_broken', label: 'Seal Broken' },
  { value: 'other', label: 'Other' },
];

const SEVERITY_OPTIONS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

const VERIF_STATUS_OPTIONS = [
  { value: 'verified', label: 'Verified (Ready for Warehouse)' },
  { value: 'discrepancy_found', label: 'Discrepancy Found' },
  { value: 'rejected', label: 'Rejected at Gate' },
];

function CheckIndicator({ label, checked, onChange, disabled }) {
  return (
    <label
      className={`flex items-center justify-between gap-3 rounded-control border px-3 py-2.5 text-sm ${
        checked
          ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
          : 'border-amber-200 bg-amber-50/60 text-amber-900'
      } ${disabled ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span className="flex items-center gap-2.5">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
        />
        <span className="font-medium text-xs">{label}</span>
      </span>
      {checked ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
      ) : (
        <XCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
      )}
    </label>
  );
}

export function GateArrivalDetailPage() {
  const { id } = useParams();
  const { hasRole } = useAuth();
  const canVerify = hasRole('admin', 'gate_staff');

  const [arrival, setArrival] = useState(null);
  const [verification, setVerification] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [forwardOpen, setForwardOpen] = useState(false);

  // Verification form state
  const [vehicleNumberVerified, setVehicleNumberVerified] = useState(false);
  const [supplierVerified, setSupplierVerified] = useState(false);
  const [dispatchRefVerified, setDispatchRefVerified] = useState(true);
  const [purchaseOrderRefVerified, setPurchaseOrderRefVerified] = useState(true);
  const [driverDetailsVerified, setDriverDetailsVerified] = useState(true);
  const [arrivalDateTimeVerified, setArrivalDateTimeVerified] = useState(true);
  const [invoiceAvailable, setInvoiceAvailable] = useState(false);
  const [challanAvailable, setChallanAvailable] = useState(false);
  const [eWayBillApplicable, setEWayBillApplicable] = useState(false);
  const [eWayBillAvailable, setEWayBillAvailable] = useState(false);
  const [packageCount, setPackageCount] = useState('0');
  const [conditionRemarks, setConditionRemarks] = useState('');
  const [discrepancies, setDiscrepancies] = useState([]);
  const [verificationStatus, setVerificationStatus] = useState('verified');
  const [rejectionReason, setRejectionReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await gateArrivalService.getVerification(id);
      setArrival(data.gateArrival);
      setVerification(data.verification);

      if (data.verification) {
        const v = data.verification;
        setVehicleNumberVerified(v.vehicleNumberVerified);
        setSupplierVerified(v.supplierVerified);
        setDispatchRefVerified(v.dispatchRefVerified);
        setPurchaseOrderRefVerified(v.purchaseOrderRefVerified);
        setDriverDetailsVerified(v.driverDetailsVerified);
        setArrivalDateTimeVerified(v.arrivalDateTimeVerified ?? true);
        setInvoiceAvailable(v.documentsVerified.invoiceAvailable);
        setChallanAvailable(v.documentsVerified.challanAvailable);
        setEWayBillApplicable(v.documentsVerified.eWayBillApplicable);
        setEWayBillAvailable(v.documentsVerified.eWayBillAvailable);
        setPackageCount(String(v.packageCount ?? 0));
        setConditionRemarks(v.conditionRemarks || '');
        setDiscrepancies(v.discrepancies || []);
        setVerificationStatus(v.verificationStatus);
        setRejectionReason(v.rejectionReason || '');
      } else if (data.gateArrival) {
        setPackageCount(String(data.gateArrival.expectedPackages ?? 0));
      }
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function addDiscrepancy() {
    setDiscrepancies((prev) => [
      ...prev,
      { type: 'physical_damage', severity: 'medium', description: '' },
    ]);
  }

  function updateDiscrepancy(idx, field, val) {
    setDiscrepancies((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      return next;
    });
  }

  function removeDiscrepancy(idx) {
    setDiscrepancies((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSaveVerification(event) {
    event.preventDefault();
    setFormError('');
    setSuccessMsg('');

    if (verificationStatus === 'rejected' && rejectionReason.trim().length < 5) {
      setFormError('Rejection reason is required (minimum 5 characters).');
      return;
    }

    const cleanDiscrepancies = discrepancies
      .map((d) => ({ ...d, description: d.description.trim() }))
      .filter((d) => d.description.length > 0);

    const payload = {
      vehicleNumberVerified,
      supplierVerified,
      dispatchRefVerified,
      purchaseOrderRefVerified,
      driverDetailsVerified,
      arrivalDateTimeVerified,
      documentsVerified: {
        invoiceAvailable,
        challanAvailable,
        eWayBillApplicable,
        eWayBillAvailable,
      },
      packageCount: Number(packageCount || 0),
      conditionRemarks: conditionRemarks.trim(),
      discrepancies: cleanDiscrepancies,
      verificationStatus,
      rejectionReason: verificationStatus === 'rejected' ? rejectionReason.trim() : '',
    };

    setSubmitting(true);
    try {
      if (verification) {
        await gateArrivalService.updateVerification(id, payload);
        setSuccessMsg('Gate verification updated.');
      } else {
        await gateArrivalService.submitVerification(id, payload);
        setSuccessMsg('Gate verification recorded.');
      }
      await loadData();
    } catch (err) {
      setFormError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForwardToWarehouse() {
    setSubmitting(true);
    setFormError('');
    try {
      await gateArrivalService.forwardToWarehouse(id, {});
      setForwardOpen(false);
      setSuccessMsg('Verified arrival forwarded to warehouse dock.');
      await loadData();
    } catch (err) {
      setFormError(extractApiError(err).message);
      setForwardOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <LoadingState label="Loading gate verification..." />;
  }

  if (error || !arrival) {
    return (
      <div className="space-y-4">
        <Link to="/gate-arrivals">
          <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
            Gate Arrivals
          </Button>
        </Link>
        <ErrorState
          title="Unable to load gate arrival"
          message={error || 'Gate arrival not found.'}
          onRetry={loadData}
        />
      </div>
    );
  }

  const isLocked = ['forwarded_to_warehouse', 'sent_to_warehouse', 'completed'].includes(
    arrival.status
  );
  const canCreateGrn = hasRole('admin', 'warehouse_staff');
  const formDisabled = !canVerify || isLocked;

  const isRejectedGate =
    arrival.verificationStatus === 'rejected' || arrival.arrivalStatus === 'rejected_at_gate';
  const isForwarded =
    arrival.status === 'forwarded_to_warehouse' || arrival.arrivalStatus === 'sent_to_warehouse';

  const gateSteps = [
    {
      key: 'dispatch',
      label: 'Dispatched',
      state: 'completed',
      to: arrival.dispatch ? `/dispatches/${arrival.dispatch}` : '/dispatches',
    },
    {
      key: 'arrived',
      label: 'Gate Arrived',
      state: 'completed',
    },
    {
      key: 'verified',
      label: 'Gate Verification',
      state: isRejectedGate
        ? 'rejected'
        : arrival.verificationStatus === 'verified'
          ? 'completed'
          : 'active',
    },
    {
      key: 'warehouse',
      label: 'Warehouse GRN',
      state: isForwarded ? 'active' : isRejectedGate ? 'rejected' : 'upcoming',
      to: isForwarded ? '/goods-receipts/new' : undefined,
    },
  ];

  return (
    <PageContainer
      title={`Gate Entry ${arrival.gateEntryNumber}`}
      description={`Vehicle: ${arrival.vehicleNumber} • Supplier: ${arrival.supplierNameSnapshot} • PO: ${arrival.poNumberSnapshot}`}
      badgeStatus={arrival.verificationStatus?.toUpperCase()}
      actions={
        <>
          <Link to="/gate-arrivals">
            <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
              Gate Arrivals
            </Button>
          </Link>
          {canVerify && arrival.status === 'verified' && arrival.verificationStatus === 'verified' && (
            <Button size="sm" leftIcon={Send} onClick={() => setForwardOpen(true)}>
              Forward to Warehouse
            </Button>
          )}
          {canCreateGrn && isForwarded && (
            <Link to="/goods-receipts/new">
              <Button size="sm" leftIcon={Send}>
                Prepare Goods Receipt
              </Button>
            </Link>
          )}
        </>
      }
    >
      <div className="space-y-6">
        <div className="flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
          <p>
            Gate verification confirms physical vehicle arrival and paperwork only. It <span className="font-semibold">does not accept materials or increase inventory</span>. {!isForwarded && !isRejectedGate ? 'Goods Receipts remain blocked until verification passes and the arrival is forwarded to warehouse.' : ''}
          </p>
        </div>

        <WorkflowStepper steps={gateSteps} className="lg:grid-cols-4" />

        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-control border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Arrival &amp; Reference Summary</CardTitle>
            <StatusBadge status={arrival.status?.toUpperCase()} />
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
              <div>
                <dt className="text-xs font-medium text-ink-muted">Vehicle Number</dt>
                <dd className="mt-0.5 font-medium text-ink-primary">{arrival.vehicleNumber}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-ink-muted">Supplier</dt>
                <dd className="mt-0.5 font-medium text-ink-primary">{arrival.supplierNameSnapshot}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-ink-muted">Dispatch Ref</dt>
                <dd className="mt-0.5 font-medium text-ink-primary">
                  {arrival.dispatch ? (
                    <Link
                      to={`/dispatches/${arrival.dispatch}`}
                      className="font-mono text-brand-600 hover:underline"
                    >
                      {arrival.dispatchNumberSnapshot || 'View Dispatch'}
                    </Link>
                  ) : (
                    arrival.dispatchNumberSnapshot || '—'
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-ink-muted">PO Ref</dt>
                <dd className="mt-0.5 font-medium text-ink-primary">
                  {arrival.purchaseOrder ? (
                    <Link
                      to={`/purchase-orders/${arrival.purchaseOrder}`}
                      className="font-mono text-brand-600 hover:underline"
                    >
                      {arrival.poNumberSnapshot}
                    </Link>
                  ) : (
                    arrival.poNumberSnapshot
                  )}
                </dd>
              </div>
              {[
                ['Driver', arrival.driverName || '—'],
                ['Driver Phone', arrival.driverPhone || '—'],
                ['Arrival Time', arrival.arrivalTime ? new Date(arrival.arrivalTime).toLocaleString() : '—'],
                ['Expected Packages', String(arrival.expectedPackages ?? 0)],
              ].map(([label, val]) => (
                <div key={label}>
                  <dt className="text-xs font-medium text-ink-muted">{label}</dt>
                  <dd className="mt-0.5 font-medium text-ink-primary">{val}</dd>
                </div>
              ))}
            </dl>

            {arrival.expectedDispatch && (
              <div className="rounded-control border border-surface-border bg-slate-50 p-3.5">
                <p className="text-xs font-semibold text-ink-primary mb-2">
                  Expected Dispatch vs. Actual Arrival
                </p>
                <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-ink-muted">Vehicle: </span>
                    <span className="font-mono font-medium">
                      {arrival.expectedDispatch.vehicleNumber}
                    </span>{' '}
                    →{' '}
                    <span
                      className={`font-mono font-semibold ${
                        arrival.expectedDispatch.vehicleNumber === arrival.vehicleNumber
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {arrival.vehicleNumber}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted">Driver: </span>
                    <span className="font-medium">
                      {arrival.expectedDispatch.driverName || '—'}
                    </span>{' '}
                    → <span className="font-medium">{arrival.driverName || '—'}</span>
                  </div>
                  <div>
                    <span className="text-ink-muted">Expected Invoice: </span>
                    <span className="font-mono font-medium">
                      {arrival.expectedDispatch.invoiceNumber || '—'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <form onSubmit={handleSaveVerification} className="space-y-6" noValidate>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Vehicle &amp; Reference Checks</CardTitle>
                <CardDescription>Verify physical identity against expected dispatch.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                <CheckIndicator
                  label="Vehicle registration number verified"
                  checked={vehicleNumberVerified}
                  onChange={setVehicleNumberVerified}
                  disabled={formDisabled}
                />
                <CheckIndicator
                  label="Supplier identity verified"
                  checked={supplierVerified}
                  onChange={setSupplierVerified}
                  disabled={formDisabled}
                />
                <CheckIndicator
                  label="Dispatch reference matched"
                  checked={dispatchRefVerified}
                  onChange={setDispatchRefVerified}
                  disabled={formDisabled}
                />
                <CheckIndicator
                  label="Purchase order reference matched"
                  checked={purchaseOrderRefVerified}
                  onChange={setPurchaseOrderRefVerified}
                  disabled={formDisabled}
                />
                <CheckIndicator
                  label="Driver details verified"
                  checked={driverDetailsVerified}
                  onChange={setDriverDetailsVerified}
                  disabled={formDisabled}
                />
                <CheckIndicator
                  label="Arrival date & time verified"
                  checked={arrivalDateTimeVerified}
                  onChange={setArrivalDateTimeVerified}
                  disabled={formDisabled}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Document Checklist</CardTitle>
                <CardDescription>Missing documents are recorded as discrepancies automatically.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                <CheckIndicator
                  label="Supplier invoice available"
                  checked={invoiceAvailable}
                  onChange={setInvoiceAvailable}
                  disabled={formDisabled}
                />
                <CheckIndicator
                  label="Delivery challan available"
                  checked={challanAvailable}
                  onChange={setChallanAvailable}
                  disabled={formDisabled}
                />
                <label className="flex items-center gap-2 px-1 py-1 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={eWayBillApplicable}
                    disabled={formDisabled}
                    onChange={(e) => setEWayBillApplicable(e.target.checked)}
                    className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  />
                  <span>E-way bill applicable for this consignment</span>
                </label>
                {eWayBillApplicable && (
                  <CheckIndicator
                    label="E-way bill available"
                    checked={eWayBillAvailable}
                    onChange={setEWayBillAvailable}
                    disabled={formDisabled}
                  />
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Inspection Findings &amp; Outcome</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Physical Package Count"
                  type="number"
                  min="0"
                  value={packageCount}
                  onChange={(e) => setPackageCount(e.target.value)}
                  disabled={formDisabled}
                  required
                />
                <Select
                  label="Verification Status"
                  value={verificationStatus}
                  onChange={(e) => setVerificationStatus(e.target.value)}
                  options={VERIF_STATUS_OPTIONS}
                  disabled={formDisabled}
                  required
                />
              </div>

              <Textarea
                label="Physical Arrival Condition Remarks"
                rows={2}
                placeholder="Seal integrity, tarpaulin condition, visible packaging damage..."
                value={conditionRemarks}
                onChange={(e) => setConditionRemarks(e.target.value)}
                disabled={formDisabled}
              />

              {verificationStatus === 'rejected' && (
                <Textarea
                  label="Rejection Reason"
                  rows={2}
                  required
                  placeholder="Provide mandatory reason for rejecting vehicle at gate..."
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  disabled={formDisabled}
                />
              )}

              <div className="space-y-2 border-t border-surface-border pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-ink-primary">Discrepancies</p>
                  {!formDisabled && (
                    <Button variant="secondary" size="sm" leftIcon={Plus} onClick={addDiscrepancy}>
                      Add Discrepancy
                    </Button>
                  )}
                </div>
                {discrepancies.length === 0 ? (
                  <p className="text-xs text-ink-muted">No discrepancies recorded.</p>
                ) : (
                  <div className="space-y-2">
                    {discrepancies.map((item, idx) => (
                      <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
                        <div className="sm:col-span-3">
                          <Select
                            aria-label={`Discrepancy type ${idx + 1}`}
                            value={item.type}
                            onChange={(e) => updateDiscrepancy(idx, 'type', e.target.value)}
                            options={DISCREPANCY_TYPE_OPTIONS}
                            disabled={formDisabled}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Select
                            aria-label={`Discrepancy severity ${idx + 1}`}
                            value={item.severity}
                            onChange={(e) => updateDiscrepancy(idx, 'severity', e.target.value)}
                            options={SEVERITY_OPTIONS}
                            disabled={formDisabled}
                          />
                        </div>
                        <div className="sm:col-span-6">
                          <Input
                            aria-label={`Discrepancy remarks ${idx + 1}`}
                            placeholder="Describe issue (min 5 characters)..."
                            value={item.description}
                            onChange={(e) => updateDiscrepancy(idx, 'description', e.target.value)}
                            disabled={formDisabled}
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          {!formDisabled && (
                            <Button
                              variant="ghost"
                              size="iconSm"
                              aria-label={`Remove discrepancy ${idx + 1}`}
                              onClick={() => removeDiscrepancy(idx)}
                            >
                              <Trash2 className="h-4 w-4 text-rose-600" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {canVerify && !isLocked && (
                <div className="flex justify-end pt-2">
                  <Button type="submit" loading={submitting}>
                    {verification ? 'Update Verification' : 'Submit Verification'}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </form>

        <Card>
          <CardHeader>
            <CardTitle>Verification History</CardTitle>
            <CardDescription>Immutable log of gate inspections and forwarding events.</CardDescription>
          </CardHeader>
          <CardContent>
            {!verification?.history?.length ? (
              <p className="text-sm text-ink-muted">No verification history yet.</p>
            ) : (
              <ol className="space-y-4">
                {verification.history.map((entry, idx) => (
                  <li key={idx} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-surface-border bg-slate-50 text-ink-muted">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-ink-primary">
                          {entry.action.replace(/_/g, ' ')}
                        </span>
                        {entry.previousStatus && (
                          <>
                            <StatusBadge status={entry.previousStatus.toUpperCase()} />
                            <ArrowRight className="h-3 w-3 text-ink-subtle" aria-hidden="true" />
                          </>
                        )}
                        <StatusBadge status={entry.newStatus?.toUpperCase()} />
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        By {entry.actorName || 'User'} ({formatRoleLabel(entry.actorRole)}) •{' '}
                        {entry.timestamp ? new Date(entry.timestamp).toLocaleString() : '—'}
                      </p>
                      {entry.reason && <p className="mt-1 text-xs text-ink-secondary">{entry.reason}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={forwardOpen}
        onClose={() => setForwardOpen(false)}
        onConfirm={handleForwardToWarehouse}
        loading={submitting}
        title="Forward to Warehouse?"
        message={`Forward verified gate entry ${arrival.gateEntryNumber} (${arrival.vehicleNumber}) to the warehouse unloading dock? Inventory will NOT change until Goods Receipt verification and posting.`}
        confirmLabel="Forward to Warehouse"
      />
    </PageContainer>
  );
}
