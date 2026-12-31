import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, Info, Plus, ShieldCheck } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  Pagination,
  SearchFilterBar,
  Select,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
  Tooltip,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { gateArrivalService } from '../../services/gateArrivalService.js';
import { dispatchService } from '../../services/dispatchService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';

const VERIFICATION_FILTER_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'verified', label: 'Verified' },
  { value: 'discrepancy_found', label: 'Discrepancy Found' },
  { value: 'rejected', label: 'Rejected' },
];

export function GateArrivalsPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole('admin', 'gate_staff');
  const navigate = useNavigate();

  const [arrivals, setArrivals] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [verificationFilter, setVerificationFilter] = useState('');
  const [page, setPage] = useState(1);

  const [logOpen, setLogOpen] = useState(false);
  const [expectedDispatches, setExpectedDispatches] = useState([]);
  const [gateEntryNumber, setGateEntryNumber] = useState('');
  const [selectedDispatch, setSelectedDispatch] = useState('');
  const [dockAssigned, setDockAssigned] = useState('');
  const [remarks, setRemarks] = useState('');
  const [modalError, setModalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadArrivals = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await gateArrivalService.list({
        page,
        limit: 10,
        search,
        verificationStatus: verificationFilter,
      });
      setArrivals(result.gateArrivals);
      setPagination(result.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, verificationFilter]);

  useEffect(() => {
    loadArrivals();
  }, [loadArrivals]);

  function openLogModal() {
    setModalError('');
    setGateEntryNumber('');
    setSelectedDispatch('');
    setDockAssigned('');
    setRemarks('');
    setLogOpen(true);
    Promise.all([
      dispatchService.list({ dispatchStatus: 'in_transit', limit: 50 }),
      dispatchService.list({ dispatchStatus: 'prepared', limit: 50 }),
      dispatchService.list({ dispatchStatus: 'delayed', limit: 50 }),
    ])
      .then(([inTransit, prepared, delayed]) => {
        setExpectedDispatches([
          ...inTransit.dispatches,
          ...delayed.dispatches,
          ...prepared.dispatches,
        ]);
      })
      .catch(() => setExpectedDispatches([]));
  }

  async function handleLogArrival(event) {
    event.preventDefault();
    setModalError('');
    if (!gateEntryNumber.trim() || !selectedDispatch) {
      setModalError('Gate entry number and dispatch selection are required.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await gateArrivalService.createArrival({
        gateEntryNumber: gateEntryNumber.trim().toUpperCase(),
        dispatch: selectedDispatch,
        dockAssigned: dockAssigned.trim(),
        remarks: remarks.trim(),
      });
      setLogOpen(false);
      navigate(`/gate-arrivals/${created.id}`);
    } catch (err) {
      setModalError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer
      title="Gate Arrivals"
      description="Log arriving vehicles, verify documents and physical condition, and forward verified loads to the warehouse."
      actions={
        canManage && (
          <Button leftIcon={Plus} onClick={openLogModal}>
            Log Gate Arrival
          </Button>
        )
      }
    >
      <div className="mb-4 flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p>
          Gate arrival and verification <span className="font-semibold">do not mean material acceptance</span> and never increase available inventory.
        </p>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-surface-border bg-slate-50/50 px-4 py-3 sm:px-5">
          <SearchFilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search entry #, dispatch #, PO #, or vehicle..."
            hasActiveFilters={Boolean(verificationFilter)}
            onReset={() => {
              setSearchInput('');
              setSearch('');
              setVerificationFilter('');
              setPage(1);
            }}
            filters={
              <Select
                aria-label="Filter by verification status"
                placeholder="All Verifications"
                value={verificationFilter}
                onChange={(e) => {
                  setVerificationFilter(e.target.value);
                  setPage(1);
                }}
                options={VERIFICATION_FILTER_OPTIONS}
                containerClassName="w-44"
              />
            }
          />
        </div>

        {loading ? (
          <div className="p-6">
            <LoadingState label="Loading gate arrivals..." className="border-0 py-8" />
          </div>
        ) : error ? (
          <div className="p-6">
            <ErrorState title="Unable to load gate arrivals" message={error} onRetry={loadArrivals} />
          </div>
        ) : arrivals.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ShieldCheck}
              title="No gate arrivals logged yet"
              description="Log an arriving vehicle against an expected dispatch to start gate verification."
              className="border-0 py-10"
            />
          </div>
        ) : (
          <>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Gate Entry #</TableHeaderCell>
                    <TableHeaderCell>Vehicle</TableHeaderCell>
                    <TableHeaderCell>Dispatch / PO</TableHeaderCell>
                    <TableHeaderCell>Supplier</TableHeaderCell>
                    <TableHeaderCell>Verification</TableHeaderCell>
                    <TableHeaderCell>Gate Status</TableHeaderCell>
                    <TableHeaderCell align="right">Action</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {arrivals.map((entry) => (
                    <TableRow key={entry.id} interactive>
                      <TableCell className="font-mono text-xs font-semibold text-ink-primary whitespace-nowrap">
                        <Link
                          to={`/gate-arrivals/${entry.id}`}
                          className="hover:text-brand-600 hover:underline"
                        >
                          {entry.gateEntryNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="font-mono text-xs whitespace-nowrap">
                        {entry.vehicleNumber}
                      </TableCell>
                      <TableCell className="font-mono text-xs whitespace-nowrap">
                        <p>{entry.dispatchNumberSnapshot || '—'}</p>
                        <p className="text-ink-muted">{entry.poNumberSnapshot}</p>
                      </TableCell>
                      <TableCell>{entry.supplierNameSnapshot}</TableCell>
                      <TableCell>
                        <StatusBadge status={entry.verificationStatus?.toUpperCase()} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={entry.status?.toUpperCase()} />
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip content="Verify / inspect arrival">
                          <Link to={`/gate-arrivals/${entry.id}`}>
                            <Button
                              variant="ghost"
                              size="iconSm"
                              aria-label={`Inspect ${entry.gateEntryNumber}`}
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          </Link>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.total}
              pageSize={pagination.limit}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>

      <Modal
        open={logOpen}
        onClose={submitting ? undefined : () => setLogOpen(false)}
        title="Log Vehicle Gate Arrival"
        description="Link the incoming vehicle to its expected supplier dispatch record."
        footer={
          <>
            <Button variant="secondary" onClick={() => setLogOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" form="log-arrival-form" loading={submitting}>
              Log Arrival
            </Button>
          </>
        }
      >
        <form id="log-arrival-form" onSubmit={handleLogArrival} className="space-y-4" noValidate>
          {modalError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{modalError}</span>
            </div>
          )}
          <Input
            label="Gate Entry Number"
            placeholder="e.g. GE-2026-0001"
            value={gateEntryNumber}
            onChange={(e) => setGateEntryNumber(e.target.value.toUpperCase())}
            required
          />
          <Select
            label="Supplier Dispatch"
            placeholder="Select expected dispatch"
            value={selectedDispatch}
            onChange={(e) => setSelectedDispatch(e.target.value)}
            options={expectedDispatches.map((d) => ({
              value: d.id,
              label: `${d.dispatchNumber} – ${d.vehicleNumber} (${d.supplierNameSnapshot})`,
            }))}
            required
          />
          <Input
            label="Assigned Dock (Optional)"
            placeholder="e.g. Dock 2"
            value={dockAssigned}
            onChange={(e) => setDockAssigned(e.target.value)}
          />
          <Textarea
            label="Arrival Remarks"
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
          />
        </form>
      </Modal>
    </PageContainer>
  );
}
