import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, AlertTriangle, CheckCircle2, Eye, Plus } from 'lucide-react';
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
import { discrepancyService } from '../../services/qualityService.js';
import { goodsReceiptService } from '../../services/goodsReceiptService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatDate } from '../../utils/purchaseOrders.js';

const TYPE_OPTIONS = [
  { value: 'quantity_shortage', label: 'Quantity Shortage' },
  { value: 'quantity_excess', label: 'Quantity Excess' },
  { value: 'damaged_material', label: 'Damaged Material' },
  { value: 'quality_failure', label: 'Quality Failure' },
  { value: 'wrong_material', label: 'Wrong Material' },
  { value: 'missing_documents', label: 'Missing Documents' },
  { value: 'specification_mismatch', label: 'Specification Mismatch' },
  { value: 'other', label: 'Other' },
];

const SEVERITY_OPTIONS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'critical', label: 'Critical' },
];

const STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'awaiting_supplier_response', label: 'Awaiting Supplier Response' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
];

export function DiscrepanciesPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole('admin', 'warehouse_staff', 'purchase_manager');

  const [discrepancies, setDiscrepancies] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [detailItem, setDetailItem] = useState(null);
  const [resolutionRemarks, setResolutionRemarks] = useState('');
  const [grnList, setGrnList] = useState([]);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [discrepancyNumber, setDiscrepancyNumber] = useState('');
  const [selectedGrnId, setSelectedGrnId] = useState('');
  const [selectedMaterialId, setSelectedMaterialId] = useState('');
  const [discrepancyType, setDiscrepancyType] = useState('damaged_material');
  const [expectedQuantity, setExpectedQuantity] = useState('');
  const [actualQuantity, setActualQuantity] = useState('');
  const [affectedQuantity, setAffectedQuantity] = useState('');
  const [severity, setSeverity] = useState('medium');
  const [description, setDescription] = useState('');

  const selectedGrn = grnList.find((g) => g.id === selectedGrnId) || null;

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadDiscrepancies = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await discrepancyService.list({
        page,
        limit: 10,
        search,
        resolutionStatus: statusFilter,
      });
      setDiscrepancies(res.discrepancies);
      setPagination(res.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    loadDiscrepancies();
  }, [loadDiscrepancies]);

  function openCreateModal() {
    setFormError('');
    setDiscrepancyNumber('');
    setSelectedGrnId('');
    setSelectedMaterialId('');
    setDiscrepancyType('damaged_material');
    setExpectedQuantity('');
    setActualQuantity('');
    setAffectedQuantity('');
    setSeverity('medium');
    setDescription('');
    setCreateOpen(true);
    goodsReceiptService
      .list({ limit: 50 })
      .then((res) => setGrnList(res.goodsReceipts || []))
      .catch(() => setGrnList([]));
  }

  async function handleCreate(event) {
    event.preventDefault();
    setFormError('');
    if (!discrepancyNumber.trim() || !selectedGrnId || !selectedMaterialId || description.trim().length < 5) {
      setFormError('Discrepancy number, GRN, material, and description (min 5 chars) are required.');
      return;
    }

    setSubmitting(true);
    try {
      await discrepancyService.create({
        discrepancyNumber: discrepancyNumber.trim().toUpperCase(),
        goodsReceipt: selectedGrnId,
        material: selectedMaterialId,
        discrepancyType,
        expectedQuantity: Number(expectedQuantity || 0),
        actualQuantity: Number(actualQuantity || 0),
        affectedQuantity: Number(affectedQuantity || 0),
        severity,
        description: description.trim(),
      });
      setCreateOpen(false);
      await loadDiscrepancies();
    } catch (err) {
      setFormError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResolve() {
    if (!detailItem) return;
    setFormError('');
    if (resolutionRemarks.trim().length < 5) {
      setFormError('Resolution remarks are required (minimum 5 characters).');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await discrepancyService.resolve(detailItem.id, resolutionRemarks.trim());
      setDetailItem(updated);
      setResolutionRemarks('');
      await loadDiscrepancies();
    } catch (err) {
      setFormError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer
      title="Material Discrepancies"
      description="Track quantity shortages, excess, damaged goods, and quality failures traced back to suppliers and purchase orders."
      actions={
        canManage && (
          <Button leftIcon={Plus} onClick={openCreateModal}>
            Report Discrepancy
          </Button>
        )
      }
    >
      <div className="mb-4 flex flex-wrap gap-2 border-b border-surface-border pb-2 text-xs font-medium">
        <Link to="/goods-receipts" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Receipts
        </Link>
        <Link to="/goods-receipts/quality" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Quality Inspections
        </Link>
        <Link to="/goods-receipts/discrepancies" className="rounded-control bg-brand-50 px-3 py-1.5 text-brand-700">
          Discrepancies
        </Link>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-surface-border bg-slate-50/50 px-4 py-3 sm:px-5">
          <SearchFilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search discrepancy #, GRN #, PO #, supplier, or material..."
            hasActiveFilters={Boolean(statusFilter)}
            onReset={() => {
              setSearchInput('');
              setSearch('');
              setStatusFilter('');
              setPage(1);
            }}
            filters={
              <Select
                aria-label="Filter by resolution status"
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
          <div className="p-6"><LoadingState label="Loading discrepancies..." className="border-0 py-8" /></div>
        ) : error ? (
          <div className="p-6"><ErrorState title="Unable to load discrepancies" message={error} onRetry={loadDiscrepancies} /></div>
        ) : discrepancies.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={AlertTriangle}
              title="No discrepancies reported"
              description="Material discrepancies reported during receiving or inspection appear here with supplier traceability."
              className="border-0 py-10"
            />
          </div>
        ) : (
          <>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Discrepancy #</TableHeaderCell>
                    <TableHeaderCell>Type</TableHeaderCell>
                    <TableHeaderCell>Supplier / PO</TableHeaderCell>
                    <TableHeaderCell>Material</TableHeaderCell>
                    <TableHeaderCell align="right">Exp / Act / Aff</TableHeaderCell>
                    <TableHeaderCell>Severity</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Date</TableHeaderCell>
                    <TableHeaderCell align="right">Action</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {discrepancies.map((item) => (
                    <TableRow key={item.id} interactive>
                      <TableCell className="font-mono text-xs font-semibold">{item.discrepancyNumber}</TableCell>
                      <TableCell className="text-xs capitalize">{item.discrepancyType.replace(/_/g, ' ')}</TableCell>
                      <TableCell className="text-xs">
                        <p className="font-medium text-ink-primary">{item.supplierNameSnapshot}</p>
                        <p className="font-mono text-ink-muted">{item.poNumberSnapshot}</p>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{item.materialCodeSnapshot}</TableCell>
                      <TableCell align="right" className="tabular-nums text-xs">
                        {item.expectedQuantity} / {item.actualQuantity} / <span className="font-semibold text-rose-700">{item.affectedQuantity}</span>
                      </TableCell>
                      <TableCell><StatusBadge status={item.severity?.toUpperCase()} /></TableCell>
                      <TableCell><StatusBadge status={item.resolutionStatus?.toUpperCase()} /></TableCell>
                      <TableCell className="text-xs whitespace-nowrap">{formatDate(item.createdAt)}</TableCell>
                      <TableCell align="right">
                        <Tooltip content="View / resolve">
                          <Button
                            variant="ghost"
                            size="iconSm"
                            aria-label={`View discrepancy ${item.discrepancyNumber}`}
                            onClick={() => {
                              setFormError('');
                              setResolutionRemarks('');
                              setDetailItem(item);
                            }}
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
            <Pagination page={pagination.page} totalPages={pagination.totalPages} totalItems={pagination.total} pageSize={pagination.limit} onPageChange={setPage} />
          </>
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={submitting ? undefined : () => setCreateOpen(false)}
        size="lg"
        title="Report Material Discrepancy"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={submitting}>Cancel</Button>
            <Button type="submit" form="discrepancy-form" loading={submitting}>Submit Discrepancy</Button>
          </>
        }
      >
        <form id="discrepancy-form" onSubmit={handleCreate} className="space-y-4" noValidate>
          {formError && (
            <div role="alert" className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input label="Discrepancy Number" placeholder="e.g. DSC-2026-0001" value={discrepancyNumber} onChange={(e) => setDiscrepancyNumber(e.target.value.toUpperCase())} required />
            <Select
              label="Goods Receipt"
              placeholder="Select GRN"
              value={selectedGrnId}
              onChange={(e) => {
                setSelectedGrnId(e.target.value);
                setSelectedMaterialId('');
              }}
              options={grnList.map((g) => ({ value: g.id, label: `${g.grnNumber} (${g.poNumberSnapshot})` }))}
              required
            />
            <Select
              label="Material"
              placeholder="Select material"
              value={selectedMaterialId}
              onChange={(e) => setSelectedMaterialId(e.target.value)}
              options={(selectedGrn?.items || []).map((i) => ({ value: i.material, label: i.materialCodeSnapshot }))}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select label="Discrepancy Type" value={discrepancyType} onChange={(e) => setDiscrepancyType(e.target.value)} options={TYPE_OPTIONS} required />
            <Select label="Severity" value={severity} onChange={(e) => setSeverity(e.target.value)} options={SEVERITY_OPTIONS} />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <Input label="Expected Qty" type="number" min="0" step="any" value={expectedQuantity} onChange={(e) => setExpectedQuantity(e.target.value)} required />
            <Input label="Actual Qty" type="number" min="0" step="any" value={actualQuantity} onChange={(e) => setActualQuantity(e.target.value)} required />
            <Input label="Affected Qty" type="number" min="0" step="any" value={affectedQuantity} onChange={(e) => setAffectedQuantity(e.target.value)} required />
          </div>
          <Textarea label="Description / Reason" rows={3} placeholder="Explain what failed or differed..." value={description} onChange={(e) => setDescription(e.target.value)} required />
        </form>
      </Modal>

      <Modal open={Boolean(detailItem)} onClose={() => setDetailItem(null)} title={detailItem ? `Discrepancy ${detailItem.discrepancyNumber}` : ''}>
        {detailItem && (
          <div className="space-y-4 text-xs">
            {formError && (
              <div role="alert" className="rounded-control border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{formError}</div>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div><p className="text-ink-muted">Supplier</p><p className="font-medium">{detailItem.supplierNameSnapshot}</p></div>
              <div><p className="text-ink-muted">PO #</p><p className="font-mono font-semibold">{detailItem.poNumberSnapshot}</p></div>
              <div><p className="text-ink-muted">Status</p><StatusBadge status={detailItem.resolutionStatus?.toUpperCase()} /></div>
            </div>
            <div className="rounded-control border border-surface-border bg-slate-50 p-3">
              <p className="text-ink-muted">Original Report (preserved)</p>
              <p className="mt-1 text-ink-primary">{detailItem.description}</p>
              <p className="mt-1 tabular-nums text-ink-secondary">
                Expected: {detailItem.expectedQuantity} • Actual: {detailItem.actualQuantity} • Affected: {detailItem.affectedQuantity} {detailItem.unitOfMeasurement}
              </p>
            </div>
            {detailItem.resolutionRemarks && (
              <div className="rounded-control border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                <p className="font-semibold flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Resolution Remarks</p>
                <p className="mt-1">{detailItem.resolutionRemarks}</p>
              </div>
            )}
            {canManage && !['resolved', 'closed'].includes(detailItem.resolutionStatus) && (
              <div className="space-y-3 border-t border-surface-border pt-3">
                <Textarea label="Resolution Remarks" rows={2} placeholder="Provide supplier credit, replacement, or root-cause resolution..." value={resolutionRemarks} onChange={(e) => setResolutionRemarks(e.target.value)} required />
                <div className="flex justify-end">
                  <Button loading={submitting} onClick={handleResolve}>Resolve Discrepancy</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </PageContainer>
  );
}
