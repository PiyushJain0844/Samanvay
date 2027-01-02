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
import { goodsReceiptService } from '../../services/goodsReceiptService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatDate } from '../../utils/purchaseOrders.js';
import { formatRoleLabel } from '../../utils/roles.js';
import { WorkflowStepper } from '../../components/workflow/WorkflowStepper.jsx';

export function GoodsReceiptDetailPage() {
  const { id } = useParams();
  const { hasRole } = useAuth();
  const canPost = hasRole('admin', 'warehouse_staff');

  const [grn, setGrn] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [postOpen, setPostOpen] = useState(false);
  const [posting, setPosting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [receipt, hist] = await Promise.all([
        goodsReceiptService.getById(id),
        goodsReceiptService.getHistory(id),
      ]);
      setGrn(receipt);
      setHistory(hist.history || []);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handlePostGrn() {
    setPosting(true);
    setActionError('');
    setSuccessMsg('');
    try {
      await goodsReceiptService.post(id, {});
      setPostOpen(false);
      setSuccessMsg(
        'Goods receipt posted successfully. Only accepted quantities are eligible for the inventory posting workflow.'
      );
      await loadData();
    } catch (err) {
      setActionError(extractApiError(err).message);
      setPostOpen(false);
    } finally {
      setPosting(false);
    }
  }

  if (loading) {
    return <LoadingState label="Loading goods receipt..." />;
  }

  if (error || !grn) {
    return (
      <div className="space-y-4">
        <Link to="/goods-receipts">
          <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
            Goods Receipts
          </Button>
        </Link>
        <ErrorState
          title="Unable to load goods receipt"
          message={error || 'Goods receipt not found.'}
          onRetry={loadData}
        />
      </div>
    );
  }

  const isPostable = ['draft', 'under_verification'].includes(grn.receiptStatus);

  return (
    <PageContainer
      title={`GRN ${grn.grnNumber}`}
      description={`Supplier: ${grn.supplierNameSnapshot} • PO: ${grn.poNumberSnapshot} • Gate Entry: ${grn.gateEntryNumberSnapshot}`}
      badgeStatus={grn.receiptStatus?.toUpperCase()}
      actions={
        <>
          <Link to="/goods-receipts">
            <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
              Goods Receipts
            </Button>
          </Link>
          <Link to="/goods-receipts/quality">
            <Button variant="secondary" size="sm">
              Quality Inspections
            </Button>
          </Link>
          {grn.receiptStatus === 'posted' && (
            <Link to="/inventory">
              <Button variant="secondary" size="sm">
                View Inventory
              </Button>
            </Link>
          )}
          {canPost && isPostable && (
            <Button size="sm" leftIcon={Send} onClick={() => setPostOpen(true)}>
              Post GRN
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        <div className="flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
          <p>
            Distinction check: <span className="font-semibold">Physically received</span> counts everything unloaded at the dock. Only <span className="font-semibold">accepted quantities</span> from a posted GRN are eligible for inventory posting; rejected, damaged, short, and excess quantities remain isolated.
          </p>
        </div>

        <WorkflowStepper
          className="lg:grid-cols-4"
          steps={[
            {
              key: 'gate',
              label: 'Gate Verified',
              state: 'completed',
              to: grn.gateArrival ? `/gate-arrivals/${grn.gateArrival}` : '/gate-arrivals',
            },
            {
              key: 'prepared',
              label: 'GRN Prepared',
              state: 'completed',
            },
            {
              key: 'inspection',
              label: 'Quality Inspection',
              state:
                grn.receiptStatus === 'posted'
                  ? 'completed'
                  : grn.receiptStatus === 'cancelled'
                    ? 'rejected'
                    : 'active',
              to: '/goods-receipts/quality',
            },
            {
              key: 'inventory',
              label: 'Accepted Inventory',
              state: grn.receiptStatus === 'posted' ? 'completed' : 'upcoming',
              to: grn.receiptStatus === 'posted' ? '/inventory' : undefined,
            },
          ]}
        />

        {actionError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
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

        {/* Prominent quantity distinction summary */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          {[
            { label: 'Ordered Qty', value: grn.totals?.orderedQuantity ?? 0, tone: 'text-ink-primary' },
            { label: 'Dispatched Qty', value: grn.totals?.dispatchedQuantity ?? 0, tone: 'text-ink-primary' },
            { label: 'Physically Received', value: grn.totals?.currentReceivedQuantity ?? 0, tone: 'text-brand-700' },
            { label: 'Accepted Qty', value: grn.totals?.acceptedQuantity ?? 0, tone: 'text-emerald-700' },
            { label: 'Rejected / Damaged', value: (grn.totals?.rejectedQuantity ?? 0) + (grn.totals?.damagedQuantity ?? 0), tone: 'text-rose-700' },
            { label: 'Short / Excess', value: `${grn.totals?.shortQuantity ?? 0} / ${grn.totals?.excessQuantity ?? 0}`, tone: 'text-amber-700' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-panel border border-surface-border bg-white px-4 py-3 shadow-panel"
            >
              <p className="text-[11px] font-medium text-ink-muted">{stat.label}</p>
              <p className={`mt-1 text-lg font-semibold tabular-nums ${stat.tone}`}>{stat.value}</p>
            </div>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Receipt &amp; Reference Summary</CardTitle>
            <StatusBadge status={grn.receiptStatus?.toUpperCase()} />
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs font-medium text-ink-muted">Gate Arrival</dt>
                <dd className="mt-0.5 font-mono font-medium">
                  <Link to={`/gate-arrivals/${grn.gateArrival}`} className="text-brand-600 hover:underline">
                    {grn.gateEntryNumberSnapshot}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-ink-muted">Dispatch</dt>
                <dd className="mt-0.5 font-mono font-medium">
                  <Link to={`/dispatches/${grn.dispatch}`} className="text-brand-600 hover:underline">
                    {grn.dispatchNumberSnapshot}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-ink-muted">Purchase Order</dt>
                <dd className="mt-0.5 font-mono font-medium">
                  <Link to={`/purchase-orders/${grn.purchaseOrder}`} className="text-brand-600 hover:underline">
                    {grn.poNumberSnapshot}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-ink-muted">Received Date</dt>
                <dd className="mt-0.5 font-medium text-ink-primary">{formatDate(grn.receivedDate)}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-ink-muted">Supplier</dt>
                <dd className="mt-0.5 font-medium text-ink-primary">{grn.supplierNameSnapshot}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-ink-muted">Posted At</dt>
                <dd className="mt-0.5 font-medium text-ink-primary">
                  {grn.postedAt ? new Date(grn.postedAt).toLocaleString() : 'Not posted yet'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium text-ink-muted">Remarks</dt>
                <dd className="mt-0.5 text-ink-secondary">{grn.remarks || '—'}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Material Reconciliation Breakdown</CardTitle>
          </CardHeader>
          <TableContainer className="border-0 rounded-none shadow-none">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Material</TableHeaderCell>
                  <TableHeaderCell align="right">Ordered</TableHeaderCell>
                  <TableHeaderCell align="right">Dispatched</TableHeaderCell>
                  <TableHeaderCell align="right">Prev. Recv</TableHeaderCell>
                  <TableHeaderCell align="right">Physically Received</TableHeaderCell>
                  <TableHeaderCell align="right">Accepted</TableHeaderCell>
                  <TableHeaderCell align="right">Rejected</TableHeaderCell>
                  <TableHeaderCell align="right">Damaged</TableHeaderCell>
                  <TableHeaderCell align="right">Short</TableHeaderCell>
                  <TableHeaderCell align="right">Excess</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(grn.items || []).map((item) => (
                  <TableRow key={item.material}>
                    <TableCell>
                      <p className="font-mono text-xs font-semibold text-ink-primary">
                        {item.materialCodeSnapshot}
                      </p>
                      <p className="text-xs text-ink-muted">{item.materialNameSnapshot}</p>
                    </TableCell>
                    <TableCell align="right" className="tabular-nums text-xs">
                      {item.orderedQuantity} {item.unitOfMeasurement}
                    </TableCell>
                    <TableCell align="right" className="tabular-nums text-xs">
                      {item.dispatchedQuantity}
                    </TableCell>
                    <TableCell align="right" className="tabular-nums text-xs text-ink-muted">
                      {item.previouslyReceivedQuantity}
                    </TableCell>
                    <TableCell align="right" className="tabular-nums font-medium text-brand-700">
                      {item.currentReceivedQuantity}
                    </TableCell>
                    <TableCell align="right" className="tabular-nums font-semibold text-emerald-700">
                      {item.acceptedQuantity}
                    </TableCell>
                    <TableCell align="right" className="tabular-nums text-rose-700">
                      {item.rejectedQuantity}
                    </TableCell>
                    <TableCell align="right" className="tabular-nums text-rose-700">
                      {item.damagedQuantity}
                    </TableCell>
                    <TableCell align="right" className="tabular-nums text-amber-700">
                      {item.shortQuantity}
                    </TableCell>
                    <TableCell align="right" className="tabular-nums text-amber-700">
                      {item.excessQuantity}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Receipt History</CardTitle>
            <CardDescription>Immutable audit log of preparation, verification, and posting events.</CardDescription>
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
        open={postOpen}
        onClose={() => setPostOpen(false)}
        onConfirm={handlePostGrn}
        loading={posting}
        title="Post Goods Receipt?"
        message={`Post GRN ${grn.grnNumber}? Posted receipts are locked and cannot be posted again. Only accepted quantity (${grn.totals?.acceptedQuantity ?? 0}) will be eligible for inventory posting.`}
        confirmLabel="Post GRN"
      />
    </PageContainer>
  );
}
