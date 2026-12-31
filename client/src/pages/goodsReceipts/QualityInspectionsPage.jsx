import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ClipboardCheck, Eye, Info, Plus } from 'lucide-react';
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
import { qualityInspectionService } from '../../services/qualityService.js';
import { goodsReceiptService } from '../../services/goodsReceiptService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { formatDate } from '../../utils/purchaseOrders.js';

const RESULT_FILTER_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'passed', label: 'Passed' },
  { value: 'partially_passed', label: 'Partially Passed' },
  { value: 'failed', label: 'Failed' },
];

const INSPECTION_TYPE_OPTIONS = [
  { value: 'incoming', label: 'Incoming' },
  { value: 'visual', label: 'Visual' },
  { value: 'dimensional', label: 'Dimensional' },
  { value: 'laboratory', label: 'Laboratory' },
  { value: 'sampling', label: 'Sampling' },
  { value: 'functional', label: 'Functional' },
  { value: 'other', label: 'Other' },
];

export function QualityInspectionsPage() {
  const { hasRole } = useAuth();
  const canInspect = hasRole('admin', 'warehouse_staff');

  const [inspections, setInspections] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [detailItem, setDetailItem] = useState(null);
  const [grnList, setGrnList] = useState([]);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [inspectionNumber, setInspectionNumber] = useState('');
  const [selectedGrnId, setSelectedGrnId] = useState('');
  const [selectedMaterialId, setSelectedMaterialId] = useState('');
  const [inspectedQuantity, setInspectedQuantity] = useState('');
  const [acceptedQuantity, setAcceptedQuantity] = useState('');
  const [rejectedQuantity, setRejectedQuantity] = useState('0');
  const [damagedQuantity, setDamagedQuantity] = useState('0');
  const [inspectionType, setInspectionType] = useState('incoming');
  const [inspectionResult, setInspectionResult] = useState('passed');
  const [remarks, setRemarks] = useState('');
  const [defectDescription, setDefectDescription] = useState('');

  const selectedGrn = grnList.find((g) => g.id === selectedGrnId) || null;
  const selectedGrnItem = selectedGrn?.items?.find((i) => i.material === selectedMaterialId) || null;

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadInspections = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await qualityInspectionService.list({
        page,
        limit: 10,
        search,
        inspectionResult: resultFilter,
      });
      setInspections(res.inspections);
      setPagination(res.pagination);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, resultFilter]);

  useEffect(() => {
    loadInspections();
  }, [loadInspections]);

  function openCreateModal() {
    setFormError('');
    setInspectionNumber('');
    setSelectedGrnId('');
    setSelectedMaterialId('');
    setInspectedQuantity('');
    setAcceptedQuantity('');
    setRejectedQuantity('0');
    setDamagedQuantity('0');
    setInspectionType('incoming');
    setInspectionResult('passed');
    setRemarks('');
    setDefectDescription('');
    setCreateOpen(true);
    Promise.all([
      goodsReceiptService.list({ receiptStatus: 'draft', limit: 50 }),
      goodsReceiptService.list({ receiptStatus: 'under_verification', limit: 50 }),
    ])
      .then(([drafts, verifying]) => {
        setGrnList([...drafts.goodsReceipts, ...verifying.goodsReceipts]);
      })
      .catch(() => setGrnList([]));
  }

  async function handleCreate(event) {
    event.preventDefault();
    setFormError('');
    if (!inspectionNumber.trim() || !selectedGrnId || !selectedMaterialId) {
      setFormError('Inspection number, GRN, and material are required.');
      return;
    }

    const defectDetails = defectDescription.trim()
      ? [
          {
            defectType: 'quality_defect',
            description: defectDescription.trim(),
            severity: inspectionResult === 'failed' ? 'high' : 'medium',
            quantity: Number(rejectedQuantity || 0) + Number(damagedQuantity || 0),
          },
        ]
      : [];

    setSubmitting(true);
    try {
      await qualityInspectionService.create({
        inspectionNumber: inspectionNumber.trim().toUpperCase(),
        goodsReceipt: selectedGrnId,
        material: selectedMaterialId,
        inspectedQuantity: Number(inspectedQuantity),
        acceptedQuantity: Number(acceptedQuantity),
        rejectedQuantity: Number(rejectedQuantity || 0),
        damagedQuantity: Number(damagedQuantity || 0),
        inspectionType,
        inspectionResult,
        remarks: remarks.trim(),
        defectDetails,
      });
      setCreateOpen(false);
      await loadInspections();
    } catch (err) {
      setFormError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  const pageCounts = {
    passed: inspections.filter((i) => i.inspectionResult === 'passed').length,
    partial: inspections.filter((i) => i.inspectionResult === 'partially_passed').length,
    failed: inspections.filter((i) => i.inspectionResult === 'failed').length,
  };

  return (
    <PageContainer
      title="Quality Inspections"
      description="Inspect physically received GRN items, classify accepted vs. rejected/damaged quantities, and capture defect remarks."
      actions={
        canInspect && (
          <Button leftIcon={Plus} onClick={openCreateModal}>
            Record Inspection
          </Button>
        )
      }
    >
      <div className="mb-4 flex flex-wrap gap-2 border-b border-surface-border pb-2 text-xs font-medium">
        <Link to="/goods-receipts" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Receipts
        </Link>
        <Link to="/goods-receipts/quality" className="rounded-control bg-brand-50 px-3 py-1.5 text-brand-700">
          Quality Inspections
        </Link>
        <Link to="/goods-receipts/discrepancies" className="rounded-control px-3 py-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary">
          Discrepancies
        </Link>
      </div>

      <div className="mb-4 flex items-start gap-2.5 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p>
          Quality inspections <span className="font-semibold">never independently post inventory</span>. Rejected and damaged quantities are isolated from available stock.
        </p>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Matching Inspections', value: pagination.total, tone: 'text-ink-primary' },
          { label: 'Passed (Page)', value: pageCounts.passed, tone: 'text-emerald-700' },
          { label: 'Partially Passed (Page)', value: pageCounts.partial, tone: 'text-amber-700' },
          { label: 'Failed (Page)', value: pageCounts.failed, tone: 'text-rose-700' },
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
            searchPlaceholder="Search inspection #, GRN #, or material..."
            hasActiveFilters={Boolean(resultFilter)}
            onReset={() => {
              setSearchInput('');
              setSearch('');
              setResultFilter('');
              setPage(1);
            }}
            filters={
              <Select
                aria-label="Filter by inspection result"
                placeholder="All Results"
                value={resultFilter}
                onChange={(e) => {
                  setResultFilter(e.target.value);
                  setPage(1);
                }}
                options={RESULT_FILTER_OPTIONS}
                containerClassName="w-44"
              />
            }
          />
        </div>

        {loading ? (
          <div className="p-6"><LoadingState label="Loading inspections..." className="border-0 py-8" /></div>
        ) : error ? (
          <div className="p-6"><ErrorState title="Unable to load inspections" message={error} onRetry={loadInspections} /></div>
        ) : inspections.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ClipboardCheck}
              title="No quality inspections recorded"
              description="Record an inspection against a draft or under-verification goods receipt item."
              className="border-0 py-10"
            />
          </div>
        ) : (
          <>
            <TableContainer className="border-0 rounded-none shadow-none">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Inspection #</TableHeaderCell>
                    <TableHeaderCell>GRN #</TableHeaderCell>
                    <TableHeaderCell>Material</TableHeaderCell>
                    <TableHeaderCell align="right">Inspected</TableHeaderCell>
                    <TableHeaderCell align="right">Accepted</TableHeaderCell>
                    <TableHeaderCell align="right">Rej / Dmg</TableHeaderCell>
                    <TableHeaderCell>Result</TableHeaderCell>
                    <TableHeaderCell>Date</TableHeaderCell>
                    <TableHeaderCell align="right">Action</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {inspections.map((item) => (
                    <TableRow key={item.id} interactive>
                      <TableCell className="font-mono text-xs font-semibold">{item.inspectionNumber}</TableCell>
                      <TableCell className="font-mono text-xs">{item.grnNumberSnapshot}</TableCell>
                      <TableCell>
                        <p className="font-mono text-xs font-semibold">{item.materialCodeSnapshot}</p>
                        <p className="text-xs text-ink-muted">{item.materialNameSnapshot}</p>
                      </TableCell>
                      <TableCell align="right" className="tabular-nums text-xs">{item.inspectedQuantity} {item.unitOfMeasurement}</TableCell>
                      <TableCell align="right" className="tabular-nums font-semibold text-emerald-700">{item.acceptedQuantity}</TableCell>
                      <TableCell align="right" className="tabular-nums text-rose-700">{(item.rejectedQuantity ?? 0) + (item.damagedQuantity ?? 0)}</TableCell>
                      <TableCell><StatusBadge status={item.inspectionResult?.toUpperCase()} /></TableCell>
                      <TableCell className="text-xs whitespace-nowrap">{formatDate(item.inspectionDate)}</TableCell>
                      <TableCell align="right">
                        <Tooltip content="View details">
                          <Button variant="ghost" size="iconSm" aria-label={`Inspect details ${item.inspectionNumber}`} onClick={() => setDetailItem(item)}>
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
        title="Record Quality Inspection"
        description="Validate accepted, rejected, and damaged quantities against physically received GRN quantities."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={submitting}>Cancel</Button>
            <Button type="submit" form="quality-form" loading={submitting}>Save Inspection</Button>
          </>
        }
      >
        <form id="quality-form" onSubmit={handleCreate} className="space-y-4" noValidate>
          {formError && (
            <div role="alert" className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input label="Inspection Number" placeholder="e.g. QI-2026-0001" value={inspectionNumber} onChange={(e) => setInspectionNumber(e.target.value.toUpperCase())} required />
            <Select
              label="Goods Receipt"
              placeholder="Select draft/verifying GRN"
              value={selectedGrnId}
              onChange={(e) => {
                setSelectedGrnId(e.target.value);
                setSelectedMaterialId('');
              }}
              options={grnList.map((g) => ({ value: g.id, label: `${g.grnNumber} (${g.poNumberSnapshot})` }))}
              required
            />
            <Select
              label="Material Item"
              placeholder="Select material"
              value={selectedMaterialId}
              onChange={(e) => setSelectedMaterialId(e.target.value)}
              options={(selectedGrn?.items || []).map((i) => ({
                value: i.material,
                label: `${i.materialCodeSnapshot} (Recv: ${i.currentReceivedQuantity} ${i.unitOfMeasurement})`,
              }))}
              required
            />
          </div>
          {selectedGrnItem && (
            <p className="rounded-control border border-surface-border bg-slate-50 px-3 py-2 text-xs text-ink-secondary">
              Physically received on GRN: <span className="font-semibold text-ink-primary">{selectedGrnItem.currentReceivedQuantity} {selectedGrnItem.unitOfMeasurement}</span>
            </p>
          )}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Input label="Inspected Qty" type="number" min="0" step="any" value={inspectedQuantity} onChange={(e) => setInspectedQuantity(e.target.value)} required />
            <Input label="Accepted Qty" type="number" min="0" step="any" value={acceptedQuantity} onChange={(e) => setAcceptedQuantity(e.target.value)} required />
            <Input label="Rejected Qty" type="number" min="0" step="any" value={rejectedQuantity} onChange={(e) => setRejectedQuantity(e.target.value)} />
            <Input label="Damaged Qty" type="number" min="0" step="any" value={damagedQuantity} onChange={(e) => setDamagedQuantity(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select label="Inspection Type" value={inspectionType} onChange={(e) => setInspectionType(e.target.value)} options={INSPECTION_TYPE_OPTIONS} />
            <Select label="Inspection Result" value={inspectionResult} onChange={(e) => setInspectionResult(e.target.value)} options={RESULT_FILTER_OPTIONS} required />
          </div>
          <Textarea label="Defect Details (optional)" rows={2} placeholder="Describe observed quality failures or damage..." value={defectDescription} onChange={(e) => setDefectDescription(e.target.value)} />
          <Textarea label="Remarks" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </form>
      </Modal>

      <Modal open={Boolean(detailItem)} onClose={() => setDetailItem(null)} title={detailItem ? `Inspection ${detailItem.inspectionNumber}` : ''}>
        {detailItem && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div><p className="text-ink-muted">GRN #</p><p className="font-mono font-semibold">{detailItem.grnNumberSnapshot}</p></div>
              <div><p className="text-ink-muted">Material</p><p className="font-mono font-semibold">{detailItem.materialCodeSnapshot}</p></div>
              <div><p className="text-ink-muted">Type</p><p className="capitalize">{detailItem.inspectionType}</p></div>
              <div><p className="text-ink-muted">Result</p><StatusBadge status={detailItem.inspectionResult?.toUpperCase()} /></div>
            </div>
            <div className="grid grid-cols-4 gap-2 rounded-control border border-surface-border bg-slate-50 p-3 text-center">
              <div><p className="text-ink-muted">Received</p><p className="font-semibold tabular-nums">{detailItem.receivedQuantitySnapshot}</p></div>
              <div><p className="text-ink-muted">Inspected</p><p className="font-semibold tabular-nums">{detailItem.inspectedQuantity}</p></div>
              <div><p className="text-ink-muted">Accepted</p><p className="font-semibold text-emerald-700 tabular-nums">{detailItem.acceptedQuantity}</p></div>
              <div><p className="text-ink-muted">Rej / Dmg</p><p className="font-semibold text-rose-700 tabular-nums">{detailItem.rejectedQuantity} / {detailItem.damagedQuantity}</p></div>
            </div>
            {detailItem.defectDetails?.length > 0 && (
              <div>
                <p className="font-semibold text-ink-primary mb-1">Defect Details</p>
                <ul className="space-y-1">
                  {detailItem.defectDetails.map((d, idx) => (
                    <li key={idx} className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-rose-900">
                      {d.description} (Qty: {d.quantity})
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="text-ink-secondary"><span className="font-semibold text-ink-primary">Remarks:</span> {detailItem.remarks || '—'}</p>
          </div>
        )}
      </Modal>
    </PageContainer>
  );
}
