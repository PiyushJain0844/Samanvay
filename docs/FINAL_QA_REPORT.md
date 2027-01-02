# Samanvay – Final Quality Assurance Report

**Date:** 2027-01-03  
**Platform:** Samanvay — Industrial Material Tracking & Production Readiness Platform (`MERN`)  
**Repository:** `PiyushJain0844/Samanvay` (`main`)

---

## 1. Modules Reviewed

All **25 functional modules** and supporting platform layers were inspected across backend routes, Zod validators, services, Mongoose models, React pages/layouts, and automated test suites:

| Domain | Modules Verified | Primary Backend & Frontend Anchors |
| --- | --- | --- |
| **Auth & Identity** | Authentication, User Administration | `authRoutes.js`, `userRoutes.js`, `authService.js`, `userService.js`, `LoginPage.jsx`, `ForgotPasswordPage.jsx`, `AccountPage.jsx`, `UsersPage.jsx` |
| **Master Data** | Supplier Management, Material Management | `supplierRoutes.js`, `materialRoutes.js`, `supplierService.js`, `materialService.js`, `SuppliersPage.jsx`, `MaterialsPage.jsx`, `MaterialDetailPage.jsx` |
| **Procurement & Inbound Logistics** | Purchase Orders, Purchase Order Approval, Supplier Dispatches, Gate Arrivals, Gate Verification | `purchaseOrderRoutes.js`, `dispatchRoutes.js`, `gateArrivalRoutes.js`, `purchaseOrderService.js`, `dispatchService.js`, `gateVerificationService.js`, `PurchaseOrdersPage.jsx`, `PurchaseOrderDetailPage.jsx`, `DispatchesPage.jsx`, `DispatchDetailPage.jsx`, `GateArrivalsPage.jsx`, `GateArrivalDetailPage.jsx` |
| **Warehouse & Quality** | Goods Receipts, Warehouse Quality Inspection, Discrepancy Tracking | `goodsReceiptRoutes.js`, `qualityInspectionRoutes.js`, `discrepancyRoutes.js`, `goodsReceiptService.js`, `qualityInspectionService.js`, `discrepancyService.js`, `GoodsReceiptsPage.jsx`, `GoodsReceiptDetailPage.jsx`, `QualityInspectionsPage.jsx`, `DiscrepanciesPage.jsx` |
| **Inventory & Control** | Inventory Management, Stock Ledger, Stock Reservations, Material Allocation | `inventoryRoutes.js`, `inventoryService.js`, `reservationService.js`, `InventoryPage.jsx`, `StockLedgerPage.jsx`, `InventoryLocationsPage.jsx`, `ReservationsPage.jsx`, `InventoryAdjustmentsPage.jsx` |
| **Production & Readiness** | Production Requirements, Production Readiness, Material Shortages | `productionRequirementRoutes.js`, `productionReadinessRoutes.js`, `materialShortageRoutes.js`, `productionRequirementService.js`, `productionReadinessService.js`, `materialShortageService.js`, `workflowSyncService.js`, `ProductionRequirementsPage.jsx`, `ProductionReadinessPage.jsx`, `ShortagesPage.jsx`, `ShortageDetailPage.jsx` |
| **Insights & Governance** | Dashboards, Analytics, Reports & Exports, Notifications, Audit Logs, Settings, Global Search | `dashboardRoutes.js`, `analyticsRoutes.js`, `reportRoutes.js`, `notificationRoutes.js`, `auditLogRoutes.js`, `settingRoutes.js`, `searchRoutes.js`, `DashboardPage.jsx`, `AnalyticsPage.jsx`, `ReportsExportPage.jsx`, `NotificationsPage.jsx`, `AuditLogsPage.jsx`, `SettingsPage.jsx`, `GlobalSearchBar.jsx` |

---

## 2. Business Logic Verification

Verified directly in code and exercised by real-MongoDB integration and Playwright E2E suites:

