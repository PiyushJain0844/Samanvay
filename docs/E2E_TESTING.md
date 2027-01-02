# Samanvay – End-to-End (E2E) Testing Guide

## 1. Overview

Samanvay's end-to-end suite uses **Playwright (`@playwright/test`)** driving a real Chromium browser (`Google Chrome` channel) against the full running application stack:

`Playwright Browser` -> `React + Vite Frontend (127.0.0.1:4173)` -> `Express REST API (127.0.0.1:5056)` -> `Isolated MongoDB Replica Set (rs0)`

Every test interacts strictly with real HTTP cookies, JWT session middleware, Zod validation, RBAC guards, Mongoose transactions, and MongoDB queries—with zero production credentials and zero mocked business endpoints (except intentional network-abort resilience checks).

---

## 2. Environment Isolation & Lifecycle

- **`e2e/globalSetup.mjs` & `e2e/helpers/e2eRuntime.mjs`:**
  - Automatically boots an isolated ephemeral MongoDB `rs0` replica set (or connects to `MONGODB_E2E_URI` when explicitly set, validating that the database name contains `"test"` or `"e2e"`).
  - Starts the Samanvay Express API on dedicated port `5056` (`NODE_ENV=test`, ephemeral runtime 32-byte `JWT_SECRET`, `COOKIE_SECURE=false`).
  - Starts Vite with `/api` proxied via `VITE_API_PROXY_TARGET=http://127.0.0.1:5056` on port `4173`.
- **`e2e/helpers/e2eDbSeed.mjs`:**
  - Resets all collections cleanly before each spec (`deleteMany({})`) and creates temporary role-specific test accounts (`admin`, `purchase_manager`, `gate_staff`, `warehouse_staff`, `production_manager`, `plant_manager`) with ephemeral generated passwords.
- **`e2e/globalTeardown.mjs`:**
  - Drops the test database, stops Vite/Express/ephemeral `mongod`, and removes temporary storage.

---

## 3. Prerequisites & Commands

1. Install dependencies (first time setup):
   ```bash
   npm --prefix e2e install
   ```
2. Ensure Google Chrome (or Playwright Chromium via `npx --prefix e2e playwright install chromium`) and a local MongoDB binary (`mongod` or `MONGODB_E2E_URI`) are available.
3. Run the E2E suite from the workspace root (`Samanvay/`):

```bash
# Run all Playwright E2E specs headlessly
npm --prefix e2e test

# Run with visible browser window
npm --prefix e2e run test:headed

# View HTML trace/report from last run
npm --prefix e2e run report
```

---

## 4. Covered End-to-End Workflows

| Spec File | Verified Journeys & Failure Scenarios |
| --- | --- |
| `01-auth-roles-admin-settings.spec.js` | Unauthenticated `/login` redirects, empty/invalid login errors, valid login/logout, mid-session cookie revocation (`401` auto-logout), Admin User Administration CRUD & deactivation confirmation, persistent Settings save across reload, Gate Staff RBAC restriction (`/users` -> Access denied), and mobile responsive drawer (`375x812`) with Escape close. |
| `02-core-material-tracking-workflow.spec.js` | Full 14-step lifecycle across Admin, Purchase Manager, Plant Manager, Gate Staff, Warehouse Staff, and Production Manager: Supplier -> Material -> PO -> Approval -> Dispatch -> In Transit -> Gate Arrival -> Gate Checklist Verification -> Warehouse Forward -> Unbalanced GRN Validation (`422`) -> Draft GRN (95 recv = 80 accepted + 10 rejected + 5 damaged, 5 short) -> Quality Inspection -> Replica-Set GRN Posting -> Duplicate Post Lock -> Inventory (`80 KG` only) & Stock Ledger -> Production Requirement -> Readiness (`Partially Ready 80%`) -> Material Shortage (`20 KG`), plus missing-record `404` and aborted network failure UI handling. |
| `03-inventory-reservations-analytics-governance.spec.js` | Warehouse locations & manual stock adjustment (`+20 KG`) with confirmation, negative-stock rejection (`-500 KG`), Stock Reservation (`50 KG`), Partial Release (`20 KG`), Consumption (`30 KG`), Readiness recalculation (`Ready`), Topbar Global Search, Audit Log traceability without password leaks, and Reports CSV download. |

---

## 5. Known Limitations

1. **Chrome Channel / Local `mongod` Availability:** Configured by default to launch system Google Chrome (`channel: 'chrome'`) and local `mongod --replSet rs0`. In minimal headless CI containers, run `npx playwright install chromium` (and update `channel` if needed) and set `MONGODB_E2E_URI` to an isolated test replica set.
2. **File Download Assertion:** CSV export verifies the real HTTP download event and filename (`samanvay_inventory_*.csv`) in Chromium; Excel/PDF byte headers are covered by backend API integration tests.
3. **Simulated Offline API Check:** One test in Spec 02 uses `page.route('**/api/**/materials*', route => route.abort())` intentionally to verify browser error recovery under transport failure; all remaining requests hit the live Express + MongoDB stack.
