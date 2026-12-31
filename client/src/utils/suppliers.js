export const SUPPLIER_CATEGORY_OPTIONS = Object.freeze([
  { value: 'raw_material', label: 'Raw Material' },
  { value: 'components', label: 'Components' },
  { value: 'packaging', label: 'Packaging' },
  { value: 'consumables', label: 'Consumables' },
  { value: 'logistics', label: 'Logistics' },
  { value: 'services', label: 'Services' },
  { value: 'other', label: 'Other' },
]);

export const SUPPLIER_STATUS_OPTIONS = Object.freeze([
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
]);

export const SUPPLIER_SORT_OPTIONS = Object.freeze([
  { value: 'createdAt:desc', label: 'Newest First' },
  { value: 'companyName:asc', label: 'Company Name (A–Z)' },
  { value: 'companyName:desc', label: 'Company Name (Z–A)' },
  { value: 'supplierCode:asc', label: 'Supplier Code (A–Z)' },
  { value: 'supplierCategory:asc', label: 'Category (A–Z)' },
  { value: 'status:asc', label: 'Status' },
]);

const CATEGORY_LABELS = Object.fromEntries(
  SUPPLIER_CATEGORY_OPTIONS.map((opt) => [opt.value, opt.label])
);

export function formatSupplierCategory(category) {
  if (!category) return '—';
  return CATEGORY_LABELS[category] || category.replace(/_/g, ' ');
}
