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
  Bell,
  Users,
  History,
  Settings,
} from 'lucide-react';

export const PUBLIC_ROUTES = Object.freeze({
  LOGIN: '/login',
  FORGOT_PASSWORD: '/forgot-password',
});

export const NAVIGATION_GROUPS = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      {
        key: 'dashboard',
        label: 'Dashboard',
        path: '/dashboard',
        icon: LayoutDashboard,
        description:
          'Unified operational overview, core material tracking flow, and platform foundation preview.',
        plannedStage: 'Live operational KPIs activate as backend modules connect.',
        actionLabel: 'Quick Action',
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
        actionLabel: 'Add Supplier',
        allowedRoles: ['admin', 'purchase_manager', 'gate_staff', 'warehouse_staff', 'plant_manager'],
        requiredPermissions: ['suppliers:read'],
      },
      {
        key: 'materials',
        label: 'Materials',
        path: '/materials',
        icon: Package,
        description:
          'Standardise raw materials, components, SKUs, units of measure, and reorder thresholds.',
        plannedStage: 'Planned with Master Data module.',
        actionLabel: 'Add Material',
        allowedRoles: ['admin', 'purchase_manager', 'gate_staff', 'warehouse_staff', 'production_manager', 'plant_manager'],
        requiredPermissions: ['materials:read'],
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
        actionLabel: 'Create PO',
        allowedRoles: ['admin', 'purchase_manager', 'gate_staff', 'warehouse_staff', 'production_manager', 'plant_manager'],
        requiredPermissions: ['purchase_orders:read'],
      },
      {
        key: 'dispatches',
        label: 'Dispatches',
        path: '/dispatches',
        icon: Truck,
        description:
          'Track supplier shipments, transporter details, vehicle numbers, and expected arrival dates.',
        plannedStage: 'Planned with Inbound Tracking module.',
        actionLabel: 'Record Dispatch',
        allowedRoles: ['admin', 'purchase_manager', 'gate_staff', 'warehouse_staff', 'production_manager', 'plant_manager'],
        requiredPermissions: ['dispatches:read'],
      },
      {
        key: 'gate-arrivals',
        label: 'Gate Arrivals',
        path: '/gate-arrivals',
        icon: ShieldCheck,
        description:
          'Record physical vehicle arrivals, security seal verification, dock assignments, and exits.',
        plannedStage: 'Planned with Gate Security module.',
        actionLabel: 'Log Gate Entry',
        allowedRoles: ['admin', 'purchase_manager', 'gate_staff', 'warehouse_staff', 'plant_manager'],
        requiredPermissions: ['gate_arrivals:read'],
      },
      {
        key: 'goods-receipts',
        label: 'Goods Receipts',
        path: '/goods-receipts',
        icon: ClipboardCheck,
        description:
          'Verify unloaded quantities, isolate damaged or rejected goods, and post accepted stock once.',
        plannedStage: 'Planned with Warehouse Verification module.',
        actionLabel: 'Create GRN',
        allowedRoles: ['admin', 'purchase_manager', 'warehouse_staff', 'plant_manager'],
        requiredPermissions: ['goods_receipts:read'],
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
        actionLabel: 'Request Adjustment',
        allowedRoles: ['admin', 'purchase_manager', 'warehouse_staff', 'production_manager', 'plant_manager'],
        requiredPermissions: ['inventory:read'],
        children: [
          {
            key: 'inventory-balances',
            label: 'Stock Balances',
            path: '/inventory',
            description:
              'Current verified stock balances broken down by on-hand, reserved, available, quarantine, and rejected buckets.',
          },
          {
            key: 'inventory-ledger',
            label: 'Stock Ledger',
            path: '/inventory/ledger',
            description:
              'Append-only chronological ledger tracing every stock increase, decrease, reservation, and adjustment.',
          },
          {
            key: 'inventory-adjustments',
            label: 'Adjustments',
            path: '/inventory/adjustments',
            description:
              'Controlled manual stock adjustment requests requiring approval before modifying balances.',
          },
        ],
      },
      {
        key: 'production',
        label: 'Production',
        path: '/production',
        icon: Gauge,
        description:
          'Manage manufacturing requirements, calculate readiness from verified stock, and track material shortages.',
        plannedStage: 'Planned with Production Readiness module.',
        actionLabel: 'New Requirement',
        allowedRoles: ['admin', 'warehouse_staff', 'production_manager', 'plant_manager'],
        requiredPermissions: ['production:read'],
        children: [
          {
            key: 'production-requirements',
            label: 'Requirements',
            path: '/production',
            description:
              'Planned manufacturing batches and required bill-of-materials quantities awaiting readiness verification.',
          },
          {
            key: 'production-readiness',
            label: 'Readiness',
            path: '/production/readiness',
            description:
              'Evaluate material sufficiency strictly against freely available verified stock, excluding incoming pipeline.',
          },
          {
            key: 'production-shortages',
            label: 'Shortages',
            path: '/production/shortages',
            description:
              'Actionable material shortfalls linked to procurement purchase orders and escalation statuses.',
          },
        ],
      },
    ],
  },
  {
    id: 'insights',
    label: 'Analytics & Alerts',
    items: [
      {
        key: 'reports',
        label: 'Reports',
        path: '/reports',
        icon: BarChart3,
        description:
          'Operational reports for PO fulfillment, supplier performance, gate turnaround, and discrepancies.',
        plannedStage: 'Planned with Reporting module.',
        actionLabel: 'Export Report',
      },
      {
        key: 'notifications',
        label: 'Notifications',
        path: '/notifications',
        icon: Bell,
        description:
          'Role-scoped in-app alerts covering approvals, dispatches, arrivals, discrepancies, and shortages.',
        plannedStage: 'Planned with Notifications module.',
        actionLabel: 'Mark All Read',
      },
    ],
  },
  {
    id: 'admin',
    label: 'Administration',
    items: [
      {
        key: 'users',
        label: 'User Management',
        path: '/users',
        icon: Users,
        isAdmin: true,
        allowedRoles: ['admin'],
        requiredPermissions: ['users:manage'],
        description:
          'Administer internal user accounts, role assignments, password resets, and account lockout recovery.',
        plannedStage: 'Planned with Authentication & RBAC module.',
        actionLabel: 'Add User',
      },
      {
        key: 'audit-logs',
        label: 'Audit Logs',
        path: '/audit-logs',
        icon: History,
        isAdmin: true,
        allowedRoles: ['admin', 'plant_manager'],
        requiredPermissions: ['audit_logs:read'],
        description:
          'Read-only immutable trail of critical business operations, approvals, inventory changes, and security events.',
        plannedStage: 'Planned with Audit Logging module.',
        actionLabel: 'Export Audit Log',
      },
      {
        key: 'settings',
        label: 'Settings',
        path: '/settings',
        icon: Settings,
        allowedRoles: ['admin', 'plant_manager'],
        requiredPermissions: ['settings:read'],
        description:
          'Configure plant defaults, document numbering prefixes, approval thresholds, and operational policies.',
        plannedStage: 'Planned with Settings module.',
        actionLabel: 'Save Settings',
      },
    ],
  },
];

export const ALL_NAV_ITEMS = NAVIGATION_GROUPS.flatMap((group) =>
  group.items.map((item) => ({ ...item, groupLabel: group.label }))
);

export function findRouteMetaByPath(pathname) {
  const normalized = pathname !== '/' && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

  for (const item of ALL_NAV_ITEMS) {
    if (normalized === item.path) {
      return { item, groupLabel: item.groupLabel, child: item.children?.[0] || null };
    }
    if (item.children) {
      const matchedChild = item.children.find(
        (child) => child.path !== item.path && normalized === child.path
      );
      if (matchedChild) {
        return { item, groupLabel: item.groupLabel, child: matchedChild };
      }
    }
    if (item.path !== '/dashboard' && normalized.startsWith(`${item.path}/`)) {
      return { item, groupLabel: item.groupLabel, child: null };
    }
  }

  return null;
}
