# Samanvay – Performance Optimization Report

## 1. Overview
This document records the measured bottlenecks identified across Samanvay's React/Vite frontend, Express/Node.js backend, and MongoDB/Mongoose data layer, together with the implemented optimizations, benchmark verification results, and remaining scaling considerations.

---

## 2. Frontend Performance Optimizations

### 2.1 Bottleneck Identified
Prior to optimization, [ProtectedRoutes.jsx](../client/src/routes/ProtectedRoutes.jsx) and [PublicRoutes.jsx](../client/src/routes/PublicRoutes.jsx) eagerly imported all 37 route page components at startup. Vite bundled the entire application into a single monolithic JavaScript file (`dist/assets/index-B5q7lmM9.js`: **769.09 kB raw / 194.61 kB gzip**), exceeding Vite's 500 kB chunk warning threshold and forcing first-time visitors (e.g., on `/login`) to download every operational module before first paint.

### 2.2 Implemented Changes
- **Route-Level Code Splitting (`React.lazy` + `Suspense`):**
  - Converted all route pages in [ProtectedRoutes.jsx](../client/src/routes/ProtectedRoutes.jsx) and [PublicRoutes.jsx](../client/src/routes/PublicRoutes.jsx) to lazy dynamic imports.
  - Added an inner `<Suspense fallback={<LoadingState label="Loading module..." className="py-12" />}>` wrapper around `<Outlet />` in [MainLayout.jsx](../client/src/layouts/MainLayout.jsx) so switching between modules keeps the navigation sidebar and topbar mounted and interactive without full-screen flickers.
- **Vendor Chunk Splitting ([vite.config.js](../client/vite.config.js)):**
  - Configured `build.rollupOptions.output.manualChunks` to separate stable third-party dependencies (`react-vendor`, `icons-vendor`, `network-vendor`) from page code for improved long-term HTTP caching.
- **Targeted Memoization:**
  - Wrapped `BarChartCard`, `DonutChartCard`, and `LineChartCard` in [AnalyticsCharts.jsx](../client/src/components/charts/AnalyticsCharts.jsx) with `React.memo`.
  - Memoized role-filtered navigation group calculation (`useMemo`) and `NavContent` rendering (`React.memo`) in [Sidebar.jsx](../client/src/layouts/Sidebar.jsx).
- **Existing Network Efficiency Retained:**
  - Verified debounced search (`250 ms`) across table pages and [GlobalSearchBar.jsx](../client/src/components/search/GlobalSearchBar.jsx).
  - Verified visibility-gated unread notification polling (`30 s` only when `document.visibilityState === 'visible'`) in [NotificationBell.jsx](../client/src/components/notifications/NotificationBell.jsx).

### 2.3 Measured Vite Production Build Comparison

| Metric | Before Optimization | After Optimization | Change |
| --- | --- | --- | --- |
| Main Entry JS Bundle | `769.09 kB` (`194.61 kB` gzip) | `275.24 kB` (`83.61 kB` gzip) | **-64.2% raw / -57.0% gzip** |
| Vendor Chunks | Bundled in entry chunk | `react-vendor`: `51.96 kB` (`18.23 kB` gzip)<br>`icons-vendor`: `28.61 kB` (`5.83 kB` gzip)<br>`network-vendor`: `64.55 kB` (`23.87 kB` gzip) | Independently cacheable |
| Route & Feature Chunks | 0 split chunks | On-demand chunks (`0.84 kB` – `17.84 kB` raw; `0.38 kB` – `5.49 kB` gzip) | Loaded only on route visit |
| CSS Bundle | `34.13 kB` (`6.72 kB` gzip) | `34.13 kB` (`6.72 kB` gzip) | Unchanged |
| Vite Size Warning (>500 kB) | Triggered | **None** | Resolved |

---

## 3. Backend & Database Optimizations

