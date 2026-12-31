import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, Info, Send, XCircle, RotateCcw } from 'lucide-react';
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
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { purchaseOrderService } from '../../services/purchaseOrderService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatRoleLabel } from '../../utils/roles.js';
import { formatCurrency, formatDate } from '../../utils/purchaseOrders.js';

export function PurchaseOrderDetailPage() {
  const { id } = useParams();
  const { hasRole } = useAuth();
  const canManage = hasRole('admin', 'purchase_manager');
  const canApprove = hasRole('admin', 'plant_manager');

  const [po, setPo] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingAction, setPendingAction] = useState(null);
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

  async function executeStatusTransition() {
    if (!pendingAction) return;
    setActing(true);
    try {
      await purchaseOrderService.update(id, {
        status: pendingAction.status,
        statusNote: pendingAction.note || '',
      });
      setPendingAction(null);
      await loadData();
    } catch (err) {
      setError(extractApiError(err).message);
      setPendingAction(null);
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

  return (
    <PageContainer
      title={po.poNumber}
      description={`Supplier: ${po.supplierNameSnapshot} (${po.supplierCodeSnapshot})`}
      badgeStatus={po.status?.toUpperCase()}
      actions={
        <>
          <Link to="/purchase-orders">
            <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
              Purchase Orders
            </Button>
          </Link>
          {canManage && po.status === 'draft' && (
            <Button
              size="sm"
              leftIcon={Send}
              onClick={() =>
                setPendingAction({
                  status: 'pending_approval',
                  title: 'Submit for Approval?',
                  message: `Submit ${po.poNumber} for Plant Manager approval? Line items will be locked during review.`,
                  confirmLabel: 'Submit',
                  tone: 'primary',
                })
              }
            >
              Submit for Approval
            </Button>
          )}
          {canApprove && po.status === 'pending_approval' && (
            <Button
              size="sm"
              leftIcon={CheckCircle2}
              onClick={() =>
                setPendingAction({
                  status: 'approved',
                  title: 'Approve Purchase Order?',
                  message: `Approving ${po.poNumber} authorizes supplier dispatch. Inventory will NOT increase until verified Goods Receipt posting.`,
                  confirmLabel: 'Approve PO',
                  tone: 'primary',
                })
              }
            >
              Approve PO
            </Button>
          )}
          {canManage && po.status === 'pending_approval' && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={RotateCcw}
              onClick={() =>
                setPendingAction({
                  status: 'draft',
                  title: 'Return to Draft?',
                  message: `Return ${po.poNumber} to Draft status for revision?`,
                  confirmLabel: 'Return to Draft',
                  tone: 'warning',
                })
              }
            >
              Return to Draft
            </Button>
          )}
          {canManage && ['draft', 'pending_approval', 'approved'].includes(po.status) && (
            <Button
              variant="dangerOutline"
              size="sm"
              leftIcon={XCircle}
              onClick={() =>
                setPendingAction({
                  status: 'cancelled',
                  title: 'Cancel Purchase Order?',
                  message: `Cancel ${po.poNumber}? Historical audit records will remain preserved.`,
                  confirmLabel: 'Cancel PO',
                  tone: 'danger',
                })
              }
            >
              Cancel PO
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        <div className="flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
          <p>
            This purchase order tracks procurement commitments only and does <span className="font-semibold">not</span> change available inventory.
          </p>
        </div>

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
                {po.termsAndConditions && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium text-ink-muted">Terms &amp; Conditions</dt>
                    <dd className="mt-0.5 text-ink-secondary">{po.termsAndConditions}</dd>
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
              <CardDescription>
                Material codes and names are captured as immutable snapshots from creation.
              </CardDescription>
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
              <CardTitle>Lifecycle History</CardTitle>
              <CardDescription>Immutable record of creation, updates, approvals, and status changes.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <p className="text-sm text-ink-muted">No history events recorded.</p>
            ) : (
              <ol className="space-y-4">
                {history.map((entry, idx) => (
                  <li key={idx} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-surface-border bg-slate-50 text-ink-muted">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-ink-primary">
                          {entry.action.replace(/_/g, ' ')}
                        </span>
                        <StatusBadge status={entry.toStatus?.toUpperCase()} />
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        By {entry.actorName || 'User'} ({formatRoleLabel(entry.actorRole)}) •{' '}
                        {entry.timestamp ? new Date(entry.timestamp).toLocaleString() : '—'}
                      </p>
                      {entry.note && <p className="mt-1 text-xs text-ink-secondary">{entry.note}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        onConfirm={executeStatusTransition}
        loading={acting}
        tone={pendingAction?.tone || 'primary'}
        title={pendingAction?.title || 'Confirm action'}
        message={pendingAction?.message || ''}
        confirmLabel={pendingAction?.confirmLabel || 'Confirm'}
      />
    </PageContainer>
  );
}
