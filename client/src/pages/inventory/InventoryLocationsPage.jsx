import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeftRight, CheckCircle2, MapPin, Plus } from 'lucide-react';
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
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { inventoryService } from '../../services/inventoryService.js';
import { materialService } from '../../services/materialService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';

export function InventoryLocationsPage() {
  const { hasRole } = useAuth();
  const canManageLocations = hasRole('admin', 'warehouse_staff');
  const canTransfer = hasRole('admin', 'warehouse_staff', 'plant_manager');

  const [locations, setLocations] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [warehouse, setWarehouse] = useState('');
  const [zone, setZone] = useState('');
  const [rack, setRack] = useState('');
  const [shelf, setShelf] = useState('');
  const [bin, setBin] = useState('');
  const [description, setDescription] = useState('');
  const [maxCapacity, setMaxCapacity] = useState('');

  const [transferOpen, setTransferOpen] = useState(false);
  const [materials, setMaterials] = useState([]);
  const [trfMaterial, setTrfMaterial] = useState('');
  const [fromLocation, setFromLocation] = useState('MAIN');
  const [toLocation, setToLocation] = useState('');
  const [trfQuantity, setTrfQuantity] = useState('');
  const [trfRemarks, setTrfRemarks] = useState('');

  const [modalError, setModalError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadLocations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await inventoryService.listLocations({ page, limit: 15, search });
      setLocations(res.locations);
      setPagination(res.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    loadLocations();
  }, [loadLocations]);

  function openTransfer() {
    setModalError('');
    setTrfMaterial('');
    setFromLocation('MAIN');
    setToLocation('');
    setTrfQuantity('');
    setTrfRemarks('');
    setTransferOpen(true);
    materialService
      .list({ status: 'active', limit: 100 })
      .then((res) => setMaterials(res.materials || []))
      .catch(() => setMaterials([]));
  }

  async function handleCreateLocation(event) {
    event.preventDefault();
    setModalError('');
    if (!warehouse.trim()) {
      setModalError('Warehouse identifier is required.');
      return;
    }
    setSubmitting(true);
    try {
      await inventoryService.createLocation({
        warehouse: warehouse.trim().toUpperCase(),
        zone: zone.trim().toUpperCase() || undefined,
        rack: rack.trim().toUpperCase() || undefined,
        shelf: shelf.trim().toUpperCase() || undefined,
        bin: bin.trim().toUpperCase() || undefined,
        description: description.trim() || undefined,
        maxCapacity: maxCapacity !== '' ? Number(maxCapacity) : undefined,
      });
      setCreateOpen(false);
      setWarehouse('');
      setZone('');
      setRack('');
      setShelf('');
      setBin('');
      setDescription('');
      setMaxCapacity('');
      setSuccessMsg('Warehouse location created.');
      await loadLocations();
    } catch (err) {
      setModalError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTransfer(event) {
    event.preventDefault();
    setModalError('');
    if (!trfMaterial || !fromLocation.trim() || !toLocation.trim() || Number(trfQuantity) <= 0 || trfRemarks.trim().length < 5) {
      setModalError('Material, source/destination locations, positive quantity, and reason (min 5 chars) are required.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await inventoryService.createTransfer({
        material: trfMaterial,
        fromLocation: fromLocation.trim().toUpperCase(),
        toLocation: toLocation.trim().toUpperCase(),
        quantity: Number(trfQuantity),
        remarks: trfRemarks.trim(),
      });
      setTransferOpen(false);
      setSuccessMsg(`Transfer ${res.transferNumber} completed cleanly with paired ledger records.`);
    } catch (err) {
      setModalError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer
      title="Inventory – Locations"
      description="Manage structured Warehouse / Zone / Rack / Shelf / Bin storage locations and execute traceable location transfers."
      actions={
        <div className="flex flex-wrap gap-2">
          {canTransfer && (
            <Button variant="secondary" leftIcon={ArrowLeftRight} onClick={openTransfer}>
              Transfer Stock
            </Button>
          )}
          {canManageLocations && (
            <Button
              leftIcon={Plus}
              onClick={() => {
                setModalError('');
                setCreateOpen(true);
              }}
            >
              Add Location
            </Button>
          )}
        </div>
      }
    >
      <div className="mb-4 flex flex-wrap gap-2 border-b border-surface-border pb-2 text-xs font-medium">
        <Link to="/inventory" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Stock Balances
        </Link>
        <Link to="/inventory/ledger" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Stock Ledger
        </Link>
        <Link to="/inventory/locations" className="rounded-control bg-brand-50 px-3 py-1.5 text-brand-700">
          Locations
        </Link>
        <Link to="/inventory/reservations" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Reservations
        </Link>
        <Link to="/inventory/adjustments" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Adjustments
        </Link>
      </div>

      {successMsg && (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-control border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="border-b border-surface-border bg-slate-50/50 px-4 py-3 sm:px-5">
          <SearchFilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search location code, warehouse, or description..."
            onReset={() => {
              setSearchInput('');
              setSearch('');
              setPage(1);
            }}
          />
        </div>

        {loading ? (
          <div className="p-6"><LoadingState label="Loading warehouse locations..." className="border-0 py-8" /></div>
        ) : error ? (
          <div className="p-6"><ErrorState title="Unable to load locations" message={error} onRetry={loadLocations} /></div>
        ) : locations.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={MapPin}
              title="No storage locations configured"
              description="Add structured Warehouse / Zone / Rack / Shelf / Bin locations to organize plant inventory."
              className="border-0 py-10"
            />
          </div>
        ) : (
          <>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Location Code</TableHeaderCell>
                    <TableHeaderCell>Warehouse</TableHeaderCell>
                    <TableHeaderCell>Zone</TableHeaderCell>
                    <TableHeaderCell>Rack / Shelf / Bin</TableHeaderCell>
                    <TableHeaderCell align="right">Max Capacity</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {locations.map((loc) => (
                    <TableRow key={loc.id}>
                      <TableCell className="font-mono text-xs font-semibold">{loc.locationCode}</TableCell>
                      <TableCell className="font-mono text-xs">{loc.warehouse}</TableCell>
                      <TableCell className="font-mono text-xs">{loc.zone || '—'}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {[loc.rack, loc.shelf, loc.bin].filter(Boolean).join(' / ') || '—'}
                      </TableCell>
                      <TableCell align="right" className="tabular-nums text-xs">{loc.maxCapacity ?? '—'}</TableCell>
                      <TableCell><StatusBadge status={loc.status?.toUpperCase()} /></TableCell>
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
        title="Add Warehouse Location"
        description="Code is auto-composed from Warehouse-Zone-Rack-Shelf-Bin."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={submitting}>Cancel</Button>
            <Button type="submit" form="add-loc-form" loading={submitting}>Save Location</Button>
          </>
        }
      >
        <form id="add-loc-form" onSubmit={handleCreateLocation} className="space-y-4" noValidate>
          {modalError && (
            <div role="alert" className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{modalError}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Input label="Warehouse" placeholder="WH1" value={warehouse} onChange={(e) => setWarehouse(e.target.value.toUpperCase())} required />
            <Input label="Zone" placeholder="ZA" value={zone} onChange={(e) => setZone(e.target.value.toUpperCase())} />
            <Input label="Rack" placeholder="R1" value={rack} onChange={(e) => setRack(e.target.value.toUpperCase())} />
            <Input label="Shelf" placeholder="S2" value={shelf} onChange={(e) => setShelf(e.target.value.toUpperCase())} />
            <Input label="Bin" placeholder="B3" value={bin} onChange={(e) => setBin(e.target.value.toUpperCase())} />
            <Input label="Max Capacity" type="number" min="0" value={maxCapacity} onChange={(e) => setMaxCapacity(e.target.value)} />
          </div>
          <Textarea label="Description" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </form>
      </Modal>

      <Modal
        open={transferOpen}
        onClose={submitting ? undefined : () => setTransferOpen(false)}
        title="Transfer Stock Between Locations"
        description="Moves freely available stock atomically with paired transfer_out and transfer_in ledger entries."
        footer={
          <>
            <Button variant="secondary" onClick={() => setTransferOpen(false)} disabled={submitting}>Cancel</Button>
            <Button type="submit" form="transfer-form" loading={submitting}>Execute Transfer</Button>
          </>
        }
      >
        <form id="transfer-form" onSubmit={handleTransfer} className="space-y-4" noValidate>
          {modalError && (
            <div role="alert" className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{modalError}</span>
            </div>
          )}
          <Select
            label="Material"
            placeholder="Select material"
            value={trfMaterial}
            onChange={(e) => setTrfMaterial(e.target.value)}
            options={materials.map((m) => ({ value: m.id, label: `${m.materialCode} – ${m.materialName}` }))}
            required
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input label="From Location" value={fromLocation} onChange={(e) => setFromLocation(e.target.value.toUpperCase())} required />
            <Input label="To Location" placeholder="e.g. WH1-ZA-R1" value={toLocation} onChange={(e) => setToLocation(e.target.value.toUpperCase())} required />
            <Input label="Quantity" type="number" min="0.0001" step="any" value={trfQuantity} onChange={(e) => setTrfQuantity(e.target.value)} required />
          </div>
          <Textarea label="Transfer Reason" rows={2} placeholder="Bin consolidation, production line staging..." value={trfRemarks} onChange={(e) => setTrfRemarks(e.target.value)} required />
        </form>
      </Modal>
    </PageContainer>
  );
}
