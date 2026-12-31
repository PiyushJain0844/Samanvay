export const DISPATCH_STATUS_OPTIONS = Object.freeze([
  { value: 'prepared', label: 'Prepared' },
  { value: 'in_transit', label: 'In Transit' },
  { value: 'delayed', label: 'Delayed' },
  { value: 'arrived_at_gate', label: 'Arrived at Gate' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
]);

export const DISPATCH_SORT_OPTIONS = Object.freeze([
  { value: 'createdAt:desc', label: 'Newest First' },
  { value: 'expectedArrivalDate:asc', label: 'Expected Arrival (Soonest)' },
  { value: 'dispatchDate:desc', label: 'Dispatch Date (Latest)' },
  { value: 'dispatchNumber:asc', label: 'Dispatch Number (A–Z)' },
  { value: 'dispatchStatus:asc', label: 'Status' },
]);
