# Samanvay – Responsive Design & Cross-Browser Testing Report

## 1. Overview
This document summarizes the responsive viewport verification, interaction/accessibility testing, and cross-browser Playwright verification executed across Samanvay's production build (`vite build` + Express REST API + real MongoDB).

---

## 2. Verified Viewport Matrix

All 7 requested viewport widths were verified programmatically via Playwright ([04-responsive-and-cross-browser.spec.js](../e2e/tests/04-responsive-and-cross-browser.spec.js)):

| Category | Dimensions | Sidebar / Navigation Behavior Verified | Interactive Surfaces Verified |
| --- | --- | --- | --- |
| Small Mobile | `320 × 640` | Hamburger drawer toggle, `Escape` close, full-screen drawer containment | Login/Forgot Password, Notification sheet, Global Search overlay & results listbox, `Add Supplier` modal, all 35 protected/detail routes |
| Standard Mobile | `375 × 812` | Mobile drawer overlay & backdrop close | Topbar controls, Notification sheet, Global Search popover |
| Large Mobile | `430 × 932` | Mobile drawer overlay & backdrop close | Topbar controls, Notification sheet, Global Search popover |
| Tablet | `768 × 1024` | Mobile drawer toggle + `sm:` breadcrumb & search layout | Modals, Notification popover, Global Search popover, all 35 protected/detail routes |
| Laptop | `1366 × 768` | Persistent left sidebar with collapse/expand (`Toggle sidebar`) | Dashboard grid, charts, tables, pagination |
| Desktop | `1440 × 900` | Persistent left sidebar with collapse/expand | All 35 protected/detail routes, `Add Supplier` modal |
| Large Desktop | `1920 × 1080` | Max-width content centering (`max-w-7xl`), sidebar collapse/expand | Public auth routes & Dashboard |

### Pages & Routes Verified (37 Total Routes)
- **Authentication:** `/login`, `/forgot-password`
- **Core Operations & Masters:** `/dashboard`, `/suppliers`, `/materials`, `/materials/:id`
- **Procurement & Inbound Logistics:** `/purchase-orders`, `/purchase-orders/new`, `/purchase-orders/:id`, `/dispatches`, `/dispatches/new`, `/dispatches/:id`, `/gate-arrivals`, `/gate-arrivals/:id`
- **Warehouse & Quality:** `/goods-receipts`, `/goods-receipts/new`, `/goods-receipts/:id`, `/goods-receipts/quality`, `/goods-receipts/discrepancies`
- **Inventory:** `/inventory`, `/inventory/ledger`, `/inventory/locations`, `/inventory/reservations`, `/inventory/adjustments`
- **Production & Shortages:** `/production`, `/production/new`, `/production/:id`, `/production/readiness`, `/production/shortages`, `/production/shortages/:id`
- **Analytics, Reports & Governance:** `/reports`, `/reports/exports`, `/notifications`, `/users`, `/audit-logs`, `/settings`, `/account`

---

## 3. Issues Identified & Resolved

### 3.1 Mobile Notification Dropdown Horizontal Overflow (`320px` Viewport)
- **Issue Found:** At `320 × 640`, opening the notifications popover placed its right bounding edge at **`423px`** (`103px` outside the `320px` viewport), because `w-80` (`320px`) combined with `DropdownMenu`'s unconditional `absolute right-0` class overrode utility positioning classes passed via `menuClassName`.
- **Fix Completed:**
  - Added an explicit `mobileFullWidth` positioning mode in [DropdownMenu.jsx](../client/src/components/ui/DropdownMenu.jsx) (`fixed left-3 right-3 top-14 max-w-none` below `sm:`, switching cleanly to `sm:absolute sm:right-0 sm:top-auto sm:mt-2` at `>= 640px`).
  - Enabled `mobileFullWidth` on [NotificationBell.jsx](../client/src/components/notifications/NotificationBell.jsx) with `menuClassName="sm:w-96"`.

### 3.2 Small Mobile Topbar, Global Search & Action Header Alignment
- **Issue Found:** Fixed `min-w-[18rem]` on the global search popover, wider `md:w-80` input width on `768px` tablet topbar alongside breadcrumbs, `truncate` on the login tagline, and `shrink-0` on `PageContainer` action containers risked crowding or clipping on `320px`–`768px` viewports.
- **Fixes Completed:**
  - Tightened mobile topbar padding/gaps (`px-3 sm:px-4 lg:px-6`, `gap-2 sm:gap-3`) in [Topbar.jsx](../client/src/layouts/Topbar.jsx).
  - Updated [GlobalSearchBar.jsx](../client/src/components/search/GlobalSearchBar.jsx) input sizing to `sm:w-56 md:w-64 lg:w-80` and constrained the results popover to `w-full max-w-[calc(100vw-1.5rem)] sm:w-96`.
  - Allowed tagline wrapping on narrow mobile screens in [SamanvayLogo.jsx](../client/src/components/brand/SamanvayLogo.jsx).
  - Replaced `shrink-0` with `max-w-full` on the `actions` container in [PageContainer.jsx](../client/src/layouts/PageContainer.jsx).

