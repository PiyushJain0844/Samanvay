# Samanvay – Project Release Report

**Tagline:** *Connecting Materials. Coordinating Production.*  
**Release Review Date:** 2027-01-03  
**GitHub Repository URL:** https://github.com/PiyushJain0844/Samanvay (`main`)  
**Commit Count:** 51 meaningful commits (50 prior verified commits + `chore(release): finalise Samanvay MERN project`)  

---

## 1. Project Overview

**Samanvay** is an industrial material tracking and production readiness platform built on the **MERN** stack (**MongoDB, Express.js, React.js, Node.js**). It unifies procurement, suppliers, gate security, warehouse verification, inventory control, and manufacturing production planning inside a single auditable platform.

Samanvay solves a core manufacturing coordination gap: disconnected spreadsheets and paper gate logs often mask shortages, hide rejected or damaged stock inside usable counts, or inflate availability using unreceived Purchase Orders. Samanvay enforces a strict operational invariant across both API services and UI flows: **available inventory increases strictly when Warehouse Staff verify and atomically post accepted Goods Receipt (`GRN`) quantities**.

---

## 2. Final Feature List (25 Operational & Governance Modules)

- **Authentication & Security:** Bcrypt password hashing (`BCRYPT_SALT_ROUNDS=12`), signed `HS256` JWT stored in `HttpOnly` cookies (`samanvay_token`), login lockout after repeated failures, IP rate limiting, session invalidation (`tokenVersion`) on logout/password rotation/deactivation.
- **User Administration:** Admin-only account creation, updates, role/department assignment, activation/deactivation with last-active-admin protection and self-escalation prevention.
- **Master Data:** Supplier Master (with commercial term privacy by role and PO-eligibility checks) and Material Master (controlled UoMs, reference reorder/minimum thresholds without editable stock).
- **Procurement & Approval:** Multi-line Purchase Orders, automated tax/line totals, dual-control submission, approval, rejection/cancellation with mandatory reasons, and persistent `PurchaseOrderEvent` logs.
- **Inbound Logistics & Gate Security:** Supplier Dispatches linked to approved POs, Vehicle Gate Arrivals, inward Gate Verification checklists (vehicle, supplier, invoice/challan/E-way bill, discrepancies, forwarding to warehouse).
- **Warehouse Receipt & Quality:** Partial/full Goods Receipts (`GRN`), standalone Quality Inspections (`passed`, `partially_passed`, `failed`), Material Discrepancies (`quantity_shortage`, `quantity_excess`, `damaged_material`, etc.), and one-time atomic inventory posting.
- **Inventory & Immutable Ledger:** Warehouse-location stock tracking (`WarehouseLocation`), immutable `StockTransaction` ledger, manual adjustments (`adjustment_in` / `adjustment_out`), atomic inter-location transfers, and low/overstock identification.
- **Reservations & Production Readiness:** Stock reservations/releases/consumptions (`Available = Total - Reserved`), Production Requirements lifecycle, priority-ordered Production Readiness Calculation Engine (`ready`, `partially_ready`, `not_ready`) with zero double-counting, and Material Shortage action tracking linked to active POs.
- **Governance, Insights & Search:** 6 role-scoped Dashboards, 7 Operational Analytics tabs, 12 report categories with formula-safe CSV, Excel (`.xlsx`), and PDF exports, in-app Notifications, append-only `AuditLog`, centralized Application Settings, and RBAC-filtered Global Search across 10 collections.

---

## 3. MERN Technology Stack

| Layer | Technologies Used |
| --- | --- |
| **Database** | MongoDB / MongoDB Atlas (`rs0` Replica Set for multi-document ACID transactions), Mongoose `^8.10.0` |
| **Backend** | Node.js `>= 20`, Express `^4.21.2` (ES Modules), `jsonwebtoken`, `bcrypt`, `cookie-parser`, `helmet`, `cors`, `express-rate-limit`, `morgan`, `zod`, `exceljs`, `pdfkit` |
| **Frontend** | React `^19.0.0`, Vite `^6.1.0`, React Router `^7.2.0`, Tailwind CSS `^3.4.17`, Axios `^1.7.9`, Lucide React `^0.475.0`, Zod |
| **Testing & CI** | Vitest `^3.0.5`, Supertest `^7.0.0`, React Testing Library `^16.2.0`, Playwright `^1.51.0`, ESLint `^9.20.0`, GitHub Actions |

