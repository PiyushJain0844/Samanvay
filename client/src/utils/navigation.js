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
          'Role-scoped operational overview, KPIs, distribution charts, and recent activity feed.',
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
        allowedRoles: ['admin', 'purchase_manager', 'gate_staff', 'warehouse_staff', 'production_manager', 'plant_manager'],
        requiredPermissions: ['dispatches:read'],
      },
      {
        key: 'gate-arrivals',
        label: 'Gate Arrivals',
        path: '/gate-arrivals',
        icon: ShieldCheck,
        description:
          'Record physical vehicle arrivals, inward inspection verification, and warehouse forwarding.',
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
        allowedRoles: ['admin', 'purchase_manager', 'warehouse_staff', 'plant_manager'],
        requiredPermissions: ['goods_receipts:read'],
        children: [
          {
            key: 'goods-receipts-list',
            label: 'Receipts',
            path: '/goods-receipts',
          },
          {
            key: 'goods-receipts-quality',
            label: 'Quality Inspections',
            path: '/goods-receipts/quality',
          },
          {
            key: 'goods-receipts-discrepancies',
            label: 'Discrepancies',
            path: '/goods-receipts/discrepancies',
          },
        ],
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
          'Monitor on-hand, reserved, and available balances across warehouse locations with full ledger traceability.',
        allowedRoles: ['admin', 'purchase_manager', 'warehouse_staff', 'production_manager', 'plant_manager'],
        requiredPermissions: ['inventory:read'],
        children: [
          {
            key: 'inventory-balances',
            label: 'Stock Balances',
            path: '/inventory',
          },
          {
            key: 'inventory-ledger',
            label: 'Stock Ledger',
            path: '/inventory/ledger',
          },
          {
            key: 'inventory-locations',
            label: 'Locations',
            path: '/inventory/locations',
          },
          {
            key: 'inventory-reservations',
            label: 'Reservations',
            path: '/inventory/reservations',
          },
          {
            key: 'inventory-adjustments',
            label: 'Adjustments',
            path: '/inventory/adjustments',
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
        allowedRoles: ['admin', 'warehouse_staff', 'production_manager', 'plant_manager'],
        requiredPermissions: ['production:read'],
        children: [
          {
            key: 'production-requirements',
            label: 'Requirements',
            path: '/production',
          },
          {
            key: 'production-readiness',
            label: 'Readiness',
            path: '/production/readiness',
          },
          {
            key: 'production-shortages',
            label: 'Shortages',
            path: '/production/shortages',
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
          'Operational analytics and downloadable CSV, Excel, and PDF reports across all plant modules.',
        children: [
          {
            key: 'reports-analytics',
            label: 'Analytics',
            path: '/reports',
          },
          {
            key: 'reports-exports',
            label: 'Export Center',
            path: '/reports/exports',
          },
        ],
      },
      {
        key: 'notifications',
        label: 'Notifications',
        path: '/notifications',
        icon: Bell,
        description:
          'Role-scoped in-app alerts covering approvals, dispatches, arrivals, discrepancies, and shortages.',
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
