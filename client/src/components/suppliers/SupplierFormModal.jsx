import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button, Input, Modal, Select, Textarea } from '../ui/index.js';
import { SUPPLIER_CATEGORY_OPTIONS } from '../../utils/suppliers.js';

const EMPTY_FORM = {
  supplierCode: '',
  companyName: '',
  contactPerson: '',
  email: '',
  phoneNumber: '',
  alternatePhone: '',
  address: '',
  city: '',
  state: '',
  postalCode: '',
  country: 'India',
  taxIdentificationNumber: '',
  paymentTerms: '',
  supplierCategory: 'raw_material',
  materialCategoriesText: '',
  notes: '',
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;

export function SupplierFormModal({ open, onClose, onSubmit, supplier = null }) {
  const isEditing = Boolean(supplier);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setFormError('');
    if (supplier) {
      setForm({
        supplierCode: supplier.supplierCode || '',
        companyName: supplier.companyName || '',
        contactPerson: supplier.contactPerson || '',
        email: supplier.email || '',
        phoneNumber: supplier.phoneNumber || '',
        alternatePhone: supplier.alternatePhone || '',
        address: supplier.address || '',
        city: supplier.city || '',
        state: supplier.state || '',
        postalCode: supplier.postalCode || '',
        country: supplier.country || 'India',
        taxIdentificationNumber: supplier.taxIdentificationNumber || '',
        paymentTerms: supplier.paymentTerms || '',
        supplierCategory: supplier.supplierCategory || 'raw_material',
        materialCategoriesText: Array.isArray(supplier.materialCategories)
          ? supplier.materialCategories.join(', ')
          : '',
        notes: supplier.notes || '',
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [open, supplier]);

  function updateField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
  }

  function validate() {
    const errors = {};
    const code = form.supplierCode.trim().toUpperCase();
    if (!CODE_REGEX.test(code)) {
      errors.supplierCode = '2–30 chars using uppercase letters, numbers, - or _.';
    }
    if (form.companyName.trim().length < 2) {
      errors.companyName = 'Company name is required (min 2 characters).';
    }
    if (form.contactPerson.trim().length < 2) {
      errors.contactPerson = 'Contact person is required (min 2 characters).';
    }
    if (!EMAIL_REGEX.test(form.email.trim())) {
      errors.email = 'Enter a valid email address.';
    }
    if (form.phoneNumber.replace(/\D/g, '').length < 7) {
      errors.phoneNumber = 'Enter a valid phone number (7–15 digits).';
    }
    if (!form.supplierCategory) {
      errors.supplierCategory = 'Select a supplier category.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (!validate()) return;

    const materialCategories = form.materialCategoriesText
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    const payload = {
      supplierCode: form.supplierCode.trim().toUpperCase(),
      companyName: form.companyName.trim(),
      contactPerson: form.contactPerson.trim(),
      email: form.email.trim().toLowerCase(),
      phoneNumber: form.phoneNumber.trim(),
      alternatePhone: form.alternatePhone.trim() || undefined,
      address: form.address.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      postalCode: form.postalCode.trim(),
      country: form.country.trim() || 'India',
      taxIdentificationNumber: form.taxIdentificationNumber.trim().toUpperCase() || undefined,
      paymentTerms: form.paymentTerms.trim(),
      supplierCategory: form.supplierCategory,
      materialCategories,
      notes: form.notes.trim(),
    };

    setSubmitting(true);
    try {
      await onSubmit(payload);
      onClose();
    } catch (err) {
      setFormError(err?.message || 'Unable to save supplier.');
      if (Array.isArray(err?.errors) && err.errors.length > 0) {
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

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      size="lg"
      title={isEditing ? `Edit Supplier – ${supplier.supplierCode}` : 'Add New Supplier'}
      description="Maintain accurate vendor contact and classification records for procurement."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="supplier-form" loading={submitting}>
            {isEditing ? 'Save Changes' : 'Create Supplier'}
          </Button>
        </>
      }
    >
      <form id="supplier-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Supplier Code"
            placeholder="e.g. SUP-001"
            value={form.supplierCode}
            onChange={(e) => updateField('supplierCode', e.target.value.toUpperCase())}
            error={fieldErrors.supplierCode}
            required
          />
          <Select
            label="Supplier Category"
            value={form.supplierCategory}
            onChange={(e) => updateField('supplierCategory', e.target.value)}
            options={SUPPLIER_CATEGORY_OPTIONS}
            error={fieldErrors.supplierCategory}
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Company Name"
            placeholder="e.g. Bharat Steel Works Pvt. Ltd."
            value={form.companyName}
            onChange={(e) => updateField('companyName', e.target.value)}
            error={fieldErrors.companyName}
            required
          />
          <Input
            label="Contact Person"
            placeholder="Primary representative"
            value={form.contactPerson}
            onChange={(e) => updateField('contactPerson', e.target.value)}
            error={fieldErrors.contactPerson}
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Email"
            type="email"
            placeholder="dispatch@vendor.com"
            value={form.email}
            onChange={(e) => updateField('email', e.target.value)}
            error={fieldErrors.email}
            required
          />
          <Input
            label="Phone Number"
            placeholder="+91 9876543210"
            value={form.phoneNumber}
            onChange={(e) => updateField('phoneNumber', e.target.value)}
            error={fieldErrors.phoneNumber}
            required
          />
          <Input
            label="Alternate Phone"
            placeholder="Optional"
            value={form.alternatePhone}
            onChange={(e) => updateField('alternatePhone', e.target.value)}
            error={fieldErrors.alternatePhone}
          />
        </div>

        <Input
          label="Street Address"
          placeholder="Industrial area / plot / road"
          value={form.address}
          onChange={(e) => updateField('address', e.target.value)}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Input label="City" value={form.city} onChange={(e) => updateField('city', e.target.value)} />
          <Input label="State" value={form.state} onChange={(e) => updateField('state', e.target.value)} />
          <Input
            label="Postal Code"
            value={form.postalCode}
            onChange={(e) => updateField('postalCode', e.target.value)}
          />
          <Input
            label="Country"
            value={form.country}
            onChange={(e) => updateField('country', e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Tax Identification Number (Optional)"
            placeholder="e.g. GSTIN / Tax ID"
            value={form.taxIdentificationNumber}
            onChange={(e) => updateField('taxIdentificationNumber', e.target.value.toUpperCase())}
            error={fieldErrors.taxIdentificationNumber}
          />
          <Input
            label="Payment Terms"
            placeholder="e.g. Net 30 Days"
            value={form.paymentTerms}
            onChange={(e) => updateField('paymentTerms', e.target.value)}
          />
        </div>

        <Input
          label="Material Categories"
          placeholder="Comma-separated, e.g. Steel Rods, Fasteners, Alloys"
          hint="Separate multiple categories with commas."
          value={form.materialCategoriesText}
          onChange={(e) => updateField('materialCategoriesText', e.target.value)}
        />

        <Textarea
          label="Notes"
          rows={2}
          placeholder="Optional procurement or delivery remarks..."
          value={form.notes}
          onChange={(e) => updateField('notes', e.target.value)}
        />
      </form>
    </Modal>
  );
}