---

## 4. System Architecture

- **Frontend (`client/`):** Route-level code-split React 19 SPA (`React.lazy` + `Suspense`) communicating over credentialed HTTPS requests (`withCredentials: true`) configured via `VITE_API_BASE_URL`, with Vercel SPA rewrites in [client/vercel.json](../client/vercel.json).
- **Backend (`server/`):** Layered ES-module Express API exposing `/api/*` and versioned `/api/v1/*` routes protected by `helmet` CSP, CORS allowlist (`ALLOWED_ORIGINS`), IP rate limiters, NoSQL/prototype request sanitization, `authenticate` JWT + `tokenVersion` verification, RBAC (`requirePermission` / `requireRoles`), strict `.strict()` Zod validators, and centralized error handling.
- **Database & Concurrency (`server/models/`, `server/services/`):** 20 indexed Mongoose schemas using `.lean()` read paths (`applyLean`), shared inclusive date filtering (`buildDateRangeFilter`), conditional atomic updates, `withTransaction` ACID multi-document sessions on replica sets, and Mongoose pre-hooks blocking updates/deletes on `AuditLog` and `StockTransaction`.

---

## 5. Implemented User Roles

Defined in [roles.js](../server/config/roles.js) and [permissions.js](../server/config/permissions.js):

1. `admin` — Full platform governance: Users, Settings, Audit Logs, and all operational modules.
2. `purchase_manager` — Suppliers, Materials, Purchase Order drafting/submission, Supplier Dispatches, procurement analytics & reports.
3. `gate_staff` — Vehicle Gate Arrivals, security & document verification, forwarding to warehouse.
4. `warehouse_staff` — Goods Receipts, Quality Inspections, Discrepancies, GRN stock posting, Inventory locations/reservations/ledger.
5. `production_manager` — Production Requirements, stock reservations/allocations, Readiness Engine, Material Shortages.
6. `plant_manager` — Dual-control PO & Production Requirement approvals, cross-plant analytics, audit logs, dashboards, read-only Settings.

---

## 6. Main Business Workflow & Demonstration Path

```text
Purchase Order (Draft -> Pending Approval -> Approved)
  -> Supplier Dispatch (Prepared -> In Transit)
    -> Vehicle Gate Arrival -> Gate Verification (Docs & Vehicle Checked -> Forwarded)
      -> Goods Receipt (Counted) + Quality Inspection (Accepted vs Rejected/Damaged)
        -> Post GRN Once (Accepted Qty Only) -> Available Inventory & StockTransaction Ledger
          -> Stock Reservation / Consumption -> Production Readiness Engine -> Material Shortages
```

**Reproducible 14-Step Demonstration Seed:** Follow [DEMO_GUIDE.md](DEMO_GUIDE.md) (`DEMO_USER_PASSWORD="DemoEval#2026!" npm --prefix server run seed:demo`) to populate relationship-consistent `.demo@samanvay.local` accounts, 4 suppliers, 5 materials, 5 POs, dispatches, gate arrivals, draft and posted GRNs, quality inspections, discrepancies, inventory movements, production requirements (`ready` and `partially_ready`), material shortages, notifications, and audit logs.

---

## 7. Testing & CI Pipeline Summary

All automated checks ran cleanly after the final code changes (documented in detail in [FINAL_QA_REPORT.md](FINAL_QA_REPORT.md)):

