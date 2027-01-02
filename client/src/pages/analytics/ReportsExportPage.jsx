import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Download, FileSpreadsheet, FileText } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Pagination,
  SearchFilterBar,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { reportService } from '../../services/reportService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';

const REPORT_CATEGORIES = [
  { value: 'suppliers', label: 'Suppliers', roles: ['admin', 'purchase_manager', 'plant_manager'] },
  { value: 'materials', label: 'Materials', roles: ['admin', 'purchase_manager', 'gate_staff', 'warehouse_staff', 'production_manager', 'plant_manager'] },
  { value: 'purchase-orders', label: 'Purchase Orders', roles: ['admin', 'purchase_manager', 'plant_manager'] },
  { value: 'dispatches', label: 'Supplier Dispatches', roles: ['admin', 'purchase_manager', 'plant_manager'] },
  { value: 'gate-arrivals', label: 'Gate Arrivals', roles: ['admin', 'gate_staff', 'warehouse_staff', 'plant_manager'] },
  { value: 'goods-receipts', label: 'Goods Receipts', roles: ['admin', 'purchase_manager', 'warehouse_staff', 'production_manager', 'plant_manager'] },
  { value: 'quality-inspections', label: 'Quality Inspections', roles: ['admin', 'purchase_manager', 'warehouse_staff', 'production_manager', 'plant_manager'] },
  { value: 'inventory', label: 'Inventory Balances', roles: ['admin', 'purchase_manager', 'warehouse_staff', 'production_manager', 'plant_manager'] },
  { value: 'stock-transactions', label: 'Stock Transactions', roles: ['admin', 'purchase_manager', 'warehouse_staff', 'production_manager', 'plant_manager'] },
  { value: 'production', label: 'Production Requirements', roles: ['admin', 'production_manager', 'plant_manager'] },
  { value: 'production-readiness', label: 'Production Readiness', roles: ['admin', 'production_manager', 'plant_manager'] },
  { value: 'shortages', label: 'Material Shortages', roles: ['admin', 'production_manager', 'plant_manager'] },
];

function formatPreviewValue(val, type) {
  if (val === null || val === undefined || val === '') return '—';
  if (type === 'date') return String(val).slice(0, 10);
  if (type === 'datetime') return String(val).replace('T', ' ').slice(0, 19);
  if (type === 'currency') return Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return String(val);
}

export function ReportsExportPage() {
  const { user } = useAuth();
  const allowedCategories = useMemo(
    () => REPORT_CATEGORIES.filter((c) => !user?.role || c.roles.includes(user.role)),
    [user?.role]
  );

  const [category, setCategory] = useState(allowedCategories[0]?.value || 'materials');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [exportingFormat, setExportingFormat] = useState('');

  useEffect(() => {
    if (allowedCategories.length > 0 && !allowedCategories.some((c) => c.value === category)) {
      setCategory(allowedCategories[0].value);
    }
  }, [allowedCategories, category]);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await reportService.fetchReport(category, {
        search,
        status,
        fromDate,
        toDate,
        page,
        limit: 15,
      });
      setReport(data);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [category, search, status, fromDate, toDate, page]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  async function handleExport(format) {
    setExportError('');
    setExportingFormat(format);
    try {
      await reportService.downloadExport(category, format, { search, status, fromDate, toDate });
    } catch (err) {
      setExportError(extractApiError(err).message);
    } finally {
      setExportingFormat('');
    }
  }

  const summaryEntries = Object.entries(report?.summary || {});

  return (
    <PageContainer
      title="Reports & Export Center"
      description="Preview filtered operational reports across 12 categories and export authorized datasets as CSV, Excel (.xlsx), or PDF."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link to="/reports">
            <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
              Analytics
            </Button>
          </Link>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={Download}
            loading={exportingFormat === 'csv'}
            onClick={() => handleExport('csv')}
          >
            Export CSV
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={FileSpreadsheet}
            loading={exportingFormat === 'xlsx'}
            onClick={() => handleExport('xlsx')}
          >
            Export Excel
          </Button>
          <Button
            size="sm"
            leftIcon={FileText}
            loading={exportingFormat === 'pdf'}
            onClick={() => handleExport('pdf')}
          >
            Export PDF
          </Button>
        </div>
      }
    >
      {exportError && (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-control border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{exportError}</span>
        </div>
      )}

      {summaryEntries.length > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {summaryEntries.map(([key, value]) => (
            <div key={key} className="rounded-panel border border-surface-border bg-white px-4 py-3 shadow-panel">
              <p className="text-[11px] font-medium capitalize text-ink-muted">
                {key.replace(/([A-Z])/g, ' $1')}
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-ink-primary">{value}</p>
            </div>
          ))}
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="border-b border-surface-border bg-slate-50/50 px-4 py-3 sm:px-5">
          <SearchFilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search within selected report..."
            hasActiveFilters={Boolean(status || fromDate || toDate)}
            onReset={() => {
              setSearchInput('');
              setSearch('');
              setStatus('');
              setFromDate('');
              setToDate('');
              setPage(1);
            }}
            filters={
              <>
                <Select
                  aria-label="Report category"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setStatus('');
                    setPage(1);
                  }}
                  options={allowedCategories.map((c) => ({ value: c.value, label: c.label }))}
                  containerClassName="w-52"
                />
                <Input
                  placeholder="Status filter"
                  aria-label="Status filter"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setPage(1);
                  }}
                  containerClassName="w-36"
                />
                <Input type="date" aria-label="From date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); setPage(1); }} containerClassName="w-36" />
                <Input type="date" aria-label="To date" value={toDate} onChange={(e) => { setToDate(e.target.value); setPage(1); }} containerClassName="w-36" />
              </>
            }
          />
        </div>

        {loading ? (
          <div className="p-6"><LoadingState label="Generating report preview..." className="border-0 py-8" /></div>
        ) : error ? (
          <div className="p-6"><ErrorState title="Unable to load report" message={error} onRetry={loadReport} /></div>
        ) : !report?.rows?.length ? (
          <div className="p-6">
            <EmptyState
              icon={FileText}
              title="No matching records"
              description="Adjust your date range or filters to preview report data. Empty exports are also supported."
              className="border-0 py-10"
            />
          </div>
        ) : (
          <>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    {(report.columns || []).map((col) => (
                      <TableHeaderCell
                        key={col.key}
                        align={col.type === 'number' || col.type === 'currency' ? 'right' : 'left'}
                      >
                        {col.label}
                      </TableHeaderCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {report.rows.map((row, rIdx) => (
                    <TableRow key={rIdx}>
                      {(report.columns || []).map((col) => (
                        <TableCell
                          key={col.key}
                          align={col.type === 'number' || col.type === 'currency' ? 'right' : 'left'}
                          className="text-xs whitespace-nowrap"
                        >
                          {formatPreviewValue(row[col.key], col.type)}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <Pagination
              page={report.pagination.page}
              totalPages={report.pagination.totalPages}
              totalItems={report.pagination.total}
              pageSize={report.pagination.limit}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>
    </PageContainer>
  );
}
