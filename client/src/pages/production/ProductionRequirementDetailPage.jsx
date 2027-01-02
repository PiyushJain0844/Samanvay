import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Clock, Send } from 'lucide-react';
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
import { productionService } from '../../services/productionService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatDate } from '../../utils/purchaseOrders.js';
import { formatRoleLabel } from '../../utils/roles.js';
import { WorkflowStepper } from '../../components/workflow/WorkflowStepper.jsx';

export function ProductionRequirementDetailPage() {
  const { id } = useParams();
  const { hasRole } = useAuth();
  const canSubmit = hasRole('admin', 'production_manager');
  const canApprove = hasRole('admin', 'plant_manager');

  const [requirement, setRequirement] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [confirmMode, setConfirmMode] = useState(''); // 'submit' | 'approve'
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [req, hist] = await Promise.all([
        productionService.getById(id),
        productionService.getHistory(id),
      ]);
      setRequirement(req);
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

  async function handleConfirm() {
    setSubmitting(true);
    setActionError('');
    setSuccessMsg('');
    try {
      if (confirmMode === 'submit') {
        await productionService.submit(id);
        setSuccessMsg('Production requirement submitted for approval.');
      } else if (confirmMode === 'approve') {
        await productionService.approve(id);
        setSuccessMsg('Production requirement approved for readiness evaluation.');
      }
      setConfirmMode('');
      await loadData();
    } catch (err) {
      setActionError(extractApiError(err).message);
      setConfirmMode('');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <LoadingState label="Loading production requirement..." />;

  if (error || !requirement) {
    return (
      <div className="space-y-4">
        <Link to="/production"><Button variant="secondary" size="sm" leftIcon={ArrowLeft}>Requirements</Button></Link>
        <ErrorState title="Unable to load requirement" message={error || 'Not found.'} onRetry={loadData} />
      </div>
    );
  }

  const status = requirement.status;
  const isApprovedOrLater = [
    'approved',
    'material_pending',
    'ready_for_production',
    'in_progress',
    'completed',
  ].includes(status);

  return (
    <PageContainer
      title={`Requirement ${requirement.requirementNumber}`}
      description={`${requirement.productName} • Order: ${requirement.productionOrderNumber}`}
      badgeStatus={requirement.status?.toUpperCase()}
      actions={
        <>
          <Link to="/production"><Button variant="secondary" size="sm" leftIcon={ArrowLeft}>Requirements</Button></Link>
          <Link to="/production/readiness"><Button variant="secondary" size="sm">Readiness</Button></Link>
          <Link to="/production/shortages"><Button variant="secondary" size="sm">Shortages</Button></Link>
          <Link to="/inventory/reservations"><Button variant="secondary" size="sm">Reservations</Button></Link>
          {canSubmit && requirement.status === 'draft' && (
            <Button size="sm" leftIcon={Send} onClick={() => setConfirmMode('submit')}>
              Submit for Approval
            </Button>
          )}
          {canApprove && requirement.status === 'submitted' && (
            <Button size="sm" leftIcon={CheckCircle2} onClick={() => setConfirmMode('approve')}>
              Approve Requirement
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        <WorkflowStepper
          className="lg:grid-cols-4"
          steps={[
            {
              key: 'draft',
              label: 'Requirement Draft',
              state: status === 'draft' ? 'active' : 'completed',
            },
            {
              key: 'approved',
              label: 'Approved',
              state:
                status === 'draft'
                  ? 'upcoming'
                  : status === 'submitted'
                    ? 'active'
                    : status === 'cancelled'
                      ? 'rejected'
                      : 'completed',
            },
            {
              key: 'readiness',
              label: 'Readiness & Stock',
              state:
                status === 'ready_for_production' || status === 'completed'
                  ? 'completed'
                  : isApprovedOrLater
                    ? 'active'
                    : 'upcoming',
              to: '/production/readiness',
            },
            {
              key: 'shortages',
              label: status === 'material_pending' ? 'Material Shortage' : 'Ready / Allocated',
              state:
                status === 'material_pending'
                  ? 'rejected'
                  : status === 'ready_for_production' || status === 'completed'
                    ? 'completed'
                    : 'upcoming',
              to: status === 'material_pending' ? '/production/shortages' : '/inventory/reservations',
            },
          ]}
        />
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

        <Card>
          <CardHeader>
            <CardTitle>Production Summary</CardTitle>
            <StatusBadge status={requirement.priority?.toUpperCase()} />
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><dt className="text-xs text-ink-muted">Product</dt><dd className="font-medium">{requirement.productName}</dd></div>
              <div><dt className="text-xs text-ink-muted">Production Line</dt><dd className="font-medium">{requirement.productionLine || '—'}</dd></div>
              <div><dt className="text-xs text-ink-muted">Planned Qty</dt><dd className="font-semibold tabular-nums">{requirement.plannedProductionQuantity}</dd></div>
              <div><dt className="text-xs text-ink-muted">Schedule</dt><dd className="text-xs">{formatDate(requirement.plannedStartDate)} → {formatDate(requirement.plannedEndDate)}</dd></div>
            </dl>
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader><CardTitle>Required Materials</CardTitle></CardHeader>
          <TableContainer className="border-0 rounded-none shadow-none">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Material</TableHeaderCell>
                  <TableHeaderCell align="right">Required Qty</TableHeaderCell>
                  <TableHeaderCell align="right">Reserved</TableHeaderCell>
                  <TableHeaderCell align="right">Consumed</TableHeaderCell>
                  <TableHeaderCell align="right">Shortage</TableHeaderCell>
                  <TableHeaderCell>Remarks</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(requirement.materialRequirements || []).map((item) => (
                  <TableRow key={item.material}>
                    <TableCell>
                      <p className="font-mono text-xs font-semibold">{item.materialCodeSnapshot}</p>
                      <p className="text-xs text-ink-muted">{item.materialNameSnapshot}</p>
                    </TableCell>
                    <TableCell align="right" className="tabular-nums font-semibold text-xs">{item.requiredQuantity} {item.unitOfMeasurement}</TableCell>
                    <TableCell align="right" className="tabular-nums text-xs text-brand-700">{item.reservedQuantity}</TableCell>
                    <TableCell align="right" className="tabular-nums text-xs text-emerald-700">{item.consumedQuantity}</TableCell>
                    <TableCell align="right" className="tabular-nums text-xs text-rose-700">{item.shortageQuantity}</TableCell>
                    <TableCell className="text-xs text-ink-muted">{item.remarks || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>History</CardTitle>
            <CardDescription>Immutable audit log of creation, edits, submission, and approval.</CardDescription>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <p className="text-sm text-ink-muted">No history events yet.</p>
            ) : (
              <ol className="space-y-4">
                {history.map((entry, idx) => (
                  <li key={idx} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-surface-border bg-slate-50 text-ink-muted">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold">{entry.action.replace(/_/g, ' ')}</span>
                        {entry.previousStatus && (
                          <>
                            <StatusBadge status={entry.previousStatus.toUpperCase()} />
                            <ArrowRight className="h-3 w-3 text-ink-subtle" aria-hidden="true" />
                          </>
                        )}
                        <StatusBadge status={entry.newStatus?.toUpperCase()} />
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        By {entry.actorName || 'User'} ({formatRoleLabel(entry.actorRole)}) • {entry.timestamp ? new Date(entry.timestamp).toLocaleString() : '—'}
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
        open={Boolean(confirmMode)}
        onClose={() => setConfirmMode('')}
        onConfirm={handleConfirm}
        loading={submitting}
        title={confirmMode === 'submit' ? 'Submit Requirement?' : 'Approve Requirement?'}
        message={
          confirmMode === 'submit'
            ? `Submit ${requirement.requirementNumber} for plant manager approval?`
            : `Approve ${requirement.requirementNumber} for production readiness evaluation? Materials will be locked.`
        }
        confirmLabel={confirmMode === 'submit' ? 'Submit for Approval' : 'Approve Requirement'}
      />
    </PageContainer>
  );
}
