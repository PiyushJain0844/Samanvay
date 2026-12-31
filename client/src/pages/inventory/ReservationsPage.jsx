import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, BookmarkCheck, Clock, Eye, Info, Plus } from 'lucide-react';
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
import { inventoryService } from '../../services/inventoryService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatRoleLabel } from '../../utils/roles.js';

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'reserved', label: 'Reserved' },
  { value: 'partially_consumed', label: 'Partially Consumed' },
  { value: 'fully_consumed', label: 'Fully Consumed' },
  { value: 'partially_released', label: 'Partially Released' },
  { value: 'released', label: 'Released' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function ReservationsPage() {
  const { hasRole } = useAuth();
  const canReserve = hasRole('admin', 'production_manager');
  const canAct = hasRole('admin', 'production_manager', 'warehouse_staff');

  const [reservations, setReservations] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [balances, setBalances] = useState([]);
  const [reservationNumber, setReservationNumber] = useState('');
  const [selectedBalanceId, setSelectedBalanceId] = useState('');
  const [productionRequirement, setProductionRequirement] = useState('');
  const [requirementNumberSnapshot, setRequirementNumberSnapshot] = useState('');
  const [reservedQuantity, setReservedQuantity] = useState('');
  const [remarks, setRemarks] = useState('');

  const [detailItem, setDetailItem] = useState(null);
  const [history, setHistory] = useState([]);
  const [actionMode, setActionMode] = useState(''); // 'release' | 'consume'
  const [actionQty, setActionQty] = useState('');
  const [actionRemarks, setActionRemarks] = useState('');

  const [modalError, setModalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedBalance = balances.find((b) => b.id === selectedBalanceId) || null;

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadReservations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await inventoryService.listReservations({
        page,
        limit: 10,
        search,
        reservationStatus: statusFilter,
      });
      setReservations(res.reservations);
      setPagination(res.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    loadReservations();
  }, [loadReservations]);

  function openCreateModal() {
    setModalError('');
    setReservationNumber('');
    setSelectedBalanceId('');
    setProductionRequirement('');
    setRequirementNumberSnapshot('');
    setReservedQuantity('');
    setRemarks('');
    setCreateOpen(true);
    inventoryService
      .list({ limit: 50 })
      .then((res) => setBalances(res.inventory || []))
      .catch(() => setBalances([]));
  }

  async function openDetail(item) {
    setDetailItem(item);
    setHistory([]);
    setActionMode('');
    setActionQty('');
    setActionRemarks('');
    setModalError('');
    try {
      const hist = await inventoryService.getReservationHistory(item.id);
      setHistory(hist.history || []);
    } catch {
      setHistory([]);
    }
  }

  async function handleCreate(event) {
    event.preventDefault();
    setModalError('');
    if (!reservationNumber.trim() || !selectedBalance || !productionRequirement.trim() || Number(reservedQuantity) <= 0) {
      setModalError('Reservation number, material balance, production requirement ID, and positive quantity are required.');
      return;
    }
    setSubmitting(true);
    try {
      await inventoryService.createReservation({
        reservationNumber: reservationNumber.trim().toUpperCase(),
        material: selectedBalance.material,
        warehouseLocation: selectedBalance.warehouseLocation,
        productionRequirement: productionRequirement.trim(),
        requirementNumberSnapshot: requirementNumberSnapshot.trim().toUpperCase() || undefined,
        reservedQuantity: Number(reservedQuantity),
        remarks: remarks.trim(),
      });
      setCreateOpen(false);
      await loadReservations();
    } catch (err) {
      setModalError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAction(event) {
    event.preventDefault();
    if (!detailItem || !actionMode) return;
    setModalError('');
    if (Number(actionQty) <= 0) {
      setModalError('Quantity must be greater than zero.');
      return;
    }
    setSubmitting(true);
    try {
      const res =
        actionMode === 'release'
          ? await inventoryService.releaseReservation(detailItem.id, {
              quantity: Number(actionQty),
              remarks: actionRemarks.trim(),
            })
          : await inventoryService.consumeReservation(detailItem.id, {
              quantity: Number(actionQty),
              remarks: actionRemarks.trim(),
            });
      setDetailItem(res.reservation);
      setActionMode('');
      setActionQty('');
      setActionRemarks('');
      const hist = await inventoryService.getReservationHistory(detailItem.id);
      setHistory(hist.history || []);
      await loadReservations();
    } catch (err) {
      setModalError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  const pageStats = {
    activeReserved: reservations.reduce((s, r) => s + (r.remainingQuantity || 0), 0),
    consumed: reservations.reduce((s, r) => s + (r.consumedQuantity || 0), 0),
    released: reservations.reduce((s, r) => s + (r.releasedQuantity || 0), 0),
  };

  return (
    <PageContainer
      title="Inventory – Reservations"
      description="Allocate freely available stock to production requirements without reducing physical stock until actual consumption."
      actions={
        canReserve && (
          <Button leftIcon={Plus} onClick={openCreateModal}>
            New Reservation
          </Button>
        )
      }
    >
      <div className="mb-4 flex flex-wrap gap-2 border-b border-surface-border pb-2 text-xs font-medium">
        <Link to="/inventory" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Stock Balances
        </Link>
        <Link to="/inventory/ledger" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Stock Ledger
        </Link>
        <Link to="/inventory/locations" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Locations
        </Link>
        <Link to="/inventory/reservations" className="rounded-control bg-brand-50 px-3 py-1.5 text-brand-700">
          Reservations
        </Link>
        <Link to="/inventory/adjustments" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Adjustments
        </Link>
      </div>

      <div className="mb-4 flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p>
          Reserving stock moves quantity from <span className="font-semibold">Available</span> to <span className="font-semibold">Reserved</span> without reducing <span className="font-semibold">Total</span> physical stock. Only consumption decreases physical inventory.
        </p>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Matching Reservations', value: pagination.total, tone: 'text-ink-primary' },
          { label: 'Active Reserved (Page)', value: pageStats.activeReserved, tone: 'text-brand-700' },
          { label: 'Consumed (Page)', value: pageStats.consumed, tone: 'text-emerald-700' },
          { label: 'Released (Page)', value: pageStats.released, tone: 'text-amber-700' },
        ].map((stat) => (
          <div key={stat.label} className="rounded-panel border border-surface-border bg-white px-4 py-3 shadow-panel">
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
            searchPlaceholder="Search reservation #, material, or requirement #..."
            hasActiveFilters={Boolean(statusFilter)}
            onReset={() => {
              setSearchInput('');
              setSearch('');
              setStatusFilter('');
              setPage(1);
            }}
            filters={
              <Select
                aria-label="Filter by reservation status"
                placeholder="All Statuses"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                options={STATUS_OPTIONS}
                containerClassName="w-48"
              />
            }
          />
        </div>

        {loading ? (
          <div className="p-6"><LoadingState label="Loading reservations..." className="border-0 py-8" /></div>
        ) : error ? (
          <div className="p-6"><ErrorState title="Unable to load reservations" message={error} onRetry={loadReservations} /></div>
        ) : reservations.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={BookmarkCheck}
              title="No stock reservations yet"
              description="Reserve freely available material stock against production requirements."
              className="border-0 py-10"
            />
          </div>
        ) : (
          <>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Reservation #</TableHeaderCell>
                    <TableHeaderCell>Material</TableHeaderCell>
                    <TableHeaderCell>Location</TableHeaderCell>
                    <TableHeaderCell align="right">Reserved</TableHeaderCell>
                    <TableHeaderCell align="right">Consumed</TableHeaderCell>
                    <TableHeaderCell align="right">Released</TableHeaderCell>
                    <TableHeaderCell align="right">Remaining</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell align="right">Action</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {reservations.map((r) => (
                    <TableRow key={r.id} interactive>
                      <TableCell className="font-mono text-xs font-semibold">{r.reservationNumber}</TableCell>
                      <TableCell>
                        <p className="font-mono text-xs font-semibold">{r.materialCodeSnapshot}</p>
                        <p className="text-xs text-ink-muted">{r.materialNameSnapshot}</p>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{r.warehouseLocation}</TableCell>
                      <TableCell align="right" className="tabular-nums text-xs">{r.reservedQuantity} {r.unitOfMeasurement}</TableCell>
                      <TableCell align="right" className="tabular-nums text-xs text-emerald-700">{r.consumedQuantity}</TableCell>
                      <TableCell align="right" className="tabular-nums text-xs text-amber-700">{r.releasedQuantity}</TableCell>
                      <TableCell align="right" className="tabular-nums text-xs font-semibold text-brand-700">{r.remainingQuantity}</TableCell>
                      <TableCell><StatusBadge status={r.reservationStatus?.toUpperCase()} /></TableCell>
                      <TableCell align="right">
                        <Tooltip content="View / release / consume">
                          <Button variant="ghost" size="iconSm" aria-label={`View reservation ${r.reservationNumber}`} onClick={() => openDetail(r)}>
                            <Eye className="h-4 w-4" />
                          </Button>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <Pagination page={pagination.page} totalPages={pagination.totalPages} totalItems={pagination.total} pageSize={pagination.limit} onPageChange={setPage} />
          </>
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={submitting ? undefined : () => setCreateOpen(false)}
        title="Create Stock Reservation"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={submitting}>Cancel</Button>
            <Button type="submit" form="res-form" loading={submitting}>Reserve Stock</Button>
          </>
        }
      >
        <form id="res-form" onSubmit={handleCreate} className="space-y-4" noValidate>
          {modalError && (
            <div role="alert" className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{modalError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Reservation Number" placeholder="e.g. RES-2026-0001" value={reservationNumber} onChange={(e) => setReservationNumber(e.target.value.toUpperCase())} required />
            <Select
              label="Material & Available Balance"
              placeholder="Select stock balance"
              value={selectedBalanceId}
              onChange={(e) => setSelectedBalanceId(e.target.value)}
              options={balances.map((b) => ({
                value: b.id,
                label: `${b.materialCodeSnapshot} @ ${b.warehouseLocation} (Avail: ${b.availableQuantity} ${b.unitOfMeasurement})`,
              }))}
              required
            />
          </div>
          {selectedBalance && (
            <p className="rounded-control border border-surface-border bg-slate-50 px-3 py-2 text-xs text-ink-secondary">
              Total: {selectedBalance.totalQuantity} • Reserved: {selectedBalance.reservedQuantity} • Freely Available: <span className="font-semibold text-emerald-700">{selectedBalance.availableQuantity} {selectedBalance.unitOfMeasurement}</span>
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input label="Production Requirement ID" placeholder="24-char ObjectId" value={productionRequirement} onChange={(e) => setProductionRequirement(e.target.value)} required />
            <Input label="Requirement # (optional)" placeholder="e.g. PR-2026-001" value={requirementNumberSnapshot} onChange={(e) => setRequirementNumberSnapshot(e.target.value.toUpperCase())} />
            <Input label="Reserve Quantity" type="number" min="0.0001" step="any" value={reservedQuantity} onChange={(e) => setReservedQuantity(e.target.value)} required />
          </div>
          <Textarea label="Remarks" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </form>
      </Modal>

      <Modal open={Boolean(detailItem)} onClose={() => setDetailItem(null)} title={detailItem ? `Reservation ${detailItem.reservationNumber}` : ''}>
        {detailItem && (
          <div className="space-y-4 text-xs">
            {modalError && (
              <div role="alert" className="rounded-control border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{modalError}</div>
            )}
            <div className="grid grid-cols-4 gap-2 rounded-control border border-surface-border bg-slate-50 p-3 text-center">
              <div><p className="text-ink-muted">Reserved</p><p className="font-semibold tabular-nums">{detailItem.reservedQuantity}</p></div>
              <div><p className="text-ink-muted">Consumed</p><p className="font-semibold text-emerald-700 tabular-nums">{detailItem.consumedQuantity}</p></div>
              <div><p className="text-ink-muted">Released</p><p className="font-semibold text-amber-700 tabular-nums">{detailItem.releasedQuantity}</p></div>
              <div><p className="text-ink-muted">Remaining</p><p className="font-semibold text-brand-700 tabular-nums">{detailItem.remainingQuantity}</p></div>
            </div>

            {canAct && detailItem.remainingQuantity > 0 && !actionMode && (
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => { setActionMode('release'); setActionQty(String(detailItem.remainingQuantity)); }}>
                  Release Stock
                </Button>
                <Button size="sm" onClick={() => { setActionMode('consume'); setActionQty(String(detailItem.remainingQuantity)); }}>
                  Consume Stock
                </Button>
              </div>
            )}

            {actionMode && (
              <form onSubmit={handleAction} className="space-y-3 rounded-control border border-surface-border p-3">
                <p className="font-semibold capitalize text-ink-primary">{actionMode} reserved stock</p>
                <Input label="Quantity" type="number" min="0.0001" max={detailItem.remainingQuantity} step="any" value={actionQty} onChange={(e) => setActionQty(e.target.value)} required />
                <Textarea label="Remarks" rows={2} value={actionRemarks} onChange={(e) => setActionRemarks(e.target.value)} />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setActionMode('')}>Cancel</Button>
                  <Button size="sm" type="submit" loading={submitting}>Confirm {actionMode === 'release' ? 'Release' : 'Consumption'}</Button>
                </div>
              </form>
            )}

            <div className="border-t border-surface-border pt-3">
              <p className="mb-2 font-semibold text-ink-primary">Reservation History</p>
              {history.length === 0 ? (
                <p className="text-ink-muted">No history entries yet.</p>
              ) : (
                <ol className="space-y-2">
                  {history.map((h, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                      <div>
                        <p className="font-medium text-ink-primary">{h.action.replace(/_/g, ' ')} ({h.quantity})</p>
                        <p className="text-ink-muted">{h.actorName} ({formatRoleLabel(h.actorRole)}) • {h.timestamp ? new Date(h.timestamp).toLocaleString() : '—'}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        )}
      </Modal>
    </PageContainer>
  );
}
