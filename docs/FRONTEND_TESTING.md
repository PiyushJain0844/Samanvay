# Samanvay – Frontend Testing Guide & Coverage Matrix

## 1. Framework & Tooling

Samanvay's React frontend (`client/`) uses:

- **Vitest (`^3.0.5`)** with **jsdom (`^26.0.0`)** configured in `client/vite.config.js`
- **React Testing Library (`@testing-library/react ^16.2.0`)** + **`@testing-library/jest-dom ^6.6.3`** (initialized in `client/src/tests/setup.js`)
- **MemoryRouter + AuthProvider / AuthContext** for isolated route, role, and session state testing without requiring a running backend server during UI tests

---

## 2. Commands

Run from workspace root (`Samanvay/`) or inside `client/`:

```bash
# Run frontend ESLint checks
npm --prefix client run lint

# Run complete frontend test suite
npm --prefix client test

# Run specific frontend test files
npm --prefix client test -- src/tests/ComponentsExtended.test.jsx

# Build production Vite bundle
npm --prefix client run build
```

---

## 3. Coverage Inventory Across Test Suites

### A. Reusable Design System, Layout & Accessibility (`DesignSystem.test.jsx`, `ComponentsExtended.test.jsx`, `AccessibilityAndResponsive.test.jsx`)
- **Controls:** `Button` (variants, disabled, loading/`aria-busy`), `Input` (label linkage, `aria-invalid`, `role="alert"` error), `PasswordInput` (show/hide toggle), `Select` (label linkage, placeholder, disabled option, `aria-invalid`, `role="alert"`), `Textarea` (label, `aria-describedby` hint, `role="alert"` error).
- **Overlays & Feedback:** `Modal` (dialog role, Escape key close, Tab focus trap), `ConfirmDialog` (confirm action & Cancel safety preventing accidental destructive actions), `DropdownMenu` (role menu items & menu classes), `LoadingState`, `EmptyState`, `ErrorState` (retry callback).
- **Data & Navigation Chrome:** `Table` / `TableContainer` (`scope="col"`, `tabular-nums`), `Card` (`CardHeader`/`CardContent`/`CardFooter`), `Breadcrumbs` (`aria-current="page"`), `StatusBadge`, `Pagination` (`Previous`/`Next` bounds & page changes), `SearchFilterBar` (search clear & filter reset).
- **Application Shell (`Sidebar`, `Topbar`, `MainLayout`):** Skip-to-content link, semantic `<main id="main-content">`, desktop collapse/expand sidebar toggle, user account dropdown menu (email, Account & Password link, Admin/Plant-only Settings link, Sign Out), and responsive mobile drawer across desktop (`1440px`), tablet (`768px`), and mobile (`375px`) viewports.

### B. Authentication, Routing & Role-Based Access (`Auth.test.jsx`, `AuthAndRbacExtended.test.jsx`, `Routing.test.jsx`)
- Login client-side validation (empty/malformed email, missing password) blocking premature API requests.
- Invalid credentials & network outage feedback banners (`role="alert"`).
- Session restore on refresh (`/auth/me`), route preservation across `/login`, logout cleanup even on API failure, and `/account` password rotation.
- **Session Expiry (`apiClient` 401 interceptor -> `AuthContext`):** Non-auth `401` responses trigger automatic session clearing and redirect to `/login` with session-expiry messaging.
- **6-Role Interface Matrix:** Verifies Sidebar links, route guards (`403 Access denied`), and action control gating (e.g., `Add Supplier`, `Save Settings` vs Plant Manager read-only lock) across all 6 Samanvay roles (`admin`, `purchase_manager`, `gate_staff`, `warehouse_staff`, `production_manager`, `plant_manager`). Hidden UI controls are UX convenience only; backend RBAC remains authoritative.

### C. Operational Module Coverage (All 20 UI Modules)
Each application module has dedicated React Testing Library coverage plus cross-module flow & resilience tests (`ModuleFlowsExtended.test.jsx`):
- **Master Data:** `Suppliers.test.jsx`, `Materials.test.jsx`
- **Procurement & Inbound:** `PurchaseOrders.test.jsx`, `Dispatches.test.jsx`, `GateArrivals.test.jsx`, `GateVerification.test.jsx`
- **Warehouse & Quality:** `GoodsReceipts.test.jsx`, `QualityAndDiscrepancy.test.jsx`
- **Inventory & Allocations:** `Inventory.test.jsx`, `Reservations.test.jsx`
- **Production & Shortages:** `ProductionRequirements.test.jsx`, `ProductionReadiness.test.jsx`, `Shortages.test.jsx`, `WorkflowIntegration.test.jsx`
- **Insights, Search & Admin:** `Dashboard.test.jsx`, `Analytics.test.jsx`, `Reports.test.jsx`, `Notifications.test.jsx`, `AuditLogs.test.jsx`, `Users.test.jsx`, `Settings.test.jsx`, `Search.test.jsx`, `App.test.jsx`

---

## 4. Known Limitations

1. **Simulated DOM vs Live Browser Viewport Metrics:** Tests run under Vitest + JSDOM, verifying DOM classes, `window.innerWidth` resize triggers, keyboard events, ARIA attributes, and React state transitions rather than computing real CSS layout geometry/pixel bounding boxes in Chromium.
2. **Mocked Network Layer:** Service modules (`supplierService`, `purchaseOrderService`, `authService`, etc.) are mocked in frontend tests; end-to-end HTTP contracts against real MongoDB are tested separately by the backend integration suite (`docs/API_TESTING.md`).
3. **Charts & Browser Downloads:** Chart wrappers and report download links (`Analytics.test.jsx`, `Reports.test.jsx`) assert API calls and rendered chart/summary elements rather than canvas raster pixels or OS file download dialogs.