- **Non-inflation before Goods Receipt posting:** Creating/approving Purchase Orders (`createPurchaseOrder`, `approvePurchaseOrder`), recording Supplier Dispatches (`createDispatch`), registering/verifying Gate Arrivals (`createGateArrival`), and drafting Goods Receipts (`createGoodsReceipt`) do not invoke `applyStockMovement` or modify `Inventory` / `StockTransaction`.
- **Accepted-only inventory updates:** `postGoodsReceipt` uses atomic `findOneAndUpdate` locking (`receiptStatus: { $in: ['draft', 'under_verification'] }`) inside `executeSafely` and calls `postAcceptedGrnToInventory`, which filters `(grn.items || []).filter(i => roundQty(i.acceptedQuantity) > 0)` and creates `StockTransaction` records with deterministic `idempotencyKey = GRN:<grnId>:MAT:<materialId>:LOC:<loc>`.
- **Exclusion of rejected & damaged stock:** `validateInspectionQuantities` and `buildAndValidateReceiptItems` enforce `accepted + rejected + damaged === inspected/received`; rejected and damaged quantities remain isolated in `GoodsReceipt`, `QualityInspection`, and `MaterialDiscrepancy` and never enter `Inventory`.
- **Duplicate posting prevention:** Double-posting a GRN is blocked by both `existing.receiptStatus === 'posted'` check (`409 DUPLICATE_GRN_POSTING`), conditional `findOneAndUpdate`, and `StockTransaction` unique `idempotencyKey` constraint (`11000` -> `409 DUPLICATE_TRANSACTION`).
- **Reservations & Consumption:** `createReservation` keeps `totalQuantity` unchanged, increases `reservedQuantity`, decreases `availableQuantity = total - reserved`; `releaseReservation` restores `availableQuantity`; `consumeReservation` decreases both `totalQuantity` and `reservedQuantity` together. Negative balances and over-reservations are rejected with `422` (`INSUFFICIENT_STOCK` / `NEGATIVE_INVENTORY_PREVENTED`).
- **Production Readiness & Shortages:** `evaluateAllReadiness` aggregates live `Inventory` balances across warehouse locations and deducts allocations across priority-ordered (`urgent` -> `low`) requirements via a shared `poolAvailable` map with zero double-counting. `syncShortagesFromReadiness` and `resolveShortage` recalculate against live available stock and reject premature manual resolution when live shortages remain.
- **Auditability:** All authentication events, user administration changes, supplier/material writes, PO lifecycle transitions, gate verifications, GRN postings, inspections, discrepancies, stock movements, readiness recalculations, shortage updates, and settings updates write sanitized entries to the append-only `AuditLog` collection (`AuditLog` and `StockTransaction` block `update*`/`delete*`/`replaceOne` via Mongoose hooks).

---

## 3. Bugs Identified

1. **Inconsistent `toDate` End-of-Day Filtering Across 8 Backend Services (`P2` — Functional Bug):**  
   While `auditService.js` normalized date-only `toDate` inputs (`YYYY-MM-DD`, length <= 10) to `23:59:59.999Z`, `analyticsService.js`, `reportService.js`, `purchaseOrderService.js`, `dispatchService.js`, `gateVerificationService.js`, `goodsReceiptService.js`, `inventoryService.js`, and `productionRequirementService.js` passed `new Date(toDate)` (`00:00:00.000Z`), silently excluding same-day records created after midnight UTC when users selected a `To Date` via `<input type="date">`. Date-range filter construction was also duplicated across all 9 services.
2. **Unused Legacy Placeholder Pages Left in Frontend Source (`P3` — Code Hygiene):**  
   `client/src/pages/ModulePlaceholderPage.jsx` ("is not active yet") and `client/src/pages/OverviewPage.jsx` ("Foundation stage...") remained unused in `client/src/pages/`, and `client/src/utils/navigation.js` still carried obsolete `plannedStage` and `actionLabel` metadata originally tied to `ModulePlaceholderPage.jsx`.
3. **Incomplete Nested Breadcrumb Child Metadata (`P3` — UX Consistency):**  
   `findRouteMetaByPath` in `client/src/utils/navigation.js` omitted sub-route entries for `/goods-receipts/quality`, `/goods-receipts/discrepancies`, `/inventory/locations`, `/inventory/reservations`, and `/reports/exports`, causing `Topbar.jsx` breadcrumbs on those nested pages to stop at the parent module label.
4. **Frontend Vitest Lazy-Chunk Wait Timeout Sensitivity (`P3` — Test Stability):**  
   During concurrent backend + frontend Vitest execution on Windows, `src/tests/ModuleFlowsExtended.test.jsx` failed once (`3000ms` `asyncUtilTimeout` in `client/src/tests/setup.js`) while resolving a `React.lazy` page route under CPU contention, though it passed when CPU load normalized.

---

## 4. Bugs Fixed

