import { Route, Navigate } from 'react-router-dom';
import { MainLayout } from '../layouts/MainLayout.jsx';
import { OverviewPage } from '../pages/OverviewPage.jsx';
import { ModulePlaceholderPage } from '../pages/ModulePlaceholderPage.jsx';
import { NotFoundPage } from '../pages/NotFoundPage.jsx';
import { ProtectedRouteGuard } from './ProtectedRouteGuard.jsx';
import { ALL_NAV_ITEMS } from '../utils/navigation.js';

const moduleByKey = Object.fromEntries(ALL_NAV_ITEMS.map((item) => [item.key, item]));

export function renderProtectedRoutes() {
  return (
    <Route element={<ProtectedRouteGuard />}>
      <Route element={<MainLayout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<OverviewPage />} />

        {/* Master Data */}
        <Route
          path="/suppliers"
          element={<ModulePlaceholderPage item={moduleByKey.suppliers} />}
        />
        <Route
          path="/materials"
          element={<ModulePlaceholderPage item={moduleByKey.materials} />}
        />

        {/* Inbound Material Flow */}
        <Route
          path="/purchase-orders"
          element={<ModulePlaceholderPage item={moduleByKey['purchase-orders']} />}
        />
        <Route
          path="/dispatches"
          element={<ModulePlaceholderPage item={moduleByKey.dispatches} />}
        />
        <Route
          path="/gate-arrivals"
          element={<ModulePlaceholderPage item={moduleByKey['gate-arrivals']} />}
        />
        <Route
          path="/goods-receipts"
          element={<ModulePlaceholderPage item={moduleByKey['goods-receipts']} />}
        />

        {/* Inventory with nested sub-routes */}
        <Route
          path="/inventory"
          element={<ModulePlaceholderPage item={moduleByKey.inventory} />}
        >
          <Route index element={null} />
          <Route path="ledger" element={null} />
          <Route path="adjustments" element={null} />
        </Route>

        {/* Production with nested sub-routes */}
        <Route
          path="/production"
          element={<ModulePlaceholderPage item={moduleByKey.production} />}
        >
          <Route index element={null} />
          <Route path="readiness" element={null} />
          <Route path="shortages" element={null} />
        </Route>
        <Route
          path="/production-readiness"
          element={<Navigate to="/production/readiness" replace />}
        />

        {/* Analytics & Alerts */}
        <Route
          path="/reports"
          element={<ModulePlaceholderPage item={moduleByKey.reports} />}
        />
        <Route
          path="/notifications"
          element={<ModulePlaceholderPage item={moduleByKey.notifications} />}
        />
        <Route
          path="/settings"
          element={<ModulePlaceholderPage item={moduleByKey.settings} />}
        />

        {/* Administrative route group */}
        <Route element={<ProtectedRouteGuard allowedRoles={['ADMIN']} />}>
          <Route
            path="/users"
            element={<ModulePlaceholderPage item={moduleByKey.users} />}
          />
        </Route>
        <Route element={<ProtectedRouteGuard allowedRoles={['ADMIN', 'PLANT_MANAGER']} />}>
          <Route
            path="/audit-logs"
            element={<ModulePlaceholderPage item={moduleByKey['audit-logs']} />}
          />
        </Route>

        {/* 404 fallback */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Route>
  );
}
