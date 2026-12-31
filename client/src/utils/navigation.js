import {
  LayoutDashboard,
  Building2,
  Package,
  FileText,
  Truck,
  ShieldCheck,
  ClipboardCheck,
  Boxes,
  Gauge,
  BarChart3,
  Users,
  Settings,
} from 'lucide-react';

export const NAVIGATION_GROUPS = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      {
        key: 'overview',
        label: 'Overview',
        path: '/',
        icon: LayoutDashboard,
        description:
          'Unified operational status, material flow stages, and platform foundation preview.',
        plannedStage: 'Operational widgets activate as modules are implemented (Prompts 06+).',
      },
    ],
  },
  {
    id: 'masters',
    label: 'Master Data',
    items: [
      {
        key: 'suppliers',
        label: 'Suppliers',
        path: '/suppliers',
        icon: Building2,
        description:
          'Manage verified vendor records, lead times, contacts, and active procurement eligibility.',
        plannedStage: 'Planned with Master Data module.',
      },
      {
        key: 'materials',
        label: 'Materials',
        path: '/materials',
        icon: Package,
        description:
          'Standardise raw materials, components, SKUs, units of measure, and reorder thresholds.',
        plannedStage: 'Planned with Master Data module.',
      },
    ],
  },
  {
    id: 'inbound',
    label: 'Inbound Material Flow',
    items: [
      {
        key: 'purchase-orders',
        label: 'Purchase Orders',
        path: '/purchase-orders',
        icon: FileText,
        description:
          'Issue and track procurement commitments without prematurely increasing available inventory.',
        plannedStage: 'Planned with Procurement module.',
      },
      {
        key: 'dispatches',
        label: 'Dispatches',
        path: '/dispatches',
        icon: Truck,
        description:
          'Track supplier shipments, transporter details, vehicle numbers, and expected arrival dates.',
        plannedStage: 'Planned with Inbound Tracking module.',
      },
      {
        key: 'gate-arrivals',
        label: 'Gate Arrivals',
        path: '/gate-arrivals',
        icon: ShieldCheck,
        description:
          'Record physical vehicle arrivals, security seal verification, dock assignments, and exits.',
        plannedStage: 'Planned with Gate Security module.',
      },
      {
        key: 'goods-receipts',
        label: 'Goods Receipts',
        path: '/goods-receipts',
        icon: ClipboardCheck,
        description:
          'Verify unloaded quantities, isolate damaged or rejected goods, and post accepted stock once.',
        plannedStage: 'Planned with Warehouse Verification module.',
      },
    ],
  },
  {
    id: 'operations',
    label: 'Inventory & Production',
    items: [
      {
        key: 'inventory',
        label: 'Inventory',
        path: '/inventory',
        icon: Boxes,
        description:
          'Monitor on-hand, reserved, available, quarantined, and rejected balances with full ledger traceability.',
        plannedStage: 'Planned with Inventory & Ledger module.',
      },
      {
        key: 'production-readiness',
        label: 'Production Readiness',
        path: '/production-readiness',
        icon: Gauge,
        description:
          'Evaluate manufacturing requirements strictly against verified unreserved stock and manage shortages.',
        plannedStage: 'Planned with Production Readiness module.',
      },
    ],
  },
  {
    id: 'governance',
    label: 'Analytics & Admin',
    items: [
      {
        key: 'reports',
        label: 'Reports',
        path: '/reports',
        icon: BarChart3,
        description:
          'Operational reports for PO fulfillment, supplier performance, gate turnaround, and discrepancies.',
        plannedStage: 'Planned with Reporting module.',
      },
      {
        key: 'users',
        label: 'User Management',
        path: '/users',
        icon: Users,
        description:
          'Administer internal user accounts, role assignments, and account lockout recovery.',
        plannedStage: 'Planned with Authentication & RBAC module.',
      },
      {
        key: 'settings',
        label: 'Settings',
        path: '/settings',
        icon: Settings,
        description:
          'Configure plant defaults, document numbering prefixes, approval thresholds, and policies.',
        plannedStage: 'Planned with Settings module.',
      },
    ],
  },
];

export const ALL_NAV_ITEMS = NAVIGATION_GROUPS.flatMap((group) =>
  group.items.map((item) => ({ ...item, groupLabel: group.label }))
);

export function findNavItemByPath(pathname) {
  if (pathname === '/') {
    return ALL_NAV_ITEMS.find((item) => item.path === '/');
  }
  return ALL_NAV_ITEMS.find((item) => item.path !== '/' && pathname.startsWith(item.path)) || null;
}
