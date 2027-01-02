import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  Send,
  XCircle,
  Ban,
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
  LoadingState,
  Modal,
  StatusBadge,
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
import { purchaseOrderService } from '../../services/purchaseOrderService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatRoleLabel } from '../../utils/roles.js';
import { PO_LIFECYCLE_STEPS, formatCurrency, formatDate } from '../../utils/purchaseOrders.js';
import { Truck } from 'lucide-react';

export function PurchaseOrderDetailPage() {
  const { id } = useParams();
  const { user, hasRole } = useAuth();
  const canManage = hasRole('admin', 'purchase_manager');
  const canApprove = hasRole('admin', 'plant_manager');

  const [po, setPo] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');

  const [confirmAction, setConfirmAction] = useState(null);
  const [reasonModal, setReasonModal] = useState(null);
  const [reasonText, setReasonText] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [acting, setActing] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [orderData, historyData] = await Promise.all([
        purchaseOrderService.getById(id),
        purchaseOrderService.getHistory(id),
      ]);
      setPo(orderData);
      setHistory(historyData.history || []);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function executeConfirmedAction() {
    if (!confirmAction) return;
    setActing(true);
    setActionError('');
    try {
      if (confirmAction.type === 'submit') {
        await purchaseOrderService.submit(id);
      } else if (confirmAction.type === 'approve') {
        await purchaseOrderService.approve(id);
      }
      setConfirmAction(null);
      await loadData();
    } catch (err) {
      setActionError(extractApiError(err).message);
      setConfirmAction(null);
    } finally {
      setActing(false);
    }
  }

  async function executeReasonAction(event) {
    event.preventDefault();
    const trimmed = reasonText.trim();
    if (trimmed.length < 5) {
      setReasonError('Please provide a clear reason (at least 5 characters).');
      return;
    }

    setActing(true);
    setActionError('');
    try {
      if (reasonModal.type === 'reject') {
        await purchaseOrderService.reject(id, trimmed);
      } else if (reasonModal.type === 'cancel') {
        await purchaseOrderService.cancel(id, trimmed);
      }
      setReasonModal(null);
      setReasonText('');
      setReasonError('');
      await loadData();
    } catch (err) {
      setReasonError(extractApiError(err).message);
    } finally {
      setActing(false);
    }
  }

  if (loading) {
    return <LoadingState label="Loading purchase order..." />;
  }

  if (error || !po) {
    return (
      <div className="space-y-4">
        <Link to="/purchase-orders">
          <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
            Purchase Orders
          </Button>
        </Link>
        <ErrorState
          title="Unable to load purchase order"
          message={error || 'Purchase order not found.'}
          onRetry={loadData}
        />
      </div>
    );
  }

  const showPricing = 'totalAmount' in po;
  const isSelfAuthored =
    user && (String(po.createdBy) === String(user.id) || String(po.submittedBy) === String(user.id));
  const currentStepIndex = PO_LIFECYCLE_STEPS.findIndex((step) => step.key === po.status);
  const canCancelStatus = ['draft', 'pending_approval', 'rejected', 'approved'].includes(po.status);

  return (
    <PageContainer
      title={po.poNumber}
      description={`Supplier: ${po.supplierNameSnapshot} (${po.supplierCodeSnapshot}) • Rev ${po.revisionNumber ?? 1}`}
      badgeStatus={po.status?.toUpperCase()}
      actions={
        <>
          <Link to="/purchase-orders">
            <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
              Purchase Orders
            </Button>
          </Link>
          {canManage &&
            ['approved', 'partially_dispatched', 'partially_received'].includes(po.status) && (
              <Link to="/dispatches/new">
                <Button variant="secondary" size="sm" leftIcon={Truck}>
                  Record Dispatch
                </Button>
              </Link>
            )}
          {canManage && ['draft', 'rejected'].includes(po.status) && (
            <Button
              size="sm"
              leftIcon={Send}
              onClick={() =>
                setConfirmAction({
                  type: 'submit',
                  title:
                    po.status === 'rejected' ? 'Resubmit for Approval?' : 'Submit for Approval?',
                  message: `Submit ${po.poNumber} for approval? Details will be locked while under review.`,
                  confirmLabel: po.status === 'rejected' ? 'Resubmit' : 'Submit',
                })
              }
            >
              {po.status === 'rejected' ? 'Resubmit' : 'Submit for Approval'}
            </Button>
          )}
          {canApprove && po.status === 'pending_approval' && (
            <>
              <Button
                size="sm"
                leftIcon={CheckCircle2}
                disabled={isSelfAuthored}
                title={
                  isSelfAuthored
                    ? 'Separation of duties: you cannot approve a PO you created or submitted.'
                    : undefined
                }
                onClick={() =>
                  setConfirmAction({
                    type: 'approve',
                    title: 'Approve Purchase Order?',
                    message: `Approving ${po.poNumber} authorizes dispatch. Inventory will NOT increase until verified Goods Receipt posting.`,
                    confirmLabel: 'Approve PO',
                  })
                }
              >
                Approve PO
              </Button>
              <Button
                variant="dangerOutline"
                size="sm"
                leftIcon={XCircle}
                onClick={() => {
                  setReasonText('');
                  setReasonError('');
                  setReasonModal({
                    type: 'reject',
                    title: 'Reject Purchase Order',
                    description: 'Provide a clear reason for rejecting this purchase order.',
                    confirmLabel: 'Reject PO',
                  });
                }}
              >
                Reject PO
              </Button>
            </>
          )}
          {(canManage || canApprove) && canCancelStatus && (
            <Button
              variant="dangerOutline"
              size="sm"
              leftIcon={Ban}
              onClick={() => {
                setReasonText('');
                setReasonError('');
                setReasonModal({
                  type: 'cancel',
                  title: 'Cancel Purchase Order',
                  description: 'Provide a mandatory cancellation reason. Audit history will remain preserved.',
                  confirmLabel: 'Cancel PO',
                });
              }}
            >
              Cancel PO
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        {actionError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        )}

        {po.status === 'rejected' && po.rejectionReason && (
          <div className="rounded-panel border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
            <p className="font-semibold">Rejected Reason:</p>
            <p className="mt-0.5">{po.rejectionReason}</p>
          </div>
        )}

        {po.status === 'cancelled' && po.cancellationReason && (
          <div className="rounded-panel border border-slate-300 bg-slate-100 px-4 py-3 text-xs text-slate-800">
            <p className="font-semibold">Cancellation Reason:</p>
            <p className="mt-0.5">{po.cancellationReason}</p>
          </div>
        )}

        {canApprove && po.status === 'pending_approval' && isSelfAuthored && (
          <div className="flex items-start gap-2 rounded-panel border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              Separation of duties policy: another authorized approver must approve this purchase order because you created or submitted it.
            </p>
          </div>
        )}

        {/* Lifecycle Progress Stepper */}
        <Card>
          <CardHeader>
            <CardTitle>Workflow Status</CardTitle>
            <CardDescription>
              Dispatch and receipt stages update automatically from recorded shipments and verified goods receipts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {PO_LIFECYCLE_STEPS.map((step, index) => {
                const isDone = currentStepIndex > index;
                const isCurrent = currentStepIndex === index;
                return (
                  <div
                    key={step.key}
                    className={`rounded-control border px-2.5 py-2 text-center text-[11px] font-medium ${
                      isCurrent
                        ? 'border-brand-600 bg-brand-50 text-brand-800'
                        : isDone
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-surface-border bg-slate-50 text-ink-muted'
                    }`}
                  >
                    {step.label}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Order Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Supplier</dt>
                  <dd className="mt-0.5 font-medium text-ink-primary">
                    {po.supplierNameSnapshot} ({po.supplierCodeSnapshot})
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Status</dt>
                  <dd className="mt-1">
                    <StatusBadge status={po.status?.toUpperCase()} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Order Date</dt>
                  <dd className="mt-0.5 font-medium text-ink-primary">{formatDate(po.orderDate)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Expected Delivery</dt>
                  <dd className="mt-0.5 font-medium text-ink-primary">
                    {formatDate(po.expectedDeliveryDate)}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs font-medium text-ink-muted">Delivery Address</dt>
                  <dd className="mt-0.5 text-ink-secondary">{po.deliveryAddress || '—'}</dd>
                </div>
                {po.notes && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium text-ink-muted">Notes</dt>
                    <dd className="mt-0.5 text-ink-secondary">{po.notes}</dd>
                  </div>
                )}
              </dl>
            </CardContent>
          </Card>

          {showPricing && (
            <Card>
              <CardHeader>
                <CardTitle>Order Totals</CardTitle>
                <CardDescription>Server-verified calculations</CardDescription>
              </CardHeader>
              <CardContent>
                <dl className="space-y-3 text-sm">
                  <div className="flex justify-between text-ink-secondary">
                    <dt>Subtotal</dt>
                    <dd className="tabular-nums">{formatCurrency(po.subtotal)}</dd>
                  </div>
                  <div className="flex justify-between text-ink-secondary">
                    <dt>Tax Amount</dt>
                    <dd className="tabular-nums">{formatCurrency(po.taxAmount)}</dd>
                  </div>
                  <div className="flex justify-between border-t border-surface-border pt-3 text-base font-semibold text-ink-primary">
                    <dt>Total Amount</dt>
                    <dd className="tabular-nums">{formatCurrency(po.totalAmount)}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          )}
        </div>

        <Card className="overflow-hidden">
          <CardHeader>
            <div>
              <CardTitle>Line Items ({po.items?.length || 0})</CardTitle>
              <CardDescription>Immutable material snapshots recorded at order creation.</CardDescription>
            </div>
          </CardHeader>
          <TableContainer className="border-0 rounded-none shadow-none">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Material</TableHeaderCell>
                  <TableHeaderCell align="right">Ordered Qty</TableHeaderCell>
                  <TableHeaderCell>UoM</TableHeaderCell>
                  {showPricing && <TableHeaderCell align="right">Unit Price</TableHeaderCell>}
                  {showPricing && <TableHeaderCell align="right">Tax %</TableHeaderCell>}
                  {showPricing && <TableHeaderCell align="right">Line Total</TableHeaderCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {(po.items || []).map((item, idx) => (
                  <TableRow key={item.id || idx}>
                    <TableCell>
                      <p className="font-medium text-ink-primary">{item.materialNameSnapshot}</p>
                      <p className="font-mono text-xs text-ink-muted">{item.materialCodeSnapshot}</p>
                    </TableCell>
                    <TableCell align="right" numeric>
                      {item.orderedQuantity}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{item.unitOfMeasurement}</TableCell>
                    {showPricing && (
                      <TableCell align="right" numeric>
                        {formatCurrency(item.unitPrice)}
                      </TableCell>
                    )}
                    {showPricing && (
                      <TableCell align="right" numeric>
                        {item.taxPercentage}%
                      </TableCell>
                    )}
                    {showPricing && (
                      <TableCell align="right" numeric className="font-medium text-ink-primary">
                        {formatCurrency(item.lineTotal)}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Approval &amp; Workflow History</CardTitle>
              <CardDescription>Persistent audit trail of every transition and decision.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <p className="text-sm text-ink-muted">No workflow events recorded.</p>
            ) : (
              <ol className="space-y-4">
                {history.map((entry, idx) => (
                  <li key={entry.id || idx} className="flex items-start gap-3">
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
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirmedAction}
        loading={acting}
        title={confirmAction?.title || 'Confirm'}
        message={confirmAction?.message || ''}
        confirmLabel={confirmAction?.confirmLabel || 'Confirm'}
      />

      <Modal
        open={Boolean(reasonModal)}
        onClose={acting ? undefined : () => setReasonModal(null)}
        size="sm"
        title={reasonModal?.title || 'Provide reason'}
        description={reasonModal?.description}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReasonModal(null)} disabled={acting}>
              Close
            </Button>
            <Button
              type="submit"
              form="po-reason-form"
              variant="danger"
              loading={acting}
            >
              {reasonModal?.confirmLabel || 'Confirm'}
            </Button>
          </>
        }
      >
        <form id="po-reason-form" onSubmit={executeReasonAction} className="space-y-3" noValidate>
          <Textarea
            label="Reason"
            rows={3}
            required
            placeholder="Enter a clear justification (minimum 5 characters)..."
            value={reasonText}
            onChange={(e) => {
              setReasonText(e.target.value);
              if (reasonError) setReasonError('');
            }}
            error={reasonError}
          />
        </form>
      </Modal>
    </PageContainer>
  );
}
