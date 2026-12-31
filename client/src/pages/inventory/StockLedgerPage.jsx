import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { History, Info } from 'lucide-react';
import {
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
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
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { inventoryService } from '../../services/inventoryService.js';
import { extractApiError } from '../../services/apiClient.js';

const TYPE_OPTIONS = [
  { value: 'goods_receipt_in', label: 'Goods Receipt In' },
  { value: 'reservation', label: 'Reservation' },
  { value: 'reservation_release', label: 'Reservation Release' },
  { value: 'consumption', label: 'Consumption' },
  { value: 'adjustment_in', label: 'Adjustment In' },
  { value: 'adjustment_out', label: 'Adjustment Out' },
  { value: 'transfer_in', label: 'Transfer In' },
  { value: 'transfer_out', label: 'Transfer Out' },
];

export function StockLedgerPage() {
  const [transactions, setTransactions] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await inventoryService.listTransactions({
        page,
        limit: 15,
        search,
        transactionType: typeFilter,
        warehouseLocation: locationFilter.trim().toUpperCase(),
        fromDate,
        toDate,
      });
      setTransactions(res.transactions);
      setPagination(res.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, typeFilter, locationFilter, fromDate, toDate]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const hasActiveFilters = Boolean(typeFilter || locationFilter || fromDate || toDate);

  return (
    <PageContainer
      title="Inventory – Stock Ledger"
      description="Append-only immutable audit trail of every stock increase, decrease, reservation, release, and adjustment."
    >
      <div className="mb-4 flex flex-wrap gap-2 border-b border-surface-border pb-2 text-xs font-medium">
        <Link to="/inventory" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Stock Balances
        </Link>
        <Link to="/inventory/ledger" className="rounded-control bg-brand-50 px-3 py-1.5 text-brand-700">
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
        <p>Historical stock transactions are <span className="font-semibold">strictly immutable</span> and cannot be edited or deleted.</p>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-surface-border bg-slate-50/50 px-4 py-3 sm:px-5">
          <SearchFilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search txn #, material, or reference #..."
            hasActiveFilters={hasActiveFilters}
            onReset={() => {
              setSearchInput('');
              setSearch('');
              setTypeFilter('');
              setLocationFilter('');
              setFromDate('');
              setToDate('');
              setPage(1);
            }}
            filters={
              <>
                <Select
                  aria-label="Filter by transaction type"
                  placeholder="All Types"
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  options={TYPE_OPTIONS}
                  containerClassName="w-44"
                />
                <Input
                  aria-label="Filter by location"
                  placeholder="Location"
                  value={locationFilter}
                  onChange={(e) => {
                    setLocationFilter(e.target.value.toUpperCase());
                    setPage(1);
                  }}
                  containerClassName="w-32"
                />
                <Input type="date" aria-label="From date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); setPage(1); }} containerClassName="w-36" />
                <Input type="date" aria-label="To date" value={toDate} onChange={(e) => { setToDate(e.target.value); setPage(1); }} containerClassName="w-36" />
              </>
            }
          />
        </div>

        {loading ? (
          <div className="p-6"><LoadingState label="Loading stock ledger..." className="border-0 py-8" /></div>
        ) : error ? (
          <div className="p-6"><ErrorState title="Unable to load stock ledger" message={error} onRetry={loadLedger} /></div>
        ) : transactions.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={History}
              title="No stock transactions recorded"
              description="Transactions are recorded automatically whenever accepted GRN stock is posted or an authorized adjustment runs."
              className="border-0 py-10"
            />
          </div>
        ) : (
          <>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Transaction #</TableHeaderCell>
                    <TableHeaderCell>Material</TableHeaderCell>
                    <TableHeaderCell>Type</TableHeaderCell>
                    <TableHeaderCell>Location</TableHeaderCell>
                    <TableHeaderCell align="right">Qty</TableHeaderCell>
                    <TableHeaderCell align="right">Prev → New Total</TableHeaderCell>
                    <TableHeaderCell>Reference</TableHeaderCell>
                    <TableHeaderCell>Date</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {transactions.map((txn) => (
                    <TableRow key={txn.id}>
                      <TableCell className="font-mono text-xs font-semibold whitespace-nowrap">{txn.transactionNumber}</TableCell>
                      <TableCell className="text-xs">
                        <p className="font-mono font-semibold">{txn.materialCodeSnapshot}</p>
                        <p className="text-ink-muted">{txn.materialNameSnapshot}</p>
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          variant={txn.transactionType.endsWith('_in') ? 'success' : txn.transactionType.endsWith('_out') || txn.transactionType === 'consumption' ? 'danger' : 'warning'}
                          label={txn.transactionType.replace(/_/g, ' ')}
                        />
                      </TableCell>
                      <TableCell className="font-mono text-xs">{txn.warehouseLocation}</TableCell>
                      <TableCell align="right" className="tabular-nums font-semibold text-xs">
                        {txn.quantity} {txn.unitOfMeasurement}
                      </TableCell>
                      <TableCell align="right" className="tabular-nums text-xs text-ink-secondary">
                        {txn.previousQuantity} → <span className="font-semibold text-ink-primary">{txn.newQuantity}</span>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-ink-muted whitespace-nowrap">
                        {txn.referenceNumber || txn.referenceType.replace(/_/g, ' ')}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {txn.transactionDate ? new Date(txn.transactionDate).toLocaleString() : '—'}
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
    </PageContainer>
  );
}
