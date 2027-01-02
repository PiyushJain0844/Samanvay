import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Clock, Info, Truck } from 'lucide-react';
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
import { dispatchService } from '../../services/dispatchService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatRoleLabel } from '../../utils/roles.js';
import { formatDate } from '../../utils/purchaseOrders.js';
import { WorkflowStepper } from '../../components/workflow/WorkflowStepper.jsx';

export function DispatchDetailPage() {
  const { id } = useParams();
  const { hasRole } = useAuth();
  const canManage = hasRole('admin', 'purchase_manager');

  const [dispatch, setDispatch] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [transitOpen, setTransitOpen] = useState(false);
  const [updating, setUpdating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dispatchData, historyData] = await Promise.all([
        dispatchService.getById(id),
        dispatchService.getHistory(id),
      ]);
      setDispatch(dispatchData);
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

  async function handleMarkInTransit() {
    setUpdating(true);
    try {
      await dispatchService.markInTransit(id);
      setTransitOpen(false);
      await loadData();
    } catch (err) {
      setError(extractApiError(err).message);
      setTransitOpen(false);
    } finally {
      setUpdating(false);
    }
  }

  if (loading) {
    return <LoadingState label="Loading dispatch details..." />;
  }

  if (error || !dispatch) {
    return (
      <div className="space-y-4">
        <Link to="/dispatches">
          <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
            Dispatches
          </Button>
        </Link>
        <ErrorState
          title="Unable to load dispatch"
          message={error || 'Dispatch record not found.'}
          onRetry={loadData}
        />
      </div>
    );
  }

  const isGateOrAdmin = hasRole('admin', 'gate_staff');
  const status = dispatch.dispatchStatus;
  const dispatchSteps = [
    {
      key: 'po',
      label: 'PO Approved',
      state: 'completed',
      to: dispatch.purchaseOrder ? `/purchase-orders/${dispatch.purchaseOrder}` : '/purchase-orders',
    },
    {
      key: 'prepared',
      label: 'Dispatch Prepared',
      state: status === 'prepared' ? 'active' : status === 'cancelled' ? 'rejected' : 'completed',
    },
    {
      key: 'in_transit',
      label: status === 'delayed' ? 'In Transit (Delayed)' : 'In Transit',
      state:
        ['in_transit', 'delayed'].includes(status)
          ? 'active'
          : ['arrived_at_gate', 'completed'].includes(status)
            ? 'completed'
            : status === 'cancelled'
              ? 'rejected'
              : 'upcoming',
    },
    {
      key: 'arrived_at_gate',
      label: 'Gate Arrival',
      state:
        status === 'arrived_at_gate'
          ? 'active'
          : status === 'completed'
            ? 'completed'
            : 'upcoming',
      to: '/gate-arrivals',
    },
  ];

  return (
    <PageContainer
      title={dispatch.dispatchNumber}
      description={`PO: ${dispatch.poNumberSnapshot} • Supplier: ${dispatch.supplierNameSnapshot}`}
      badgeStatus={dispatch.dispatchStatus?.toUpperCase()}
      actions={
        <>
          <Link to="/dispatches">
            <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
              Dispatches
            </Button>
          </Link>
          {dispatch.purchaseOrder && (
            <Link to={`/purchase-orders/${dispatch.purchaseOrder}`}>
              <Button variant="secondary" size="sm">
                View PO {dispatch.poNumberSnapshot}
              </Button>
            </Link>
          )}
          {isGateOrAdmin && ['prepared', 'in_transit', 'delayed'].includes(status) && (
            <Link to="/gate-arrivals">
              <Button variant="secondary" size="sm">
                Gate Arrivals
              </Button>
            </Link>
          )}
          {canManage && ['prepared', 'delayed'].includes(dispatch.dispatchStatus) && (
            <Button size="sm" leftIcon={Truck} onClick={() => setTransitOpen(true)}>
              Mark In Transit
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        <div className="flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
          <p>
            Dispatches track incoming shipments only and do <span className="font-semibold">not</span> add stock to available inventory. Vehicle arrival must be registered and verified at the plant gate before creating a Goods Receipt.
          </p>
        </div>

        <WorkflowStepper steps={dispatchSteps} className="lg:grid-cols-4" />

        <Card>
          <CardHeader>
            <CardTitle>Shipment &amp; Transport Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 text-sm">
              <div>
                <dt className="text-xs font-medium text-ink-muted">Purchase Order</dt>
                <dd className="mt-0.5 font-medium text-ink-primary">
                  {dispatch.purchaseOrder ? (
                    <Link
                      to={`/purchase-orders/${dispatch.purchaseOrder}`}
                      className="font-mono text-brand-600 hover:underline"
                    >
                      {dispatch.poNumberSnapshot}
                    </Link>
                  ) : (
                    dispatch.poNumberSnapshot
                  )}
                </dd>
              </div>
              {[
                ['Supplier', `${dispatch.supplierNameSnapshot} (${dispatch.supplierCodeSnapshot})`],
                ['Vehicle Number', dispatch.vehicleNumber],
                ['Transporter', dispatch.transporterName || '—'],
                ['Driver', dispatch.driverName || '—'],
                ['Driver Phone', dispatch.driverPhone || '—'],
                ['Dispatch Date', formatDate(dispatch.dispatchDate)],
                ['Expected Arrival', formatDate(dispatch.expectedArrivalDate)],
                ['Invoice #', dispatch.invoiceNumber || '—'],
                ['Tracking / LR #', dispatch.trackingNumber || '—'],
                ['E-Way Bill #', dispatch.eWayBillNumber || '—'],
                ['Total Packages', String(dispatch.totalPackages ?? 0)],
              ].map(([label, val]) => (
                <div key={label}>
                  <dt className="text-xs font-medium text-ink-muted">{label}</dt>
                  <dd className="mt-0.5 font-medium text-ink-primary">{val}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Dispatched Items ({dispatch.items?.length || 0})</CardTitle>
          </CardHeader>
          <TableContainer className="border-0 rounded-none shadow-none">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Material</TableHeaderCell>
                  <TableHeaderCell align="right">Dispatched Qty</TableHeaderCell>
                  <TableHeaderCell>UoM</TableHeaderCell>
                  <TableHeaderCell>Batch #</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(dispatch.items || []).map((item, idx) => (
                  <TableRow key={item.id || idx}>
                    <TableCell>
                      <p className="font-medium text-ink-primary">{item.materialNameSnapshot}</p>
                      <p className="font-mono text-xs text-ink-muted">{item.materialCodeSnapshot}</p>
                    </TableCell>
                    <TableCell align="right" numeric>
                      {item.dispatchedQuantity}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{item.unitOfMeasurement}</TableCell>
                    <TableCell className="text-xs">{item.batchNumber || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Dispatch History</CardTitle>
              <CardDescription>Traceable shipment lifecycle events.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <p className="text-sm text-ink-muted">No dispatch events recorded.</p>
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
        open={transitOpen}
        onClose={() => setTransitOpen(false)}
        onConfirm={handleMarkInTransit}
        loading={updating}
        title="Mark Dispatch In Transit?"
        message={`Confirm that vehicle ${dispatch.vehicleNumber} for ${dispatch.dispatchNumber} is now in transit. Gate staff will see it in expected arrivals.`}
        confirmLabel="Mark In Transit"
      />
    </PageContainer>
  );
}