| Item | Files Changed | Fix Summary |
| --- | --- | --- |
| **Shared Inclusive Date-Range Helper** | [dbHelpers.js](../server/utils/dbHelpers.js), [auditService.js](../server/services/auditService.js), [analyticsService.js](../server/services/analyticsService.js), [reportService.js](../server/services/reportService.js), [purchaseOrderService.js](../server/services/purchaseOrderService.js), [dispatchService.js](../server/services/dispatchService.js), [gateVerificationService.js](../server/services/gateVerificationService.js), [goodsReceiptService.js](../server/services/goodsReceiptService.js), [inventoryService.js](../server/services/inventoryService.js), [productionRequirementService.js](../server/services/productionRequirementService.js), [db.test.js](../server/tests/db.test.js) | Added `buildDateRangeFilter(field, fromDate, toDate)` to `dbHelpers.js` (normalizing date-only `toDate` values to `23:59:59.999Z` UTC while preserving explicit ISO timestamps), refactored all 9 services to use it cleanly, and added unit test coverage in `db.test.js`. |
| **Unused Placeholder Page Removal** | Deleted `client/src/pages/ModulePlaceholderPage.jsx`, `client/src/pages/OverviewPage.jsx`; updated [navigation.js](../client/src/utils/navigation.js) | Removed unreferenced legacy placeholder components and stale `plannedStage` / `actionLabel` fields from `NAVIGATION_GROUPS`. |
| **Complete Nested Breadcrumbs** | [navigation.js](../client/src/utils/navigation.js) | Added `children` entries for `/goods-receipts/quality`, `/goods-receipts/discrepancies`, `/inventory/locations`, `/inventory/reservations`, and `/reports/exports` so `Topbar.jsx` renders accurate nested breadcrumbs. |
| **Client Test Async Timeout Resilience** | [setup.js](../client/src/tests/setup.js) | Increased React Testing Library `asyncUtilTimeout` from `3000` ms to `5000` ms (within Vitest's `15000` ms `testTimeout`) so `React.lazy` dynamic imports do not flake under concurrent worker load. |

---

## 5. Tests Executed & Actual Pass/Fail Results

### Post-Fix Verification Matrix

| Check | Command | Result | Actual Scope & Details |
| --- | --- | --- | --- |
| **Backend ESLint** | `npm --prefix server run lint` | **PASS** | Exit `0`, zero warnings/errors across `server/` |
| **Backend Unit & Integration Tests** | `npm --prefix server test` | **PASS** | `37 passed (37)` files, `212 passed (212)` tests (includes real-MongoDB integration suites + new `buildDateRangeFilter` test) |
| **Backend Integration (Sequential)** | `npm --prefix server run test:integration` | **PASS** | `4 passed (4)` suites, `10 passed (10)` tests against ephemeral `rs0` MongoDB replica set |
| **Frontend ESLint** | `npm --prefix client run lint` | **PASS** | Exit `0`, zero warnings/errors across `client/src` |
| **Frontend Vitest Suite** | `npm --prefix client test` | **PASS** | `30 passed (30)` files, `119 passed (119)` tests (Note: a pre-fix run executed concurrently with `server test` saw 1 failure in `ModuleFlowsExtended.test.jsx` due to `3000ms` timeout starvation; post-fix run passed 30/30) |
| **Frontend Production Build** | `npm --prefix client run build` | **PASS** | Built cleanly in `6.96s` (`dist/assets/index-CZshbfvd.js` `274.24 kB` / `83.30 kB` gzip) |
| **Production Env Validation Smoke** | `node -e "validateEnv({ NODE_ENV: 'production', ... })"` | **PASS** | Verified `TRUST_PROXY: 1`, `COOKIE_SECURE: true`, `COOKIE_SAME_SITE: "none"`, `MONGODB_AUTO_INDEX: false` |
| **E2E Browser Suite (Chrome)** | `npm --prefix e2e test` (`--project=chrome`) | **PASS** | `6 passed (6)` Playwright specs (`3.3m`) covering auth, session expiry, RBAC, full material tracking flow, reservations/adjustments/audit/reports, 7 responsive viewports (`320px`–`1920px`), and all 35 application/detail routes |
| **E2E Cross-Browser (`edge`)** | `npx --prefix e2e playwright test --project=edge` | **FAIL (Env Launch)** | Failed to launch `msedge.exe` inside Windows sandbox (`TransactNamedPipe: The pipe has been ended. (0x6D)`). Needs unsandboxed host verification |
| **E2E Cross-Browser (`firefox`)** | `npx --prefix e2e playwright test --project=firefox` | **FAIL (Env Launch)** | Failed to launch `firefox.exe -headless -juggler-pipe` within `180000ms` inside Windows sandbox |

---

## 6. Security & Dependency Audit Findings

### Application Security Controls Verified
- **Authentication & Sessions:** Passwords hashed via `bcrypt` (`BCRYPT_SALT_ROUNDS`, default `12`); `passwordHash` and lockout fields (`failedLoginAttempts`, `lockUntil`) are stripped by `serializeUser`. JWTs use `HS256` with `issuer: 'samanvay-api'` and `audience: 'samanvay-client'`, delivered in `HttpOnly` cookies (`samanvay_token`), with `tokenVersion` revocation on password change, role modification, and deactivation.
- **RBAC & Separation of Duties:** All protected routes invoke `authenticate` and `requirePermission` / `requireAnyPermission` / `requireRoles`. Self-role escalation (`preventSelfRoleEscalation` + `userService`), deactivating the last active `admin`, and self-approval of POs (`approvePurchaseOrder`) are blocked on the server.
- **Request & Error Hardening:** `helmet` strict CSP (`default-src 'none'`, `frame-ancestors 'none'`), explicit CORS `ALLOWED_ORIGINS` allowlist (`403 CORS_FORBIDDEN`), rate limiting (`loginRateLimiter`, `authSensitiveRateLimiter`, `apiRateLimiter`), recursive NoSQL/prototype sanitization (`sanitizeRequest.js`), strict `.strict()` Zod validators across mutation schemas (15/15 body validator modules), and safe production error/URI logging (`redactMongoUri`, stack traces suppressed in production).

### `npm audit` Findings (Run Outside Sandbox Against npm Registry)
- **`e2e/` (`npm --prefix e2e audit`):** `0` vulnerabilities (`0` total).
- **`server/` (`npm --prefix server audit`):** `9` reported advisories (`2` moderate, `3` high, `4` critical) — **every reported upgrade requires a semver-major breaking change (`isSemVerMajor: true`)**:
  - `mongoose` (`^8.10.0` -> `mongodb` driver critical/high/moderate advisories `GHSA-qmhq-mh7j-xr7c`, `GHSA-77w5-j825-v4qm`, `GHSA-c5cf-gf4q-92vj`; `fixAvailable: mongoose@9.14.2`, semver major).
  - `zod` (`^3.24.2` -> `GHSA-mrhx-c7xc-m3w5` constrained collection DoS; `fixAvailable: zod@4.6.7`, semver major).
  - `exceljs` (`^4.4.0` -> transitive `unzipper` high, `uuid` moderate; `npm audit` suggests `exceljs@1.7.0`, a legacy breaking downgrade).
  - `vitest` (`^3.0.5`, dev-only -> `@vitest/mocker`, `tinypool` advisories; `fixAvailable: vitest@5.1.2`, semver major).
- **`client/` (`npm --prefix client audit`):** `6` reported advisories (`1` moderate, `3` high, `2` critical) — **all `devDependencies` or semver-major upgrades (`isSemVerMajor: true`)**:
  - `zod` (`^3.24.2` -> `zod@4.6.7`, semver major).
  - `vitest` (`^3.0.5`, dev-only -> `vitest@5.1.2`, semver major).
  - `jsdom` (`^26.0.0`, dev-only -> transitive `parse5` high `GHSA-wp8c-jm64-5g84`; `fixAvailable: jsdom@29.1.1`, semver major).

**Remediation Note:** Major framework upgrades (`mongoose` v9, `zod` v4, `vitest` v5) were not applied during final QA stabilization to avoid breaking schema/API compatibility without dedicated migration testing; schedule a planned dependency upgrade cycle after release.

---

## 7. Deployment Verification Findings

- **Repository Deployment Readiness:** Verified [render.yaml](../render.yaml), [client/vercel.json](../client/vercel.json), [env.js](../server/config/env.js), and [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md). Production environment validation (`NODE_ENV=production`) and SPA rewrite rules (`/(.*) -> /index.html`) are configured cleanly.
- **Live Cloud Hosting Status:** Live Render backend, Vercel frontend, and MongoDB Atlas cluster URLs are **not yet provisioned** in this workspace (`CLIENT_URL` and `MONGODB_URI` for live cloud hosting remain external operator credentials). Consequently, live remote HTTPS health, Atlas connection, and live browser console checks on Render/Vercel could not be executed in this session and remain pending initial cloud deployment via [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).

---

## 8. Remaining Limitations & Recommendations

1. **Edge & Firefox Host E2E Execution:** `msedge` and `firefox` Playwright launches failed inside the Windows sandbox (`0x6D` named pipe / `180s` timeout). Re-run `npm --prefix e2e run test:browsers` directly on an unsandboxed developer workstation before release if Edge/Firefox desktop sign-off is required.
2. **Client Unit Test `AggregateError` Console Noise:** Several client Vitest suites render `<AppRouteTree />` (which mounts `NotificationBell`) without mocking `notificationService`, logging `jsdom` `ECONNREFUSED AggregateError` entries to stderr (caught gracefully by the component without failing assertions). Adding a shared test mock or MSW handler would silence that noise.
3. **Live Cloud Deployment Verification:** Run the post-deploy verification checklist in Section 7 of [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) immediately after provisioning MongoDB Atlas, Render, and Vercel.
4. **Scheduled Major Dependency Upgrades:** Plan dedicated migration tickets for `mongoose` 9.x, `zod` 4.x, and `vitest` 5.x, and evaluate an actively maintained XLSX library alternative to `exceljs` (`unzipper` advisory).