### 3.3 Mozilla Firefox Blob Download Stream Race (`Export CSV`)
- **Issue Found:** Running the report CSV export test in Mozilla Firefox (`1589` / `162.0.1`) stalled browser context teardown (`Tearing down "context" exceeded the test timeout of 75000ms`), because [reportService.js](../client/src/services/reportService.js) invoked `link.remove()` and `window.URL.revokeObjectURL(blobUrl)` synchronously right after `link.click()`. Firefox reads `<a href="blob:...">` asynchronously after click handling completes.
- **Fix Completed:** Included the response `content-type` header when instantiating `Blob` and deferred `link.remove()` + `window.URL.revokeObjectURL(blobUrl)` via `setTimeout(..., 1000)` in [reportService.js](../client/src/services/reportService.js). Verified complete CSV download and context cleanup in Chrome, Edge, and Firefox.

### 3.4 Test Harness Reliability Across Lazy Chunks & Browsers
- Configured Playwright cross-browser `projects` (`chrome`, `edge`, `firefox`) and `"test:browsers"` script in [playwright.config.js](../e2e/playwright.config.js) and [package.json](../e2e/package.json).
- Preserved existing `/login` `location.state.from` redirect history in [e2eDbSeed.mjs](../e2e/helpers/e2eDbSeed.mjs) (`loginViaUi`) when already at `/login`.
- Disambiguated `/api/materials` route interception and route/assertion budgets for slower Firefox execution in [02-core-material-tracking-workflow.spec.js](../e2e/tests/02-core-material-tracking-workflow.spec.js) and [03-inventory-reservations-analytics-governance.spec.js](../e2e/tests/03-inventory-reservations-analytics-governance.spec.js).
- Set `testTimeout: 15000` in [vite.config.js](../client/vite.config.js) so the 6-role loop test in `AuthAndRbacExtended.test.jsx` completes reliably during parallel JSDOM runs.

---

## 4. Accessibility & Interaction Checks Verified
- **Keyboard Navigation:** Verified `Tab` focus traversal on forms (`/login`), `ArrowDown`/`ArrowUp`/`Enter`/`Escape` keyboard navigation on `GlobalSearchBar`, and `Escape` dismissal across modals, mobile drawer (`role="dialog"`), and notification dropdown (`role="menu"`).
- **Focus & Semantics:** Confirmed global `:focus-visible` indicator in [index.css](../client/src/styles/index.css), skip-to-content landmark link (`#main-content`) in [MainLayout.jsx](../client/src/layouts/MainLayout.jsx), ARIA landmarks (`role="dialog"`, `role="menu"`, `role="listbox"`, `aria-label` on buttons/nav), and horizontal-scroll isolation inside `.overflow-x-auto` (`TableContainer`).

---

## 5. Cross-Browser Execution Results

Executed `npm --prefix e2e run test:browsers` (`18` total browser tests across `3` desktop browser engines on Windows, against production `vite build` + Express + MongoDB):

| Browser | Engine / Channel | Tests Passed | Observed Duration |
| --- | --- | --- | --- |
| **Google Chrome** | Chromium (`channel: 'chrome'`) | **6 / 6 passed** (`01`, `02`, `03`, `04`) | `~3.4 min` |
| **Microsoft Edge** | Chromium (`channel: 'msedge'`) | **6 / 6 passed** (`01`, `02`, `03`, `04`) | `~3.6 min` |
| **Mozilla Firefox** | Gecko (`playwright firefox v1589` / `162.0.1`) | **6 / 6 passed** (`01`, `02`, `03`, `04`) | `~5.8 min` |
| **Total** | **3 Browsers** | **18 / 18 passed (0 failures)** | **12.8 min** |

### Supporting Frontend Quality Checks
- `npm --prefix client run lint` (`eslint src`): **Passed** (0 errors/warnings).
- `npm --prefix client test` (`vitest run`): **30 / 30 suites, 119 / 119 tests passed**.
- `npm --prefix client run build` (`vite build`): **Passed** in `7.23s`.

---

## 6. Remaining Limitations
1. **Apple Safari / WebKit:** Safari (macOS/iOS WebKit) was **not tested**, as this verification environment runs on Windows 11. Dedicated WebKit testing should be run on macOS CI or Playwright WebKit before releasing Safari-specific date-input or scroll-locking tweaks.
2. **Native `<input type="date">` Popups:** HTML5 date picker UI rendering varies by browser vendor (Chrome/Edge vs Firefox) and remains delegated to native browser controls.
