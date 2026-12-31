import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Plus, Trash2 } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Textarea,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { materialService } from '../../services/materialService.js';
import { productionService } from '../../services/productionService.js';
import { extractApiError } from '../../services/apiClient.js';

const PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

export function CreateProductionRequirementPage() {
  const navigate = useNavigate();
  const [materials, setMaterials] = useState([]);

  const [requirementNumber, setRequirementNumber] = useState('');
  const [productionOrderNumber, setProductionOrderNumber] = useState('');
  const [productName, setProductName] = useState('');
  const [productionLine, setProductionLine] = useState('');
  const [plannedStartDate, setPlannedStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [plannedEndDate, setPlannedEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [plannedProductionQuantity, setPlannedProductionQuantity] = useState('');
  const [priority, setPriority] = useState('medium');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState([{ material: '', requiredQuantity: '', remarks: '' }]);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    materialService
      .list({ status: 'active', limit: 100 })
      .then((res) => setMaterials(res.materials || []))
      .catch(() => setMaterials([]));
  }, []);

  function updateRow(idx, field, val) {
    setRows((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      return next;
    });
  }

  function addRow() {
    setRows((prev) => [...prev, { material: '', requiredQuantity: '', remarks: '' }]);
  }

  function removeRow(idx) {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (!requirementNumber.trim() || !productionOrderNumber.trim() || !productName.trim() || Number(plannedProductionQuantity) <= 0) {
      setError('Requirement #, production order #, product name, and positive planned quantity are required.');
      return;
    }
    if (rows.some((r) => !r.material || Number(r.requiredQuantity) <= 0)) {
      setError('Select an active material and enter a positive required quantity for every row.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await productionService.create({
        requirementNumber: requirementNumber.trim().toUpperCase(),
        productionOrderNumber: productionOrderNumber.trim().toUpperCase(),
        productName: productName.trim(),
        productionLine: productionLine.trim(),
        plannedStartDate,
        plannedEndDate,
        plannedProductionQuantity: Number(plannedProductionQuantity),
        priority,
        notes: notes.trim(),
        materialRequirements: rows.map((r) => ({
          material: r.material,
          requiredQuantity: Number(r.requiredQuantity),
          remarks: r.remarks.trim(),
        })),
      });
      navigate(`/production/${created.id}`);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer
      title="New Production Requirement"
      description="Define planned manufacturing output and required raw materials."
      actions={
        <Link to="/production">
          <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
            Back to Requirements
          </Button>
        </Link>
      }
    >
      {error && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        <Card>
          <CardHeader>
            <CardTitle>Production Schedule Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Input label="Requirement Number" placeholder="e.g. PR-2026-0001" value={requirementNumber} onChange={(e) => setRequirementNumber(e.target.value.toUpperCase())} required />
              <Input label="Production Order Number" placeholder="e.g. PRO-2026-0001" value={productionOrderNumber} onChange={(e) => setProductionOrderNumber(e.target.value.toUpperCase())} required />
              <Input label="Product Name" value={productName} onChange={(e) => setProductName(e.target.value)} required />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <Input label="Production Line" placeholder="Line A" value={productionLine} onChange={(e) => setProductionLine(e.target.value)} />
              <Input label="Planned Quantity" type="number" min="0.0001" step="any" value={plannedProductionQuantity} onChange={(e) => setPlannedProductionQuantity(e.target.value)} required />
              <Input label="Planned Start Date" type="date" value={plannedStartDate} onChange={(e) => setPlannedStartDate(e.target.value)} required />
              <Input label="Planned End Date" type="date" value={plannedEndDate} onChange={(e) => setPlannedEndDate(e.target.value)} required />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)} options={PRIORITY_OPTIONS} />
              <Textarea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Material Requirements</CardTitle>
              <CardDescription>Select active materials and required quantities for this production run.</CardDescription>
            </div>
            <Button variant="secondary" size="sm" leftIcon={Plus} onClick={addRow}>
              Add Material Row
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {rows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-5">
                  <Select
                    label={`Material ${idx + 1}`}
                    placeholder="Select active material"
                    value={row.material}
                    onChange={(e) => updateRow(idx, 'material', e.target.value)}
                    options={materials.map((m) => ({
                      value: m.id,
                      label: `${m.materialCode} – ${m.materialName} (${m.unitOfMeasurement})`,
                    }))}
                    required
                  />
                </div>
                <div className="sm:col-span-3">
                  <Input
                    label={`Required Qty ${idx + 1}`}
                    type="number"
                    min="0.0001"
                    step="any"
                    value={row.requiredQuantity}
                    onChange={(e) => updateRow(idx, 'requiredQuantity', e.target.value)}
                    required
                  />
                </div>
                <div className="sm:col-span-3">
                  <Input
                    label={`Remarks ${idx + 1}`}
                    value={row.remarks}
                    onChange={(e) => updateRow(idx, 'remarks', e.target.value)}
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end pb-1">
                  {rows.length > 1 && (
                    <Button variant="ghost" size="iconSm" aria-label={`Remove row ${idx + 1}`} onClick={() => removeRow(idx)}>
                      <Trash2 className="h-4 w-4 text-rose-600" />
                    </Button>
                  )}
                </div>
              </div>
            ))}

            <div className="flex justify-end gap-2 border-t border-surface-border pt-4">
              <Link to="/production"><Button variant="secondary" disabled={submitting}>Cancel</Button></Link>
              <Button type="submit" loading={submitting}>Save Draft Requirement</Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </PageContainer>
  );
}
