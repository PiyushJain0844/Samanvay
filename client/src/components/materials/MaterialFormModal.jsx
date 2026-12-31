import { useEffect, useState } from 'react';
import { AlertCircle, Plus, Trash2 } from 'lucide-react';
import { Button, Input, Modal, Select, Textarea } from '../ui/index.js';
import { MATERIAL_CATEGORY_OPTIONS, MATERIAL_UNIT_OPTIONS } from '../../utils/materials.js';

const EMPTY_FORM = {
  materialCode: '',
  materialName: '',
  description: '',
  category: 'raw_material',
  subCategory: '',
  unitOfMeasurement: 'PCS',
  minimumStockLevel: '0',
  reorderLevel: '0',
  standardUnitPrice: '',
  preferredSupplier: '',
  alternativeSuppliers: [],
  specifications: [],
};

const CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;

export function MaterialFormModal({
  open,
  onClose,
  onSubmit,
  material = null,
  supplierOptions = [],
}) {
  const isEditing = Boolean(material);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setFormError('');
    if (material) {
      setForm({
        materialCode: material.materialCode || '',
        materialName: material.materialName || '',
        description: material.description || '',
        category: material.category || 'raw_material',
        subCategory: material.subCategory || '',
        unitOfMeasurement: material.unitOfMeasurement || 'PCS',
        minimumStockLevel: String(material.minimumStockLevel ?? 0),
        reorderLevel: String(material.reorderLevel ?? 0),
        standardUnitPrice:
          material.standardUnitPrice !== null && material.standardUnitPrice !== undefined
            ? String(material.standardUnitPrice)
            : '',
        preferredSupplier: material.preferredSupplier?.id || '',
        alternativeSuppliers: Array.isArray(material.alternativeSuppliers)
          ? material.alternativeSuppliers.map((sup) => sup.id)
          : [],
        specifications: Array.isArray(material.specifications)
          ? material.specifications.map((spec) => ({ key: spec.key, value: spec.value }))
          : [],
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [open, material]);

  function updateField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
  }

  function addSpecRow() {
    setForm((prev) => ({
      ...prev,
      specifications: [...prev.specifications, { key: '', value: '' }],
    }));
  }

  function updateSpecRow(index, field, val) {
    setForm((prev) => {
      const next = [...prev.specifications];
      next[index] = { ...next[index], [field]: val };
      return { ...prev, specifications: next };
    });
  }

  function removeSpecRow(index) {
    setForm((prev) => ({
      ...prev,
      specifications: prev.specifications.filter((_, idx) => idx !== index),
    }));
  }

  function toggleAltSupplier(id) {
    setForm((prev) => {
      const exists = prev.alternativeSuppliers.includes(id);
      return {
        ...prev,
        alternativeSuppliers: exists
          ? prev.alternativeSuppliers.filter((item) => item !== id)
          : [...prev.alternativeSuppliers, id],
      };
    });
  }

  function validate() {
    const errors = {};
    if (!CODE_REGEX.test(form.materialCode.trim().toUpperCase())) {
      errors.materialCode = '2–30 chars using uppercase letters, numbers, - or _.';
    }
    if (form.materialName.trim().length < 2) {
      errors.materialName = 'Material name is required (min 2 characters).';
    }
    const minStock = Number(form.minimumStockLevel);
    const reorder = Number(form.reorderLevel);
    if (Number.isNaN(minStock) || minStock < 0) {
      errors.minimumStockLevel = 'Minimum stock level cannot be negative.';
    }
    if (Number.isNaN(reorder) || reorder < 0) {
      errors.reorderLevel = 'Reorder level cannot be negative.';
    } else if (reorder > 0 && minStock > reorder) {
      errors.reorderLevel = 'Reorder level must be >= minimum stock level.';
    }
    if (form.standardUnitPrice !== '' && (Number.isNaN(Number(form.standardUnitPrice)) || Number(form.standardUnitPrice) < 0)) {
      errors.standardUnitPrice = 'Unit price cannot be negative.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (!validate()) return;

    const cleanSpecs = form.specifications
      .map((row) => ({ key: row.key.trim(), value: row.value.trim() }))
      .filter((row) => row.key && row.value);

    const payload = {
      materialCode: form.materialCode.trim().toUpperCase(),
      materialName: form.materialName.trim(),
      description: form.description.trim(),
      category: form.category,
      subCategory: form.subCategory.trim(),
      unitOfMeasurement: form.unitOfMeasurement,
      minimumStockLevel: Number(form.minimumStockLevel || 0),
      reorderLevel: Number(form.reorderLevel || 0),
      standardUnitPrice: form.standardUnitPrice === '' ? null : Number(form.standardUnitPrice),
      preferredSupplier: form.preferredSupplier || null,
      alternativeSuppliers: form.alternativeSuppliers.filter((id) => id !== form.preferredSupplier),
      specifications: cleanSpecs,
    };

    setSubmitting(true);
    try {
      await onSubmit(payload);
      onClose();
    } catch (err) {
      setFormError(err?.message || 'Unable to save material.');
      if (Array.isArray(err?.errors)) {
        const mapped = {};
        for (const item of err.errors) {
          if (item.field) mapped[item.field] = item.message;
        }
        setFieldErrors((prev) => ({ ...prev, ...mapped }));
      }
    } finally {
      setSubmitting(false);
    }
  }

  const altChoices = supplierOptions.filter((opt) => opt.value !== form.preferredSupplier);

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      size="lg"
      title={isEditing ? `Edit Material – ${material.materialCode}` : 'Create Material'}
      description="Reference thresholds guide procurement; live stock quantities are managed in the Inventory module."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="material-form" loading={submitting}>
            {isEditing ? 'Save Changes' : 'Create Material'}
          </Button>
        </>
      }
    >
      <form id="material-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Material Code"
            placeholder="e.g. RM-STEEL-12"
            value={form.materialCode}
            onChange={(e) => updateField('materialCode', e.target.value.toUpperCase())}
            error={fieldErrors.materialCode}
            required
          />
          <Select
            label="Category"
            value={form.category}
            onChange={(e) => updateField('category', e.target.value)}
            options={MATERIAL_CATEGORY_OPTIONS}
            required
          />
          <Select
            label="Unit of Measurement"
            value={form.unitOfMeasurement}
            onChange={(e) => updateField('unitOfMeasurement', e.target.value)}
            options={MATERIAL_UNIT_OPTIONS}
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Material Name"
            placeholder="e.g. Mild Steel Rod 12mm"
            value={form.materialName}
            onChange={(e) => updateField('materialName', e.target.value)}
            error={fieldErrors.materialName}
            required
          />
          <Input
            label="Sub-Category"
            placeholder="Optional, e.g. Structural Steel"
            value={form.subCategory}
            onChange={(e) => updateField('subCategory', e.target.value)}
          />
        </div>

        <Textarea
          label="Description"
          rows={2}
          placeholder="Material usage or handling notes..."
          value={form.description}
          onChange={(e) => updateField('description', e.target.value)}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Minimum Stock Level"
            type="number"
            min="0"
            step="any"
            hint="Reference only"
            value={form.minimumStockLevel}
            onChange={(e) => updateField('minimumStockLevel', e.target.value)}
            error={fieldErrors.minimumStockLevel}
          />
          <Input
            label="Reorder Level"
            type="number"
            min="0"
            step="any"
            hint="Reference only"
            value={form.reorderLevel}
            onChange={(e) => updateField('reorderLevel', e.target.value)}
            error={fieldErrors.reorderLevel}
          />
          <Input
            label="Standard Unit Price (Optional)"
            type="number"
            min="0"
            step="0.01"
            placeholder="Indicative cost"
            value={form.standardUnitPrice}
            onChange={(e) => updateField('standardUnitPrice', e.target.value)}
            error={fieldErrors.standardUnitPrice}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Preferred Supplier (Optional)"
            placeholder="No preferred supplier"
            value={form.preferredSupplier}
            onChange={(e) => updateField('preferredSupplier', e.target.value)}
            options={supplierOptions}
            error={fieldErrors.preferredSupplier}
          />
          <div>
            <p className="mb-1.5 text-xs font-medium text-ink-secondary">
              Alternative Suppliers (Optional)
            </p>
            {altChoices.length === 0 ? (
              <p className="rounded-control border border-surface-border bg-slate-50 px-3 py-2 text-xs text-ink-muted">
                No additional suppliers available.
              </p>
            ) : (
              <div className="max-h-24 overflow-y-auto rounded-control border border-surface-borderStrong bg-white p-2 space-y-1">
                {altChoices.map((sup) => (
                  <label
                    key={sup.value}
                    className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={form.alternativeSuppliers.includes(sup.value)}
                      onChange={() => toggleAltSupplier(sup.value)}
                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span className="truncate">{sup.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2 border-t border-surface-border pt-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-ink-primary">Specifications</p>
            <Button variant="secondary" size="sm" leftIcon={Plus} onClick={addSpecRow}>
              Add Specification
            </Button>
          </div>
          {form.specifications.length === 0 ? (
            <p className="text-xs text-ink-muted">No technical specifications added yet.</p>
          ) : (
            <div className="space-y-2">
              {form.specifications.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    placeholder="Property (e.g. Grade)"
                    aria-label={`Specification key ${idx + 1}`}
                    value={row.key}
                    onChange={(e) => updateSpecRow(idx, 'key', e.target.value)}
                  />
                  <Input
                    placeholder="Value (e.g. Fe500D)"
                    aria-label={`Specification value ${idx + 1}`}
                    value={row.value}
                    onChange={(e) => updateSpecRow(idx, 'value', e.target.value)}
                  />
                  <Button
                    variant="ghost"
                    size="iconSm"
                    aria-label={`Remove specification ${idx + 1}`}
                    onClick={() => removeSpecRow(idx)}
                  >
                    <Trash2 className="h-4 w-4 text-rose-600" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
