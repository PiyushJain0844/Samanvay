export const PO_STATUS_OPTIONS = Object.freeze([
  { value: 'draft', label: 'Draft' },
  { value: 'pending_approval', label: 'Pending Approval' },
  { value: 'approved', label: 'Approved' },
  { value: 'partially_dispatched', label: 'Dispatch in Progress' },
  { value: 'dispatched', label: 'Dispatched' },
  { value: 'partially_received', label: 'Partially Received' },
  { value: 'received', label: 'Received' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
]);

export const PO_LIFECYCLE_STEPS = Object.freeze([
  { key: 'draft', label: 'Draft' },
  { key: 'pending_approval', label: 'Pending Approval' },
  { key: 'approved', label: 'Approved' },
  { key: 'partially_dispatched', label: 'Dispatch in Progress' },
  { key: 'dispatched', label: 'Dispatched' },
  { key: 'partially_received', label: 'Partially Received' },
  { key: 'received', label: 'Received' },
]);

export const PO_SORT_OPTIONS = Object.freeze([
  { value: 'createdAt:desc', label: 'Newest First' },
  { value: 'orderDate:desc', label: 'Order Date (Latest)' },
  { value: 'expectedDeliveryDate:asc', label: 'Expected Delivery (Soonest)' },
  { value: 'poNumber:asc', label: 'PO Number (A–Z)' },
  { value: 'status:asc', label: 'Status' },
]);

export function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Preview calculation for UX only. Backend recalculates and validates authoritatively.
 */
export function computePreviewTotals(items = []) {
  const computedLines = items.map((item) => {
    const qty = Number(item.orderedQuantity) || 0;
    const price = Number(item.unitPrice) || 0;
    const tax = Number(item.taxPercentage) || 0;
    const lineSubtotal = roundMoney(qty * price);
    const lineTaxAmount = roundMoney((lineSubtotal * tax) / 100);
    const lineTotal = roundMoney(lineSubtotal + lineTaxAmount);
    return { lineSubtotal, lineTaxAmount, lineTotal };
  });

  const subtotal = roundMoney(computedLines.reduce((acc, row) => acc + row.lineSubtotal, 0));
  const taxAmount = roundMoney(computedLines.reduce((acc, row) => acc + row.lineTaxAmount, 0));
  const totalAmount = roundMoney(subtotal + taxAmount);

  return { lines: computedLines, subtotal, taxAmount, totalAmount };
}

export function formatCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
