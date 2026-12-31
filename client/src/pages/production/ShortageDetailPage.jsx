import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, Info } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  LoadingState,
  Select,
  StatusBadge,
  Textarea,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { shortageService } from '../../services/shortageService.js';
import { purchaseOrderService } from '../../services/purchaseOrderService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatDate } from '../../utils/purchaseOrders.js';
import { formatRoleLabel } from '../../utils/roles.js';

const RESOLUTION_ACTION_OPTIONS = [
  { value: 'create_new_po', label: 'Create new purchase order' },
  { value: 'follow_up_existing_po', label: 'Follow up on existing purchase order' },
  { value: 'track_incoming_dispatch', label: 'Track incoming supplier dispatch' },
  { value: 'reallocate_inventory', label: 'Reallocate available inventory' },
  { value: 'release_unused_reservation', label: 'Release unused reservations' },
  { value: 'update_production_planning', label: 'Update production planning' },
  { value: 'manual_resolution', label: 'Record manual resolution remarks' },
];

export function ShortageDetailPage() {
  const { id } = useParams();
  const { hasRole } = useAuth();
  const canManage = hasRole('admin', 'production_manager');

  const [shortage, setShortage] = useState(null);
  const [history, setHistory] = useState([]);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [resolutionAction, setResolutionAction] = useState('create_new_po');
  const [linkedPoId, setLinkedPoId] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [targetResolutionDate, setTargetResolutionDate] = useState('');
  const [remarks, setRemarks] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [item, hist] = await Promise.all([
        shortageService.getById(id),
        shortageService.getHistory(id),
      ]);
      setShortage(item);
      setHistory(hist.history || []);
      setResolutionAction(item.resolutionAction || 'follow_up_existing_po');
      setLinkedPoId(item.linkedPurchaseOrder || '');
      setAssignedTo(item.assignedTo || '');
      setTargetResolutionDate(
        item.targetResolutionDate ? item.targetResolutionDate.slice(0, 10) : ''
      );
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!canManage) return;
    purchaseOrderService
      .list({ limit: 50 })
      .then((res) => setPurchaseOrders(res.purchaseOrders || []))
      .catch(() => setPurchaseOrders([]));
  }, [canManage]);

  async function handleAssign(event) {
    event.preventDefault();
    setActionError('');
    setSuccessMsg('');
    if (!assignedTo.trim()) {
      setActionError('Assignee user ID is required.');
      return;
    }
    setSubmitting(true);
    try {
      await shortageService.assign(id, {
        assignedTo: assignedTo.trim(),
        targetResolutionDate: targetResolutionDate || undefined,
        remarks: remarks.trim() || undefined,
      });
      setSuccessMsg('Shortage assignment updated.');
      await loadData();
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleInitiateProcurement() {
    setActionError('');
    setSuccessMsg('');
    if (!linkedPoId) {
      setActionError('Select a real Purchase Order to link before initiating procurement.');
      return;
    }
    setSubmitting(true);
    try {
      await shortageService.updateStatus(id, {
        shortageStatus: 'procurement_initiated',
        resolutionAction,
        linkedPurchaseOrder: linkedPoId,
        remarks: remarks.trim() || undefined,
      });
      setSuccessMsg('Linked PO and updated shortage status to procurement initiated.');
      await loadData();
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResolve() {
    setActionError('');
    setSuccessMsg('');
    if (remarks.trim().length < 5) {
      setActionError('Resolution remarks are required (minimum 5 characters).');
      return;
    }
    setSubmitting(true);
    try {
      await shortageService.resolve(id, {
        resolutionAction,
        remarks: remarks.trim(),
      });
      setSuccessMsg('Material shortage resolved.');
      setRemarks('');
      await loadData();
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <LoadingState label="Loading shortage details..." />;
  if (error || !shortage) {
    return (
      <div className="space-y-4">
        <Link to="/production/shortages"><Button variant="secondary" size="sm" leftIcon={ArrowLeft}>Shortages</Button></Link>
        <ErrorState title="Unable to load shortage" message={error || 'Not found.'} onRetry={loadData} />
      </div>
    );
  }

  const isActive = !['resolved', 'closed'].includes(shortage.shortageStatus);

  return (
    <PageContainer
      title={`Shortage ${shortage.shortageNumber}`}
      description={`${shortage.materialCodeSnapshot} – ${shortage.materialNameSnapshot} • Req: ${shortage.requirementNumberSnapshot}`}
      badgeStatus={shortage.shortageStatus?.toUpperCase()}
      actions={
        <Link to="/production/shortages"><Button variant="secondary" size="sm" leftIcon={ArrowLeft}>Shortages</Button></Link>
      }
    >
      <div className="space-y-6">
        {actionError && (
          <div role="alert" className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        )}
        {successMsg && (
          <div role="status" className="flex items-start gap-2 rounded-control border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: 'Required Qty', value: `${shortage.requiredQuantity} ${shortage.unitOfMeasurement}`, tone: 'text-ink-primary' },
            { label: 'Actual Available', value: shortage.availableQuantity, tone: 'text-emerald-700' },
            { label: 'Shortage Qty', value: shortage.shortageQuantity, tone: 'text-rose-700' },
            { label: 'Target Resolution', value: shortage.targetResolutionDate ? formatDate(shortage.targetResolutionDate) : '—', tone: 'text-ink-primary' },
          ].map((stat) => (
            <div key={stat.label} className="rounded-panel border border-surface-border bg-white px-4 py-3 shadow-panel">
              <p className="text-[11px] font-medium text-ink-muted">{stat.label}</p>
              <p className={`mt-1 text-lg font-semibold tabular-nums ${stat.tone}`}>{stat.value}</p>
            </div>
          ))}
        </div>

        {shortage.pipeline && (
          <Card>
            <CardHeader>
              <CardTitle>Linked Procurement Pipeline</CardTitle>
              <StatusBadge status="SCHEDULED" label="Tracking Only" />
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-start gap-2 rounded-control border border-blue-200 bg-blue-50/70 px-3 py-2 text-blue-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
                <span>{shortage.pipeline.note}</span>
              </div>
              {shortage.pipeline.purchaseOrder && (
                <p>
                  PO: <span className="font-mono font-semibold">{shortage.pipeline.purchaseOrder.poNumber}</span> ({shortage.pipeline.purchaseOrder.status})
                </p>
              )}
              {shortage.pipeline.dispatches?.length > 0 && (
                <ul className="space-y-1">
                  {shortage.pipeline.dispatches.map((d) => (
                    <li key={d.dispatchNumber} className="font-mono">
                      {d.dispatchNumber} – {d.dispatchStatus} (ETA: {formatDate(d.expectedArrivalDate)})
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

        {canManage && isActive && (
          <Card>
            <CardHeader>
              <CardTitle>Shortage Actions</CardTitle>
              <CardDescription>Assign ownership, link procurement orders, or record resolution.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select
                  label="Resolution Action"
                  value={resolutionAction}
                  onChange={(e) => setResolutionAction(e.target.value)}
                  options={RESOLUTION_ACTION_OPTIONS}
                />
                <Select
                  label="Link Purchase Order"
                  placeholder="Select PO"
                  value={linkedPoId}
                  onChange={(e) => setLinkedPoId(e.target.value)}
                  options={purchaseOrders.map((po) => ({
                    value: po.id,
                    label: `${po.poNumber} – ${po.supplierNameSnapshot} (${po.status})`,
                  }))}
                />
              </div>

              <form onSubmit={handleAssign} className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
                <Input label="Assign To (User ID)" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} />
                <Input label="Target Resolution Date" type="date" value={targetResolutionDate} onChange={(e) => setTargetResolutionDate(e.target.value)} />
                <Button type="submit" variant="secondary" loading={submitting}>Save Assignment</Button>
              </form>

              <Textarea label="Action / Resolution Remarks" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />

              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" loading={submitting} onClick={handleInitiateProcurement}>
                  Mark Procurement Initiated
                </Button>
                <Button loading={submitting} onClick={handleResolve}>
                  Resolve Shortage
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader><CardTitle>Shortage History</CardTitle></CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <p className="text-sm text-ink-muted">No history entries yet.</p>
            ) : (
              <ol className="space-y-3">
                {history.map((entry, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-xs">
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">{entry.action.replace(/_/g, ' ')}</p>
                      <p className="text-ink-muted">{entry.actorName || 'User'} ({formatRoleLabel(entry.actorRole)}) • {entry.timestamp ? new Date(entry.timestamp).toLocaleString() : '—'}</p>
                      {entry.reason && <p className="mt-0.5 text-ink-secondary">{entry.reason}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
