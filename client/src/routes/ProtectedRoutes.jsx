import { lazy } from 'react';
import { Route, Navigate } from 'react-router-dom';
import { MainLayout } from '../layouts/MainLayout.jsx';
import { ProtectedRouteGuard } from './ProtectedRouteGuard.jsx';
import { ALL_NAV_ITEMS } from '../utils/navigation.js';

function lazyPage(loader, exportName) {
  return lazy(() => loader().then((m) => ({ default: m[exportName] })));
}

const DashboardPage = lazyPage(() => import('../pages/DashboardPage.jsx'), 'DashboardPage');
const SuppliersPage = lazyPage(() => import('../pages/suppliers/SuppliersPage.jsx'), 'SuppliersPage');
const MaterialsPage = lazyPage(() => import('../pages/materials/MaterialsPage.jsx'), 'MaterialsPage');
const MaterialDetailPage = lazyPage(
  () => import('../pages/materials/MaterialDetailPage.jsx'),
  'MaterialDetailPage'
);
const PurchaseOrdersPage = lazyPage(
  () => import('../pages/purchaseOrders/PurchaseOrdersPage.jsx'),
  'PurchaseOrdersPage'
);
const CreatePurchaseOrderPage = lazyPage(
  () => import('../pages/purchaseOrders/CreatePurchaseOrderPage.jsx'),
  'CreatePurchaseOrderPage'
);
const PurchaseOrderDetailPage = lazyPage(
  () => import('../pages/purchaseOrders/PurchaseOrderDetailPage.jsx'),
  'PurchaseOrderDetailPage'
);
const DispatchesPage = lazyPage(
  () => import('../pages/dispatches/DispatchesPage.jsx'),
  'DispatchesPage'
);
const CreateDispatchPage = lazyPage(
  () => import('../pages/dispatches/CreateDispatchPage.jsx'),
  'CreateDispatchPage'
);
const DispatchDetailPage = lazyPage(
  () => import('../pages/dispatches/DispatchDetailPage.jsx'),
  'DispatchDetailPage'
);
const GateArrivalsPage = lazyPage(
  () => import('../pages/gateArrivals/GateArrivalsPage.jsx'),
  'GateArrivalsPage'
);
const GateArrivalDetailPage = lazyPage(
  () => import('../pages/gateArrivals/GateArrivalDetailPage.jsx'),
  'GateArrivalDetailPage'
);
const GoodsReceiptsPage = lazyPage(
  () => import('../pages/goodsReceipts/GoodsReceiptsPage.jsx'),
  'GoodsReceiptsPage'
);
const CreateGoodsReceiptPage = lazyPage(
  () => import('../pages/goodsReceipts/CreateGoodsReceiptPage.jsx'),
  'CreateGoodsReceiptPage'
);
const GoodsReceiptDetailPage = lazyPage(
  () => import('../pages/goodsReceipts/GoodsReceiptDetailPage.jsx'),
  'GoodsReceiptDetailPage'
);
const QualityInspectionsPage = lazyPage(
  () => import('../pages/goodsReceipts/QualityInspectionsPage.jsx'),
  'QualityInspectionsPage'
);
const DiscrepanciesPage = lazyPage(
  () => import('../pages/goodsReceipts/DiscrepanciesPage.jsx'),
  'DiscrepanciesPage'
);
const InventoryPage = lazyPage(() => import('../pages/inventory/InventoryPage.jsx'), 'InventoryPage');
const StockLedgerPage = lazyPage(
  () => import('../pages/inventory/StockLedgerPage.jsx'),
  'StockLedgerPage'
);
const InventoryAdjustmentsPage = lazyPage(
  () => import('../pages/inventory/InventoryAdjustmentsPage.jsx'),
  'InventoryAdjustmentsPage'
);
const InventoryLocationsPage = lazyPage(
  () => import('../pages/inventory/InventoryLocationsPage.jsx'),
  'InventoryLocationsPage'
);
const ReservationsPage = lazyPage(
  () => import('../pages/inventory/ReservationsPage.jsx'),
  'ReservationsPage'
);
const ProductionRequirementsPage = lazyPage(
  () => import('../pages/production/ProductionRequirementsPage.jsx'),
  'ProductionRequirementsPage'
);
const CreateProductionRequirementPage = lazyPage(
  () => import('../pages/production/CreateProductionRequirementPage.jsx'),
  'CreateProductionRequirementPage'
);
const ProductionRequirementDetailPage = lazyPage(
  () => import('../pages/production/ProductionRequirementDetailPage.jsx'),
  'ProductionRequirementDetailPage'
);
const ProductionReadinessPage = lazyPage(
  () => import('../pages/production/ProductionReadinessPage.jsx'),
  'ProductionReadinessPage'
);
const ShortagesPage = lazyPage(
  () => import('../pages/production/ShortagesPage.jsx'),
  'ShortagesPage'
);
const ShortageDetailPage = lazyPage(
  () => import('../pages/production/ShortageDetailPage.jsx'),
  'ShortageDetailPage'
);
const AnalyticsPage = lazyPage(() => import('../pages/analytics/AnalyticsPage.jsx'), 'AnalyticsPage');
const ReportsExportPage = lazyPage(
  () => import('../pages/analytics/ReportsExportPage.jsx'),
  'ReportsExportPage'
);
const NotificationsPage = lazyPage(
  () => import('../pages/notifications/NotificationsPage.jsx'),
  'NotificationsPage'
);
const AuditLogsPage = lazyPage(() => import('../pages/audit/AuditLogsPage.jsx'), 'AuditLogsPage');
const UsersPage = lazyPage(() => import('../pages/users/UsersPage.jsx'), 'UsersPage');
const SettingsPage = lazyPage(() => import('../pages/settings/SettingsPage.jsx'), 'SettingsPage');
const AccountPage = lazyPage(() => import('../pages/AccountPage.jsx'), 'AccountPage');
const NotFoundPage = lazyPage(() => import('../pages/NotFoundPage.jsx'), 'NotFoundPage');

