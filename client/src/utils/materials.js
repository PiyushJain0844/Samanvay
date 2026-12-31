export const MATERIAL_UNIT_OPTIONS = Object.freeze([
  { value: 'PCS', label: 'Pieces (PCS)' },
  { value: 'KG', label: 'Kilograms (KG)' },
  { value: 'G', label: 'Grams (G)' },
  { value: 'LTR', label: 'Litres (LTR)' },
  { value: 'ML', label: 'Millilitres (ML)' },
  { value: 'MTR', label: 'Metres (MTR)' },
  { value: 'SQM', label: 'Square metres (SQM)' },
  { value: 'CUM', label: 'Cubic metres (CUM)' },
  { value: 'BOX', label: 'Boxes (BOX)' },
  { value: 'SET', label: 'Sets (SET)' },
  { value: 'ROLL', label: 'Rolls (ROLL)' },
  { value: 'PACK', label: 'Packs (PACK)' },
]);

export const MATERIAL_CATEGORY_OPTIONS = Object.freeze([
  { value: 'raw_material', label: 'Raw Material' },
  { value: 'component', label: 'Component' },
  { value: 'packaging', label: 'Packaging' },
  { value: 'consumable', label: 'Consumable' },
  { value: 'chemical', label: 'Chemical' },
  { value: 'electrical', label: 'Electrical' },
  { value: 'fastener', label: 'Fastener' },
  { value: 'other', label: 'Other' },
]);

export const MATERIAL_STATUS_OPTIONS = Object.freeze([
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
]);

export const MATERIAL_SORT_OPTIONS = Object.freeze([
  { value: 'createdAt:desc', label: 'Newest First' },
  { value: 'materialName:asc', label: 'Material Name (A–Z)' },
  { value: 'materialName:desc', label: 'Material Name (Z–A)' },
  { value: 'materialCode:asc', label: 'Material Code (A–Z)' },
  { value: 'category:asc', label: 'Category (A–Z)' },
  { value: 'unitOfMeasurement:asc', label: 'Unit (A–Z)' },
]);

const CATEGORY_LABELS = Object.fromEntries(
  MATERIAL_CATEGORY_OPTIONS.map((opt) => [opt.value, opt.label])
);

const UNIT_LABELS = Object.fromEntries(
  MATERIAL_UNIT_OPTIONS.map((opt) => [opt.value, opt.label])
);

export function formatMaterialCategory(category) {
  if (!category) return '—';
  return CATEGORY_LABELS[category] || category.replace(/_/g, ' ');
}

export function formatUnitLabel(code) {
  if (!code) return '—';
  return UNIT_LABELS[code] || code;
}