### 3.1 Lean POJO Queries (`applyLean`)
Added `applyLean(query)` in [dbHelpers.js](../server/utils/dbHelpers.js) to invoke `.lean()` on real Mongoose queries (bypassing heavy Mongoose `Document` hydration, getters/setters, and change-tracking overhead on read-only endpoints) while remaining compatible with unit-test query stubs:
- **Authentication Middleware ([authMiddleware.js](../server/middleware/authMiddleware.js)):** Reads authenticated user records with `applyLean(User.findById(payload.sub))`, eliminating Mongoose document hydration on every authenticated HTTP request.
- **Role Dashboards ([dashboardService.js](../server/services/dashboardService.js)):** `safeFindRecent` already projects fields via `.select(...)` and bounds results to `.limit(10)`; now executes `.lean()` across all 6 role dashboards (`Admin`, `Purchase Manager`, `Gate Staff`, `Warehouse Staff`, `Production Manager`, `Plant Manager`).
- **Operational Analytics ([analyticsService.js](../server/services/analyticsService.js)):** Six analytics modules already execute server-side MongoDB `$group` aggregations; updated `getInventoryAnalytics` (`Inventory.find`, `Material.find`, `StockTransaction.find`) to use `applyLean(...)` alongside field projections instead of hydrating full Mongoose models.
- **Inventory & Ledger Queries ([inventoryService.js](../server/services/inventoryService.js)):** Applied `applyLean(...)` to `listInventory`, `listStockTransactions`, `listWarehouseLocations`, and `getWarehouseSummary`.
- **Production Readiness Engine ([productionReadinessService.js](../server/services/productionReadinessService.js)):** Applied `applyLean(...)` to read-only evaluation queries (`loadStockSnapshots`, `evaluateAllReadiness`) while leaving `recalculateRequirementReadiness` hydrated where `.save()` persistence is required.
- **Global Search & Reports ([searchService.js](../server/services/searchService.js), [reportService.js](../server/services/reportService.js)):** Applied `applyLean(...)` across all 10 global search models and bounded report exports (up to `MAX_EXPORT_ROWS = 1000` rows).
- **Procurement Lists & N+1 Prevention ([supplierService.js](../server/services/supplierService.js), [purchaseOrderService.js](../server/services/purchaseOrderService.js)):** Applied `applyLean(...)` to paginated supplier and PO listings, and converted `buildValidatedItems` in [purchaseOrderService.js](../server/services/purchaseOrderService.js) from sequential `for ... await` material validation queries to parallel `Promise.all(...)` resolution.

### 3.2 MongoDB Compound & Sort Indexes
Added targeted indexes matching list sorts, status+date filters, and dashboard queries without duplicating existing unique or compound prefixes:

| Model | Added Index(es) | Query Pattern Supported |
| --- | --- | --- |
| [PurchaseOrder.js](../server/models/PurchaseOrder.js) | `{ status: 1, orderDate: -1 }` (`idx_po_status_order_date`), `{ orderDate: -1 }` (`idx_po_order_date`), `{ updatedAt: -1 }` (`idx_po_updated_at`) | Procurement analytics date range filters, PO list sorting, dashboard recent PO activity |
| [SupplierDispatch.js](../server/models/SupplierDispatch.js) | `{ dispatchStatus: 1, dispatchDate: -1 }` (`idx_dispatch_status_date`), `{ dispatchDate: -1 }` (`idx_dispatch_date`) | Dispatch analytics and report date-range filtering/sorting |
| [GateArrival.js](../server/models/GateArrival.js) | `{ supplier: 1, arrivalDateTime: -1 }` (`idx_gate_supplier_arrival`) | Supplier-scoped gate arrival lookups |
| [Supplier.js](../server/models/Supplier.js) | `{ status: 1, createdAt: -1 }` (`idx_suppliers_status_created`) | Status-filtered paginated supplier tables |
| [Material.js](../server/models/Material.js) | `{ status: 1, materialCode: 1 }` (`idx_materials_status_code`) | Active material selectors sorted by code |
| [Inventory.js](../server/models/Inventory.js) | `{ materialCodeSnapshot: 1, warehouseLocation: 1 }` (`idx_inventory_code_location`) | Default `listInventory` sort `{ materialCodeSnapshot: 1, warehouseLocation: 1 }` |
| [StockTransaction.js](../server/models/StockTransaction.js) | `{ transactionDate: -1 }` (`idx_stock_txn_date`) | Default paginated stock ledger sort `{ transactionDate: -1 }` |
| [MaterialShortage.js](../server/models/MaterialShortage.js) | `{ shortageStatus: 1, createdAt: -1 }` (`idx_shortage_status_created`) | Filtered shortage tables and reports sorted by creation date |

---

## 4. Measured Database & API Benchmark Results

Measured against an isolated real `mongod` instance seeded via Express + Mongoose with **1,440 operational documents** (50 suppliers, 100 materials, 250 purchase orders, 200 dispatches, 100 inventory balances, 600 stock transactions, 40 production requirements) after `syncIndexes()`.

