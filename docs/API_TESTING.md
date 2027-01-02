# Samanvay – Backend API Testing & Integration Strategy

## 1. Overview & Tooling

Samanvay uses **Vitest** and **Supertest** (`server/package.json`) to run two complementary layers of automated verification:

1. **Unit & Mocked Contract Tests (`server/tests/*.test.js`):** Fast, isolated service, validator, middleware, model, and transaction/concurrency contract tests (32 suites covering auth, RBAC, security hardening, DB helpers, models, transaction abort/commit behavior, CAS concurrency conflicts, and API response formatting).
2. **Real-Database API Integration Tests (`server/tests/integration/*.integration.test.js`):** Full-stack HTTP integration suites hitting Express (`server/app.js`) -> Zod validators -> JWT cookie auth -> RBAC permission middleware -> services -> Mongoose schemas -> a **real isolated MongoDB replica set (`rs0`)** instance.

---

## 2. Test Environment & Database Isolation

Integration tests never connect to development or production databases:

- **Harness (`server/tests/integration/setupTestDb.js`):**
  - Enforces `NODE_ENV=test`, `COOKIE_SECURE=false`, and generates an ephemeral runtime 32-byte `JWT_SECRET` when unset (zero hardcoded production credentials).
  - Supports **either**:
    1. **External Isolated Test DB (`MONGODB_TEST_URI`):** When configured in `server/.env.test` or environment variables (see `server/.env.test.example`), strictly validates that the target database name contains `"test"` (case-insensitive) and appends a worker-unique suffix (`_${VITEST_POOL_ID || process.pid}`) before connecting.
    2. **Automatic Ephemeral Local MongoDB Replica Set:** When `MONGODB_TEST_URI` is unset, automatically locates the installed `mongod` binary (`MONGOD_PATH` or standard OS install paths), boots an isolated `mongod --replSet rs0` instance on an ephemeral localhost port using a temporary OS `dbpath`, initializes `rs0` (`replSetInitiate`), syncs Mongoose indexes, clears all collections between tests (`clearTestDatabase`), and drops/removes temporary storage on teardown (`stopTestDatabase`).

---

## 3. Running Tests

From the workspace root (`Samanvay/`) or inside `server/`:

```bash
# Lint backend source and tests
npm --prefix server run lint

# Run unit + mocked suites alongside default Vitest discovery
npm --prefix server run test

# Run dedicated sequential real-MongoDB integration suites (fileParallelism: false)
npm --prefix server run test:integration

# Run complete backend unit + sequential integration pipeline
npm --prefix server run test:all
```

---

## 4. API Module & Business Rule Coverage