| Suite | Result | Details |
| --- | --- | --- |
| **Backend ESLint (`npm --prefix server run lint`)** | Pass (`0`) | Clean across all Express/Mongoose modules |
| **Backend Unit & Integration (`npm --prefix server test`)** | Pass | `37 passed (37)` files, `212 passed (212)` tests |
| **Backend Real-MongoDB Integration (`npm --prefix server run test:integration`)** | Pass | `4 passed (4)` suites, `10 passed (10)` tests against ephemeral `rs0` replica set |
| **Frontend ESLint (`npm --prefix client run lint`)** | Pass (`0`) | Clean across `client/src` |
| **Frontend Vitest (`npm --prefix client test`)** | Pass | `30 passed (30)` files, `119 passed (119)` tests |
| **Frontend Vite Build (`npm --prefix client run build`)** | Pass | Built `client/dist` (`274.24 kB` entry / `83.30 kB` gzip) |
| **E2E Playwright Chrome (`npm --prefix e2e test`)** | Pass | `6 passed (6)` specs (`3.3m`) covering auth, core workflow, ledger/governance, and 35 routes across `320px`–`1920px` |
| **GitHub Actions CI ([ci.yml](../.github/workflows/ci.yml))** | Active | `backend`, `frontend`, and `e2e` (Chromium) jobs configured on `push`/`pull_request` to `main` (Run `#53338190228` verified `success`; QA run `#53345058346` Backend & Frontend `success` with Chromium E2E completing) |

---

## 8. Deployment & Repository Status

- **GitHub Repository URL:** https://github.com/PiyushJain0844/Samanvay *(Note: `origin` pushes to `PiyushJain0844/Samanvay.git`; no repository exists at `PiyushJain0844/samanvay-mern`, which returns HTTP 404.)*
- **GitHub Repository Metadata:** Public description is set; GitHub repository `topics` (`[]`) and `homepage` (`null`) require setting via GitHub repository web settings/owner PAT if desired.
- **Deployment Blueprints Ready:** [render.yaml](../render.yaml) (Render Node web service + `/api/health`) and [client/vercel.json](../client/vercel.json) (Vercel SPA rewrites) are configured, and `validateEnv({ NODE_ENV: 'production', ... })` passes cleanly.
- **Live Hosting Status (Pending External Account Provisioning):**
  - **Live Frontend URL (Vercel):** *Not yet deployed* (pending Vercel project connection & `VITE_API_BASE_URL`)
  - **Live Backend URL (Render):** *Not yet deployed* (pending Render service authorization, `CLIENT_URL`, `MONGODB_URI`, and `JWT_SECRET`)
  - **Live Database (MongoDB Atlas):** *Not yet connected* (pending Atlas cluster provisioning & IP allowlist)
  - See [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) for the exact step-by-step live deployment and verification procedure.

---

## 9. Known Limitations & Future Improvements

### Known Limitations
1. **Cross-Browser Host Execution (Edge/Firefox):** Inside the Windows execution sandbox, `msedge.exe` failed launch (`TransactNamedPipe` `0x6D`) and `firefox.exe` timed out (`180s`). Local Chrome E2E (`6/6`) and CI Linux Chromium E2E pass cleanly; Edge/Firefox should be verified on an unsandboxed Windows workstation via `npm --prefix e2e run test:browsers`.
2. **Deferred Major Dependency Upgrades (`npm audit`):** `npm audit` flags semver-major advisories (`mongoose` `8 -> 9`, `zod` `3 -> 4`, `vitest` `3 -> 5`, `exceljs`/`unzipper`, and dev-only `jsdom`/`parse5`), intentionally deferred to avoid breaking API changes during final stabilization.
3. **External Cloud Hosting Pending:** Vercel, Render, and MongoDB Atlas production instances require account login and secrets outside the local repository.

### Future Improvements
1. Migrate full-text keyword search in [searchService.js](../server/services/searchService.js) to MongoDB Atlas Search or `$text` indexes for large datasets.
2. Move derived threshold low/overstock filtering in `listInventory` into database-level `$lookup` + `$match` aggregations.
3. Plan dedicated major-version upgrades for `mongoose`, `zod`, `vitest`, and XLSX generation, plus optional email/webhook notification channels.