### 4.1 MongoDB Query Execution Plans (`explain('executionStats')`)

| Query (20-row page) | Winning Plan | `nReturned` | `docsExamined` | `keysExamined` | Execution Time |
| --- | --- | --- | --- | --- | --- |
| `PurchaseOrder.find({ status: 'approved' }).sort({ orderDate: -1 }).limit(20)` | `LIMIT -> FETCH -> IXSCAN(idx_po_status_order_date)` | 20 | 20 | 20 | `6 ms` |
| `Inventory.find({}).sort({ materialCodeSnapshot: 1, warehouseLocation: 1 }).limit(20)` | `LIMIT -> FETCH -> IXSCAN(idx_inventory_code_location)` | 20 | 20 | 20 | `3 ms` |
| `StockTransaction.find({}).sort({ transactionDate: -1 }).limit(20)` | `LIMIT -> FETCH -> IXSCAN(idx_stock_txn_date)` | 20 | 20 | 20 | `3 ms` |
| `SupplierDispatch.find({ dispatchStatus: 'in_transit' }).sort({ dispatchDate: -1 }).limit(20)` | `LIMIT -> FETCH -> IXSCAN(idx_dispatch_status_date)` | 20 | 20 | 20 | `6 ms` |

Every benchmarked paginated list query executed an **exact 1:1 bounded index scan** (`nReturned === docsExamined === keysExamined === 20`) with zero `COLLSCAN` and zero in-memory `SORT` stages.

### 4.2 End-to-End Authenticated HTTP Timings (Supertest -> Express -> MongoDB)

| Endpoint | HTTP Status | Observed Duration |
| --- | --- | --- |
| `GET /api/dashboard` (Admin) | `200` | `51.95 ms` |
| `GET /api/dashboard` (Purchase Manager) | `200` | `23.15 ms` |
| `GET /api/dashboard` (Production Manager) | `200` | `24.01 ms` |
| `GET /api/analytics/procurement` | `200` | `20.70 ms` |
| `GET /api/analytics/inventory` | `200` | `29.27 ms` |
| `GET /api/analytics/production` | `200` | `21.87 ms` |
| `GET /api/purchase-orders?page=1&limit=20` | `200` | `33.42 ms` |
| `GET /api/inventory?page=1&limit=20` | `200` | `20.01 ms` |
| `GET /api/inventory/transactions?page=1&limit=20` | `200` | `14.30 ms` |
| `GET /api/production-readiness` (40 active requirements) | `200` | `17.58 ms` |
| `GET /api/search?q=MAT-BM-01` (10-collection fan-out) | `200` | `27.91 ms` |
| `GET /api/reports/purchase-orders?limit=100` | `200` | `17.66 ms` |

---

## 5. Remaining Known Bottlenecks & Future Considerations
1. **Unanchored Case-Insensitive Regex Search (`$regex` with `'i'`):** Paginated keyword searches and global search (`/api/search`) currently match substrings using unanchored case-insensitive regular expressions (`/.../i`). At tens of thousands of records per collection, MongoDB cannot use standard B-tree prefix scans for leading-wildcard regex queries; migrating to MongoDB Atlas Search or `$text` indexes (with normalized lowercase tokens) would preserve sub-50 ms search latency at high scale.
2. **In-Memory Filtering for Low/Overstock Inventory Flags (`listInventory`):** Because `overstockThreshold` and `isLowStock` are dynamically derived against `Material.reorderLevel` / `minimumStockLevel`, passing `lowStockOnly=true` or `overstockOnly=true` filters after fetching the paginated slice. Pushing threshold joins into an `$lookup` + `$match` aggregation pipeline would make filtered pagination counts exact across multi-hundred-SKU warehouses.
3. **Production Readiness Pool Allocation (`evaluateAllReadiness`):** Cross-requirement material allocation runs sequentially across sorted requirements in Node.js to avoid double-counting shared stock across competing priorities. Keeping active (`approved` / `material_pending` / `in_progress`) requirement counts bounded by archiving completed runs keeps evaluation under ~20 ms.
4. **HTTP Response Compression:** Express does not enable dynamic gzip middleware at the Node layer; production deployments behind Nginx, Cloudflare, or a reverse proxy should enable Brotli/gzip compression at the edge rather than consuming Node event-loop CPU cycles.