const moduleByKey = Object.fromEntries(ALL_NAV_ITEMS.map((item) => [item.key, item]));

export function renderProtectedRoutes() {
  return (
    <Route element={<ProtectedRouteGuard />}>
      <Route element={<MainLayout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/account" element={<AccountPage />} />

        {/* Master Data */}
        <Route element={<ProtectedRouteGuard allowedRoles={moduleByKey.suppliers.allowedRoles} />}>
          <Route path="/suppliers" element={<SuppliersPage />} />
        </Route>
        <Route element={<ProtectedRouteGuard allowedRoles={moduleByKey.materials.allowedRoles} />}>
          <Route path="/materials" element={<MaterialsPage />} />
          <Route path="/materials/:id" element={<MaterialDetailPage />} />
        </Route>

        {/* Inbound Material Flow */}
        <Route
          element={
            <ProtectedRouteGuard allowedRoles={moduleByKey['purchase-orders'].allowedRoles} />
          }
        >
          <Route path="/purchase-orders" element={<PurchaseOrdersPage />} />
          <Route element={<ProtectedRouteGuard allowedRoles={['admin', 'purchase_manager']} />}>
            <Route path="/purchase-orders/new" element={<CreatePurchaseOrderPage />} />
          </Route>
          <Route path="/purchase-orders/:id" element={<PurchaseOrderDetailPage />} />
        </Route>
        <Route element={<ProtectedRouteGuard allowedRoles={moduleByKey.dispatches.allowedRoles} />}>
          <Route path="/dispatches" element={<DispatchesPage />} />
          <Route element={<ProtectedRouteGuard allowedRoles={['admin', 'purchase_manager']} />}>
            <Route path="/dispatches/new" element={<CreateDispatchPage />} />
          </Route>
          <Route path="/dispatches/:id" element={<DispatchDetailPage />} />
        </Route>
        <Route
          element={<ProtectedRouteGuard allowedRoles={moduleByKey['gate-arrivals'].allowedRoles} />}
        >
          <Route path="/gate-arrivals" element={<GateArrivalsPage />} />
          <Route path="/gate-arrivals/:id" element={<GateArrivalDetailPage />} />
        </Route>
        <Route
          element={<ProtectedRouteGuard allowedRoles={moduleByKey['goods-receipts'].allowedRoles} />}
        >
          <Route path="/goods-receipts" element={<GoodsReceiptsPage />} />
          <Route path="/goods-receipts/quality" element={<QualityInspectionsPage />} />
          <Route path="/goods-receipts/discrepancies" element={<DiscrepanciesPage />} />
          <Route element={<ProtectedRouteGuard allowedRoles={['admin', 'warehouse_staff']} />}>
            <Route path="/goods-receipts/new" element={<CreateGoodsReceiptPage />} />
          </Route>
          <Route path="/goods-receipts/:id" element={<GoodsReceiptDetailPage />} />
        </Route>

        {/* Inventory with nested sub-routes */}
        <Route element={<ProtectedRouteGuard allowedRoles={moduleByKey.inventory.allowedRoles} />}>
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/inventory/ledger" element={<StockLedgerPage />} />
          <Route path="/inventory/locations" element={<InventoryLocationsPage />} />
          <Route path="/inventory/reservations" element={<ReservationsPage />} />
          <Route path="/inventory/adjustments" element={<InventoryAdjustmentsPage />} />
        </Route>

        {/* Production with nested sub-routes */}
        <Route element={<ProtectedRouteGuard allowedRoles={moduleByKey.production.allowedRoles} />}>
          <Route path="/production" element={<ProductionRequirementsPage />} />
          <Route element={<ProtectedRouteGuard allowedRoles={['admin', 'production_manager']} />}>
            <Route path="/production/new" element={<CreateProductionRequirementPage />} />
          </Route>
          <Route path="/production/readiness" element={<ProductionReadinessPage />} />
          <Route path="/production/shortages" element={<ShortagesPage />} />
          <Route path="/production/shortages/:id" element={<ShortageDetailPage />} />
          <Route path="/production/:id" element={<ProductionRequirementDetailPage />} />
          <Route
            path="/production-readiness"
            element={<Navigate to="/production/readiness" replace />}
          />
        </Route>

        {/* Analytics & Alerts */}
        <Route path="/reports" element={<AnalyticsPage />} />
        <Route path="/reports/exports" element={<ReportsExportPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />

        {/* Administrative route group */}
        <Route element={<ProtectedRouteGuard allowedRoles={['admin', 'plant_manager']} />}>
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/audit-logs" element={<AuditLogsPage />} />
        </Route>
        <Route element={<ProtectedRouteGuard allowedRoles={['admin']} />}>
          <Route path="/users" element={<UsersPage />} />
        </Route>

        {/* 404 fallback */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Route>
  );
}
