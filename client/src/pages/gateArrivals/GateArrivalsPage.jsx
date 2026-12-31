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
import { formatDate } from '../../utils/purchaseOrders.js';

const VERIFICATION_FILTER_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'verified', label: 'Verified' },
  { value: 'discrepancy_found', label: 'Discrepancy Found' },
  { value: 'rejected', label: 'Rejected' },
];

const ARRIVAL_STATUS_FILTER_OPTIONS = [
  { value: 'arrived', label: 'Arrived' },
  { value: 'verification_pending', label: 'Verification Pending' },
  { value: 'verification_completed', label: 'Verification Completed' },
  { value: 'sent_to_warehouse', label: 'Sent to Warehouse' },
  { value: 'rejected_at_gate', label: 'Rejected at Gate' },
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
  const [arrivalStatusFilter, setArrivalStatusFilter] = useState('');
  const [verificationFilter, setVerificationFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const [logOpen, setLogOpen] = useState(false);
  const [expectedDispatches, setExpectedDispatches] = useState([]);
  const [gateEntryNumber, setGateEntryNumber] = useState('');
  const [selectedDispatchId, setSelectedDispatchId] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [dockAssigned, setDockAssigned] = useState('');
  const [vehicleCondition, setVehicleCondition] = useState('good');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [challanNumber, setChallanNumber] = useState('');
  const [securityRemarks, setSecurityRemarks] = useState('');
  const [isPartialDelivery, setIsPartialDelivery] = useState(false);
  const [modalError, setModalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedDispatch = expectedDispatches.find((d) => d.id === selectedDispatchId) || null;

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
        arrivalStatus: arrivalStatusFilter,
        verificationStatus: verificationFilter,
        fromDate,
        toDate,
      });
      setArrivals(result.gateArrivals);
      setPagination(result.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, arrivalStatusFilter, verificationFilter, fromDate, toDate]);

  useEffect(() => {
    loadArrivals();
  }, [loadArrivals]);

  function openLogModal() {
    setModalError('');
    setGateEntryNumber('');
    setSelectedDispatchId('');
    setVehicleNumber('');
    setDriverName('');
    setDriverPhone('');
    setDockAssigned('');
    setVehicleCondition('good');
    setInvoiceNumber('');
    setChallanNumber('');
    setSecurityRemarks('');
    setIsPartialDelivery(false);
    setLogOpen(true);
    Promise.all([
      dispatchService.list({ dispatchStatus: 'in_transit', limit: 50 }),
      dispatchService.list({ dispatchStatus: 'delayed', limit: 50 }),
      dispatchService.list({ dispatchStatus: 'prepared', limit: 50 }),
      dispatchService.list({ dispatchStatus: 'arrived_at_gate', limit: 50 }),
    ])
      .then(([inTransit, delayed, prepared, arrived]) => {
        setExpectedDispatches([
          ...inTransit.dispatches,
          ...delayed.dispatches,
          ...prepared.dispatches,
          ...arrived.dispatches,
        ]);
      })
      .catch(() => setExpectedDispatches([]));
  }

  function handleSelectDispatch(id) {
    setSelectedDispatchId(id);
    const dsp = expectedDispatches.find((d) => d.id === id);
    if (dsp) {
      setVehicleNumber(dsp.vehicleNumber || '');
      setDriverName(dsp.driverName || '');
      setDriverPhone(dsp.driverPhone || '');
      setInvoiceNumber(dsp.invoiceNumber || '');
      setIsPartialDelivery(dsp.dispatchStatus === 'arrived_at_gate');
    }
  }

  async function handleLogArrival(event) {
    event.preventDefault();
    setModalError('');
    if (!gateEntryNumber.trim() || !selectedDispatchId) {
      setModalError('Gate entry number and dispatch selection are required.');
      return;
    }
    if (!vehicleNumber.trim()) {
      setModalError('Vehicle registration number is required.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await gateArrivalService.createArrival({
        gateEntryNumber: gateEntryNumber.trim().toUpperCase(),
        dispatch: selectedDispatchId,
        vehicleNumber: vehicleNumber.trim().toUpperCase(),
        driverName: driverName.trim(),
        driverPhone: driverPhone.trim(),
        dockAssigned: dockAssigned.trim(),
        vehicleCondition: vehicleCondition.trim() || 'good',
        securityRemarks: securityRemarks.trim(),
        isPartialDelivery,
        documentReferences: {
          invoiceNumber: invoiceNumber.trim(),
          challanNumber: challanNumber.trim(),
        },
      });
      setLogOpen(false);
      navigate(`/gate-arrivals/${created.id}`);
    } catch (err) {
      setModalError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  const pageCounts = {
    pending: arrivals.filter((a) => a.verificationStatus === 'pending').length,
    verified: arrivals.filter((a) => a.verificationStatus === 'verified').length,
    sent: arrivals.filter(
      (a) => a.arrivalStatus === 'sent_to_warehouse' || a.status === 'forwarded_to_warehouse'
    ).length,
    rejected: arrivals.filter(
      (a) => a.verificationStatus === 'rejected' || a.arrivalStatus === 'rejected_at_gate'
    ).length,
  };

  const hasActiveFilters = Boolean(arrivalStatusFilter || verificationFilter || fromDate || toDate);

  return (
    <PageContainer
      title="Gate Arrivals"
      description="Register incoming vehicles against supplier dispatches, verify paperwork, and forward verified loads to the warehouse."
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

      {/* Real-count Gate Arrival Dashboard Strip (current page results) */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Matching Arrivals', value: pagination.total, tone: 'text-ink-primary' },
          { label: 'Pending Check (Page)', value: pageCounts.pending, tone: 'text-amber-700' },
          { label: 'Verified (Page)', value: pageCounts.verified, tone: 'text-emerald-700' },
          { label: 'Sent to Warehouse (Page)', value: pageCounts.sent, tone: 'text-brand-700' },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-panel border border-surface-border bg-white px-4 py-3 shadow-panel"
          >
            <p className="text-[11px] font-medium text-ink-muted">{stat.label}</p>
            <p className={`mt-1 text-xl font-semibold tabular-nums ${stat.tone}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-surface-border bg-slate-50/50 px-4 py-3 sm:px-5">
          <SearchFilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search entry #, dispatch #, PO #, or vehicle..."
            hasActiveFilters={hasActiveFilters}
            onReset={() => {
              setSearchInput('');
              setSearch('');
              setArrivalStatusFilter('');
              setVerificationFilter('');
              setFromDate('');
              setToDate('');
              setPage(1);
            }}
            filters={
              <>
                <Select
                  aria-label="Filter by arrival status"
                  placeholder="All Arrival Statuses"
                  value={arrivalStatusFilter}
                  onChange={(e) => {
                    setArrivalStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  options={ARRIVAL_STATUS_FILTER_OPTIONS}
                  containerClassName="w-44"
                />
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
                <Input
                  type="date"
                  aria-label="From date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  containerClassName="w-36"
                />
                <Input
                  type="date"
                  aria-label="To date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  containerClassName="w-36"
                />
              </>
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
              title={search || hasActiveFilters ? 'No matching gate arrivals' : 'No gate arrivals logged yet'}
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
                    <TableHeaderCell>Arrival</TableHeaderCell>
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
                      <TableCell className="text-xs whitespace-nowrap">
                        {formatDate(entry.arrivalDateTime || entry.arrivalTime)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={entry.verificationStatus?.toUpperCase()} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={(entry.arrivalStatus || entry.status)?.toUpperCase()} />
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip content="View / verify arrival">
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
        size="lg"
        title="Register Vehicle Gate Arrival"
        description="Look up an expected supplier dispatch and capture actual arrival details."
        footer={
          <>
            <Button variant="secondary" onClick={() => setLogOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" form="log-arrival-form" loading={submitting}>
              Register Arrival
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              value={selectedDispatchId}
              onChange={(e) => handleSelectDispatch(e.target.value)}
              options={expectedDispatches.map((d) => ({
                value: d.id,
                label: `${d.dispatchNumber} – ${d.vehicleNumber} (${d.supplierNameSnapshot})`,
              }))}
              required
            />
          </div>

          {selectedDispatch && (
            <div className="rounded-control border border-surface-border bg-slate-50 p-3 text-xs text-ink-secondary grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div>
                <p className="text-ink-muted">PO #</p>
                <p className="font-mono font-semibold text-ink-primary">{selectedDispatch.poNumberSnapshot}</p>
              </div>
              <div>
                <p className="text-ink-muted">Supplier</p>
                <p className="font-medium text-ink-primary">{selectedDispatch.supplierNameSnapshot}</p>
              </div>
              <div>
                <p className="text-ink-muted">Expected Vehicle</p>
                <p className="font-mono text-ink-primary">{selectedDispatch.vehicleNumber}</p>
              </div>
              <div>
                <p className="text-ink-muted">Expected Packages</p>
                <p className="font-medium text-ink-primary tabular-nums">{selectedDispatch.totalPackages ?? 0}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Actual Vehicle Number"
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
              required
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <Input
              label="Invoice Ref"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
            />
            <Input
              label="Challan Ref"
              value={challanNumber}
              onChange={(e) => setChallanNumber(e.target.value)}
            />
            <Input
              label="Assigned Dock"
              placeholder="e.g. Dock 2"
              value={dockAssigned}
              onChange={(e) => setDockAssigned(e.target.value)}
            />
            <Input
              label="Vehicle Condition"
              value={vehicleCondition}
              onChange={(e) => setVehicleCondition(e.target.value)}
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-ink-secondary">
            <input
              type="checkbox"
              checked={isPartialDelivery}
              onChange={(e) => setIsPartialDelivery(e.target.checked)}
              className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            <span>Mark as partial delivery (allows multiple arrivals for the same dispatch)</span>
          </label>

          <Textarea
            label="Security Remarks"
            rows={2}
            placeholder="Seal status, entry checks, or gate observations..."
            value={securityRemarks}
            onChange={(e) => setSecurityRemarks(e.target.value)}
          />
        </form>
      </Modal>
    </PageContainer>
  );
}
