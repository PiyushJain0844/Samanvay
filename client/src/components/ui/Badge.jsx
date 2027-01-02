import { cn } from '../../utils/cn.js';

const VARIANT_CLASSES = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-300/70',
  info: 'bg-blue-50 text-blue-700 ring-blue-200',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200',
  danger: 'bg-rose-50 text-rose-700 ring-rose-200',
};

const DOT_CLASSES = {
  neutral: 'bg-slate-500',
  info: 'bg-blue-600',
  success: 'bg-emerald-600',
  warning: 'bg-amber-500',
  danger: 'bg-rose-600',
};

const STATUS_MAP = {
  DRAFT: { label: 'Draft', variant: 'neutral' },
  INACTIVE: { label: 'Inactive', variant: 'neutral' },
  CLOSED: { label: 'Closed', variant: 'neutral' },
  CANCELLED: { label: 'Cancelled', variant: 'neutral' },
  NOT_EVALUATED: { label: 'Not Evaluated', variant: 'neutral' },

  ISSUED: { label: 'Issued', variant: 'info' },
  SCHEDULED: { label: 'Scheduled', variant: 'info' },
  RESERVED: { label: 'Reserved', variant: 'info' },
  PARTIALLY_CONSUMED: { label: 'Partially Consumed', variant: 'warning' },
  FULLY_CONSUMED: { label: 'Fully Consumed', variant: 'success' },
  PARTIALLY_RELEASED: { label: 'Partially Released', variant: 'warning' },
  RELEASED: { label: 'Released', variant: 'neutral' },
  IN_PRODUCTION: { label: 'In Production', variant: 'info' },
  PREPARED: { label: 'Prepared', variant: 'info' },
  DELAYED: { label: 'Delayed', variant: 'danger' },
  DISCREPANCY_FOUND: { label: 'Discrepancy Found', variant: 'danger' },
  FORWARDED_TO_WAREHOUSE: { label: 'Forwarded to Warehouse', variant: 'success' },
  SENT_TO_WAREHOUSE: { label: 'Sent to Warehouse', variant: 'success' },
  VERIFICATION_PENDING: { label: 'Verification Pending', variant: 'warning' },
  VERIFICATION_COMPLETED: { label: 'Verification Completed', variant: 'success' },
  REJECTED_AT_GATE: { label: 'Rejected at Gate', variant: 'danger' },
  ARRIVED_AT_GATE: { label: 'Arrived at Gate', variant: 'info' },
  ARRIVED: { label: 'Arrived', variant: 'info' },

  PENDING: { label: 'Pending', variant: 'warning' },
  PENDING_APPROVAL: { label: 'Pending Approval', variant: 'warning' },
  IN_TRANSIT: { label: 'In Transit', variant: 'warning' },
  UNDER_INSPECTION: { label: 'Under Inspection', variant: 'warning' },
  UNDER_VERIFICATION: { label: 'Under Verification', variant: 'warning' },
  PARTIALLY_READY: { label: 'Partially Ready', variant: 'warning' },
  PARTIALLY_DISPATCHED: { label: 'Dispatch in Progress', variant: 'warning' },
  DISPATCHED: { label: 'Dispatched', variant: 'info' },
  PARTIALLY_RECEIVED: { label: 'Partially Received', variant: 'warning' },
  RECEIVED: { label: 'Received', variant: 'success' },
  SHORT: { label: 'Short', variant: 'warning' },
  EXCESS: { label: 'Excess', variant: 'warning' },
  OPEN: { label: 'Open', variant: 'warning' },
  UNDER_REVIEW: { label: 'Under Review', variant: 'warning' },
  AWAITING_SUPPLIER_RESPONSE: { label: 'Awaiting Supplier', variant: 'warning' },
  PARTIALLY_PASSED: { label: 'Partially Passed', variant: 'warning' },
  PASSED: { label: 'Passed', variant: 'success' },
  FAILED: { label: 'Failed', variant: 'danger' },
  LOW: { label: 'Low', variant: 'neutral' },
  MEDIUM: { label: 'Medium', variant: 'warning' },
  HIGH: { label: 'High', variant: 'danger' },
  URGENT: { label: 'Urgent', variant: 'danger' },
  SUBMITTED: { label: 'Submitted', variant: 'warning' },
  MATERIAL_PENDING: { label: 'Material Pending', variant: 'warning' },
  READY_FOR_PRODUCTION: { label: 'Ready for Production', variant: 'success' },
  PROCUREMENT_INITIATED: { label: 'Procurement Initiated', variant: 'info' },
  PARTIALLY_RESOLVED: { label: 'Partially Resolved', variant: 'warning' },
  DEGRADED: { label: 'Degraded', variant: 'warning' },

  ACTIVE: { label: 'Active', variant: 'success' },
  APPROVED: { label: 'Approved', variant: 'success' },
  VERIFIED: { label: 'Verified', variant: 'success' },
  POSTED: { label: 'Posted', variant: 'success' },
  ACCEPTED: { label: 'Accepted', variant: 'success' },
  READY: { label: 'Ready', variant: 'success' },
  COMPLETED: { label: 'Completed', variant: 'success' },
  CONNECTED: { label: 'Connected', variant: 'success' },
  RESOLVED: { label: 'Resolved', variant: 'success' },

  NOT_READY: { label: 'Not Ready', variant: 'danger' },
  REJECTED: { label: 'Rejected', variant: 'danger' },
  DAMAGED: { label: 'Damaged', variant: 'danger' },
  QUALITY_REJECTED: { label: 'Quality Rejected', variant: 'danger' },
  CRITICAL: { label: 'Critical', variant: 'danger' },
  BLOCKED: { label: 'Blocked', variant: 'danger' },
  LOCKED: { label: 'Locked', variant: 'danger' },
  DISCONNECTED: { label: 'Disconnected', variant: 'danger' },

  ADMIN: { label: 'Admin', variant: 'danger' },
  PURCHASE_MANAGER: { label: 'Purchase Manager', variant: 'info' },
  GATE_STAFF: { label: 'Gate Staff', variant: 'warning' },
  WAREHOUSE_STAFF: { label: 'Warehouse Staff', variant: 'success' },
  PRODUCTION_MANAGER: { label: 'Production Manager', variant: 'info' },
  PLANT_MANAGER: { label: 'Plant Manager', variant: 'neutral' },
};

export function StatusBadge({ status, variant, label, dot = true, className }) {
  const mapped = status ? STATUS_MAP[String(status).toUpperCase()] : null;
  const resolvedVariant = variant || mapped?.variant || 'neutral';
  const resolvedLabel = label || mapped?.label || status || 'Unknown';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset whitespace-nowrap',
        VARIANT_CLASSES[resolvedVariant] || VARIANT_CLASSES.neutral,
        className
      )}
    >
      {dot && (
        <span
          className={cn('h-1.5 w-1.5 rounded-full shrink-0', DOT_CLASSES[resolvedVariant])}
          aria-hidden="true"
        />
      )}
      {resolvedLabel}
    </span>
  );
}
