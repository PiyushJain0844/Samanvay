import { Route, Navigate } from 'react-router-dom';
import { MainLayout } from '../layouts/MainLayout.jsx';
import { DashboardPage } from '../pages/DashboardPage.jsx';
import { SuppliersPage } from '../pages/suppliers/SuppliersPage.jsx';
import { MaterialsPage } from '../pages/materials/MaterialsPage.jsx';
import { MaterialDetailPage } from '../pages/materials/MaterialDetailPage.jsx';
import { PurchaseOrdersPage } from '../pages/purchaseOrders/PurchaseOrdersPage.jsx';
import { CreatePurchaseOrderPage } from '../pages/purchaseOrders/CreatePurchaseOrderPage.jsx';
import { PurchaseOrderDetailPage } from '../pages/purchaseOrders/PurchaseOrderDetailPage.jsx';
import { DispatchesPage } from '../pages/dispatches/DispatchesPage.jsx';
import { CreateDispatchPage } from '../pages/dispatches/CreateDispatchPage.jsx';
import { DispatchDetailPage } from '../pages/dispatches/DispatchDetailPage.jsx';
import { GateArrivalsPage } from '../pages/gateArrivals/GateArrivalsPage.jsx';
import { GateArrivalDetailPage } from '../pages/gateArrivals/GateArrivalDetailPage.jsx';
import { GoodsReceiptsPage } from '../pages/goodsReceipts/GoodsReceiptsPage.jsx';
import { CreateGoodsReceiptPage } from '../pages/goodsReceipts/CreateGoodsReceiptPage.jsx';
import { GoodsReceiptDetailPage } from '../pages/goodsReceipts/GoodsReceiptDetailPage.jsx';
import { QualityInspectionsPage } from '../pages/goodsReceipts/QualityInspectionsPage.jsx';
import { DiscrepanciesPage } from '../pages/goodsReceipts/DiscrepanciesPage.jsx';
import { InventoryPage } from '../pages/inventory/InventoryPage.jsx';
import { StockLedgerPage } from '../pages/inventory/StockLedgerPage.jsx';
import { InventoryAdjustmentsPage } from '../pages/inventory/InventoryAdjustmentsPage.jsx';
import { InventoryLocationsPage } from '../pages/inventory/InventoryLocationsPage.jsx';
import { ReservationsPage } from '../pages/inventory/ReservationsPage.jsx';
import { ProductionRequirementsPage } from '../pages/production/ProductionRequirementsPage.jsx';
import { CreateProductionRequirementPage } from '../pages/production/CreateProductionRequirementPage.jsx';
import { ProductionRequirementDetailPage } from '../pages/production/ProductionRequirementDetailPage.jsx';
import { ProductionReadinessPage } from '../pages/production/ProductionReadinessPage.jsx';
import { ShortagesPage } from '../pages/production/ShortagesPage.jsx';
import { ShortageDetailPage } from '../pages/production/ShortageDetailPage.jsx';
import { AnalyticsPage } from '../pages/analytics/AnalyticsPage.jsx';
import { ReportsExportPage } from '../pages/analytics/ReportsExportPage.jsx';
import { NotificationsPage } from '../pages/notifications/NotificationsPage.jsx';
import { ModulePlaceholderPage } from '../pages/ModulePlaceholderPage.jsx';
import { AccountPage } from '../pages/AccountPage.jsx';
import { NotFoundPage } from '../pages/NotFoundPage.jsx';
import { ProtectedRouteGuard } from './ProtectedRouteGuard.jsx';
import { ALL_NAV_ITEMS } from '../utils/navigation.js';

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
          <Route
            path="/settings"
            element={<ModulePlaceholderPage item={moduleByKey.settings} />}
          />
          <Route
            path="/audit-logs"
            element={<ModulePlaceholderPage item={moduleByKey['audit-logs']} />}
          />
        </Route>
        <Route element={<ProtectedRouteGuard allowedRoles={['admin']} />}>
          <Route
            path="/users"
            element={<ModulePlaceholderPage item={moduleByKey.users} />}
          />
        </Route>

        {/* 404 fallback */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Route>
  );
}
