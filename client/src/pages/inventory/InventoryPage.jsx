import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Boxes, Eye, Info } from 'lucide-react';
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
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tooltip,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { inventoryService } from '../../services/inventoryService.js';
import { extractApiError } from '../../services/apiClient.js';

export function InventoryPage() {
  const [items, setItems] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [overstockOnly, setOverstockOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await inventoryService.list({
        page,
        limit: 10,
        search,
        warehouseLocation: locationFilter.trim().toUpperCase(),
        lowStockOnly: lowStockOnly ? 'true' : undefined,
        overstockOnly: overstockOnly ? 'true' : undefined,
      });
      setItems(res.inventory);
      setPagination(res.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, locationFilter, lowStockOnly, overstockOnly]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  useEffect(() => {
    inventoryService.getWarehouseSummary?.()
      ?.then((data) => setWarehouses(data || []))
      .catch(() => setWarehouses([]));
  }, []);

  async function openMaterialDetail(materialId) {
    setDetailLoading(true);
    setDetailData(null);
    try {
      const data = await inventoryService.getByMaterial(materialId);
      setDetailData(data);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setDetailLoading(false);
    }
  }

  const pageTotals = {
    total: items.reduce((s, i) => s + (i.totalQuantity || 0), 0),
    reserved: items.reduce((s, i) => s + (i.reservedQuantity || 0), 0),
    available: items.reduce((s, i) => s + (i.availableQuantity || 0), 0),
    lowStock: items.filter((i) => i.isLowStock).length,
  };

  const hasActiveFilters = Boolean(locationFilter || lowStockOnly || overstockOnly);

  return (
    <PageContainer
      title="Inventory"
      description="Live accepted and posted warehouse stock balances. Direct quantity edits are disabled; all changes flow through the immutable ledger."
    >
      <div className="mb-4 flex flex-wrap gap-2 border-b border-surface-border pb-2 text-xs font-medium">
        <Link to="/inventory" className="rounded-control bg-brand-50 px-3 py-1.5 text-brand-700">
          Stock Balances
        </Link>
        <Link to="/inventory/ledger" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Stock Ledger
        </Link>
        <Link to="/inventory/locations" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Locations
        </Link>
        <Link to="/inventory/reservations" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Reservations
        </Link>
        <Link to="/inventory/adjustments" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Adjustments
        </Link>
      </div>

      <div className="mb-4 flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p>
          Only <span className="font-semibold">accepted quantities</span> from posted Goods Receipts enter inventory. <span className="font-semibold">Available = Total − Reserved</span>. Rejected and damaged materials are strictly excluded.
        </p>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Matching Records', value: pagination.total, tone: 'text-ink-primary' },
          { label: 'Total Stock (Page)', value: pageTotals.total, tone: 'text-ink-primary' },
          { label: 'Reserved (Page)', value: pageTotals.reserved, tone: 'text-amber-700' },
          { label: 'Available (Page)', value: pageTotals.available, tone: 'text-emerald-700' },
        ].map((stat) => (
          <div key={stat.label} className="rounded-panel border border-surface-border bg-white px-4 py-3 shadow-panel">
            <p className="text-[11px] font-medium text-ink-muted">{stat.label}</p>
            <p className={`mt-1 text-xl font-semibold tabular-nums ${stat.tone}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      {warehouses.length > 0 && (
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {warehouses.map((wh) => (
            <button
              type="button"
              key={wh.warehouseLocation}
              onClick={() => {
                setLocationFilter(wh.warehouseLocation);
                setPage(1);
              }}
              className="rounded-panel border border-surface-border bg-white px-4 py-3 text-left shadow-panel hover:border-brand-300 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-ink-primary">{wh.warehouseLocation}</span>
                <span className="text-[11px] text-ink-muted">{wh.materialCount} SKU(s)</span>
              </div>
              <p className="mt-1.5 text-xs tabular-nums text-ink-secondary">
                Total: {wh.totalQuantity} • Reserved: {wh.reservedQuantity} • Avail: <span className="font-semibold text-emerald-700">{wh.availableQuantity}</span>
              </p>
              {(wh.lowStockCount > 0 || wh.overstockCount > 0) && (
                <p className="mt-1 text-[11px] text-amber-700">
                  {wh.lowStockCount > 0 ? `${wh.lowStockCount} low` : ''}
                  {wh.lowStockCount > 0 && wh.overstockCount > 0 ? ' • ' : ''}
                  {wh.overstockCount > 0 ? `${wh.overstockCount} overstock` : ''}
                </p>
              )}
            </button>
          ))}
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="border-b border-surface-border bg-slate-50/50 px-4 py-3 sm:px-5">
          <SearchFilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search material code or name..."
            hasActiveFilters={hasActiveFilters}
            onReset={() => {
              setSearchInput('');
              setSearch('');
              setLocationFilter('');
              setLowStockOnly(false);
              setOverstockOnly(false);
              setPage(1);
            }}
            filters={
              <div className="flex flex-wrap items-center gap-3">
                <Input
                  aria-label="Filter by warehouse location"
                  placeholder="Location (e.g. MAIN)"
                  value={locationFilter}
                  onChange={(e) => {
                    setLocationFilter(e.target.value.toUpperCase());
                    setPage(1);
                  }}
                  containerClassName="w-40"
                />
                <label className="flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={lowStockOnly}
                    onChange={(e) => {
                      setLowStockOnly(e.target.checked);
                      setPage(1);
                    }}
                    className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  />
                  <span>Low stock</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={overstockOnly}
                    onChange={(e) => {
                      setOverstockOnly(e.target.checked);
                      setPage(1);
                    }}
                    className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  />
                  <span>Overstock</span>
                </label>
              </div>
            }
          />
        </div>

        {loading ? (
          <div className="p-6"><LoadingState label="Loading inventory balances..." className="border-0 py-8" /></div>
        ) : error ? (
          <div className="p-6"><ErrorState title="Unable to load inventory" message={error} onRetry={loadInventory} /></div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Boxes}
              title={search || hasActiveFilters ? 'No matching stock balances' : 'No inventory posted yet'}
              description="Inventory balances appear automatically once a verified Goods Receipt with accepted quantities is posted."
              className="border-0 py-10"
            />
          </div>
        ) : (
          <>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Material</TableHeaderCell>
                    <TableHeaderCell>Location</TableHeaderCell>
                    <TableHeaderCell align="right">Total Qty</TableHeaderCell>
                    <TableHeaderCell align="right">Reserved Qty</TableHeaderCell>
                    <TableHeaderCell align="right">Available Qty</TableHeaderCell>
                    <TableHeaderCell align="right">Reorder Level</TableHeaderCell>
                    <TableHeaderCell>Health</TableHeaderCell>
                    <TableHeaderCell align="right">Details</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.id} interactive>
                      <TableCell>
                        <p className="font-mono text-xs font-semibold text-ink-primary">{item.materialCodeSnapshot}</p>
                        <p className="text-xs text-ink-muted">{item.materialNameSnapshot}</p>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{item.warehouseLocation}</TableCell>
                      <TableCell align="right" className="tabular-nums text-xs font-medium">
                        {item.totalQuantity} {item.unitOfMeasurement}
                      </TableCell>
                      <TableCell align="right" className="tabular-nums text-xs text-amber-700 font-medium">
                        {item.reservedQuantity}
                      </TableCell>
                      <TableCell align="right" className="tabular-nums font-semibold text-emerald-700">
                        {item.availableQuantity}
                      </TableCell>
                      <TableCell align="right" className="tabular-nums text-xs text-ink-muted">
                        {item.reorderLevel ?? '—'}
                      </TableCell>
                      <TableCell>
                        {item.isLowStock ? (
                          <StatusBadge status="CRITICAL" label="Low Stock" />
                        ) : item.isOverstock ? (
                          <StatusBadge status="EXCESS" label="Overstock" />
                        ) : (
                          <StatusBadge status="ACTIVE" label="Healthy" />
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip content="View material stock across locations">
                          <Button
                            variant="ghost"
                            size="iconSm"
                            aria-label={`View stock ${item.materialCodeSnapshot}`}
                            onClick={() => openMaterialDetail(item.material)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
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

      {pageTotals.lowStock > 0 && (
        <div className="mt-4 flex items-center gap-2 text-xs text-amber-800">
          <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
          <span>{pageTotals.lowStock} item(s) on this page are at or below reorder level.</span>
        </div>
      )}

      <Modal
        open={Boolean(detailData) || detailLoading}
        onClose={() => {
          setDetailData(null);
          setDetailLoading(false);
        }}
        title={detailData ? `${detailData.material.materialCode} – ${detailData.material.materialName}` : 'Loading...'}
      >
        {detailLoading ? (
          <LoadingState label="Loading material balances..." className="border-0 py-6" />
        ) : detailData && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-2 rounded-control border border-surface-border bg-slate-50 p-3 text-center">
              <div><p className="text-ink-muted">Total</p><p className="font-semibold tabular-nums">{detailData.summary.totalQuantity} {detailData.material.unitOfMeasurement}</p></div>
              <div><p className="text-ink-muted">Reserved</p><p className="font-semibold text-amber-700 tabular-nums">{detailData.summary.reservedQuantity}</p></div>
              <div><p className="text-ink-muted">Available</p><p className="font-semibold text-emerald-700 tabular-nums">{detailData.summary.availableQuantity}</p></div>
            </div>
            <div>
              <p className="mb-1.5 font-semibold text-ink-primary">Warehouse Locations</p>
              <ul className="space-y-1.5">
                {detailData.locations.map((loc) => (
                  <li key={loc.id} className="flex items-center justify-between rounded border border-surface-border px-3 py-2">
                    <span className="font-mono font-semibold">{loc.warehouseLocation}</span>
                    <span className="tabular-nums">Total: {loc.totalQuantity} • Reserved: {loc.reservedQuantity} • Avail: <span className="font-semibold text-emerald-700">{loc.availableQuantity}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>
    </PageContainer>
  );
}