| Suite File | Modules Covered | Key Verification Scope |
| --- | --- | --- |
| `01-auth-users-masters.integration.test.js` | **1.** Auth & Users (`/api/auth`, `/api/users`, `/api/health`)<br>**2.** Suppliers (`/api/suppliers`)<br>**3.** Material Master (`/api/materials`) | Login/logout cookies, password rotation, Admin CRUD, duplicate email/code (`409`), last-active-admin lock (`403`), inactive login block, supplier/material filters & status checks, negative stock threshold validation (`400`), direct stock field rejection, DB error (`500`). |
| `02-procurement-gate-warehouse.integration.test.js` | **4.** Purchase Orders (`/api/purchase-orders`)<br>**5.** Supplier Dispatches (`/api/dispatches`)<br>**6.** Gate Arrivals & Verification (`/api/gate-arrivals`)<br>**7.** Goods Receipts (`/api/goods-receipts`)<br>**8.** Quality Inspections & Discrepancies (`/api/quality-inspections`, `/api/discrepancies`) | PO approval lifecycle & rejection reasons, supplier/material active guards, invalid state transitions (`422`), dispatch supplier mismatch, gate checklist verification & forward lock, GRN quantity reconciliation (`accepted + rejected + damaged === received`), draft/rejected/damaged stock exclusion, real replica-set GRN posting (`goods_receipt_in` ledger + PO counters), duplicate GRN posting block (`409`), post-GRN inspection lock, invalid IDs (`400`) & missing IDs (`404`). |
| `03-inventory-production-shortages.integration.test.js` | **9.** Inventory & Ledger (`/api/inventory`)<br>**10.** Reservations & Allocation (`/api/inventory/reservations`)<br>**11.** Production Requirements (`/api/production-requirements`)<br>**12.** Production Readiness (`/api/production-readiness`)<br>**13.** Material Shortages (`/api/shortages`) | Storage locations, manual adjustment idempotency (`409`), negative-stock & over-reservation prevention (`422`), cross-location conservation transfers, partial/full reservation release & consumption ledger accuracy, Plant Manager approval gate, multi-requirement anti-double-counting readiness, exclusion of unposted PO/GRN stock from readiness, shortage sync/assignment/resolution. |
| `04-analytics-reports-governance-search.integration.test.js` | **14.** Dashboards & Analytics (`/api/dashboard`, `/api/analytics`)<br>**15.** Reports & Exports (`/api/reports`)<br>**16.** Notifications (`/api/notifications`)<br>**17.** Audit Logs (`/api/audit-logs`)<br>**18.** Settings (`/api/settings`)<br>**19.** Global Search (`/api/search`) | Role-scoped dashboards across all 6 roles, all 7 analytics endpoints + RBAC, report previews, CSV/Excel (`.xlsx` PK signature)/PDF (`%PDF` signature) exports, notification ownership boundaries (`403`), sanitized immutable audit trails, Admin-only settings mutation validation (`400`/`403`), and permission-filtered global search. |

---

## 5. Scenario Matrix Covered Across Integration Suites

- **Happy-path CRUD & Workflows:** Complete lifecycle transitions from `Supplier` -> `Material` -> `PO` -> `Dispatch` -> `GateArrival` -> `GateVerification` -> `GoodsReceipt` -> `QualityInspection` -> `Inventory` -> `StockReservation` -> `ProductionReadiness` -> `MaterialShortage`.
- **Input Validation (`400`):** Missing required fields, invalid ObjectId formats, invalid date orderings, invalid pagination sizes, negative stock thresholds, strict schema unknown keys.
- **Business & Transition Rules (`422`):** Draft-to-approved jumps, forwarding unverified gate arrivals, unbalanced GRN quantities, posting rejected/damaged stock, adjusting below reserved quantities, modifying locked records.
- **Conflicts & Duplicates (`409`):** Duplicate emails, supplier/material codes, PO/dispatch/GRN numbers, duplicate GRN posting, duplicate `idempotencyKey` retries.
- **Security & Access Control (`401` / `403`):** Unauthenticated denials and role/permission matrix boundaries across all 6 Samanvay roles.
- **Resilience (`404` / `500`):** Missing record lookups and mocked database errors returning sanitized JSON contracts without stack traces.

---

## 6. Known Limitations

1. **Vitest Integration Execution Time & `mongod` Binary Requirement:** If `MONGODB_TEST_URI` is not set, local runs require a MongoDB Server (`mongod`) binary on `PATH` or installed in standard OS directories (`MONGOD_PATH` override supported). In CI environments without local `mongod`, provide `MONGODB_TEST_URI` pointing to an ephemeral replica-set container or dedicated test cluster.
2. **Database Error (`500`) Simulation:** Forced database outages inside integration suites spy selectively on Mongoose read queries (such as `Supplier.find` or `Material.countDocuments`) to verify sanitized `500` error responses while keeping all write paths backed by real MongoDB operations.
3. **Rate Limiting in Test Mode:** Standard `express-rate-limit` middleware bypasses throttling automatically when `NODE_ENV=test` unless `FORCE_RATE_LIMIT=true` is explicitly set (rate-limiting behavior itself is verified separately in `tests/security.test.js`).
