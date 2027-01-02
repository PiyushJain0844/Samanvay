# Samanvay – REST API Design

## 1. General Conventions

- **Base URL:** `/api/v1` (also aliased at `/api`)
- **Content Type:** `application/json` (except report export endpoints returning `text/csv`, `.xlsx`, or `.pdf`).
- **Authentication:** `HttpOnly` signed JWT cookie (`samanvay_token`) issued on `/api/v1/auth/login` (with optional `Authorization: Bearer <token>` header fallback for programmatic API clients).
- **Idempotency:** Critical stock-posting, adjustment, and reservation mutations enforce deterministic idempotency keys where applicable.
- **Pagination & Sorting Query Params:** `?page=1&limit=20&sortBy=createdAt&sortOrder=desc&search=<term>` (`limit` capped at `100`).
- **Date Filters:** ISO 8601 UTC strings (`fromDate=2026-01-01T00:00:00.000Z&toDate=2026-01-31T23:59:59.999Z`).

### 1.1 Standard Success Response Envelope

```json
{
  "success": true,
  "message": "Goods receipt posted successfully",
  "data": {
    "id": "67c1f2a3e4b0c9d1a2b3c4d5",
    "grnNumber": "GRN-2026-0042",
    "status": "POSTED",
    "isPosted": true
  },
  "meta": {
    "requestId": "req_9f8a7b6c5d",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 148,
      "totalPages": 8
    }
  }
}
```
*(`meta.pagination` is included only on list endpoints.)*

### 1.2 Standard Error Response Envelope

```json
{
  "success": false,
  "error": {
    "code": "GRN_ALREADY_POSTED",
    "message": "This goods receipt has already been posted to inventory.",
    "details": [],
    "requestId": "req_9f8a7b6c5d"
  }
}
```

### 1.3 Common Machine-Readable Error Codes

| HTTP Status | Code | Meaning |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Zod schema validation failed (`details` lists field paths & reasons). |
| `400` | `INVALID_ID` | Malformed MongoDB ObjectId parameter. |
| `401` | `AUTH_REQUIRED` | Missing or malformed Bearer token. |
| `401` | `TOKEN_EXPIRED` | Access token expired (client triggers refresh). |
| `401` | `INVALID_CREDENTIALS` | Wrong email or password. |
| `401` | `TOKEN_REUSE_DETECTED` | Revoked refresh token reused; token family invalidated. |
| `403` | `FORBIDDEN` | Authenticated user lacks required role permission. |
| `403` | `ACCOUNT_LOCKED` | Account temporarily locked due to repeated failed logins. |
| `404` | `NOT_FOUND` | Requested resource does not exist. |
| `409` | `CONFLICT` | Duplicate unique field (e.g., email, SKU, supplier code). |
| `409` | `GRN_ALREADY_POSTED` | Attempt to post a GRN that is already posted (**BR-06**). |
| `409` | `INSUFFICIENT_AVAILABLE_STOCK` | Cannot reserve/issue more than freely available stock (**BR-08**, **BR-09**). |
| `409` | `OPTIMISTIC_LOCK_CONFLICT` | Concurrent update detected; retry with refreshed record. |
| `422` | `INVALID_STATE_TRANSITION` | Requested workflow action is invalid from current status. |
| `422` | `QTY_RECONCILIATION_MISMATCH` | `receivedQty !== acceptedQty + rejectedQty + damagedQty`. |
| `422` | `EXCESS_APPROVAL_REQUIRED` | Excess quantity requires approval before posting. |
| `429` | `RATE_LIMITED` | Too many requests from IP/account. |
| `500` | `INTERNAL_ERROR` | Unexpected server failure (no stack trace leaked). |

---

## 2. Endpoint Catalog

### 2.1 Health & System
| Method | Endpoint | Auth / Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Liveness & MongoDB replica-set connectivity check. |
| `GET` | `/bootstrap` | Authenticated | Non-sensitive app config (plant name, currency, prefixes, user permissions). |

### 2.2 Authentication & Profile (`/auth`)
| Method | Endpoint | Auth / Permission | Purpose |
| --- | --- | --- | --- |
| `POST` | `/auth/login` | Public (rate-limited) | Verify credentials; return access JWT + set HttpOnly refresh cookie. |
| `POST` | `/auth/refresh` | Refresh Cookie | Rotate refresh token & issue new access JWT. |
| `POST` | `/auth/logout` | Refresh Cookie / Auth | Revoke refresh token & clear cookie. |
| `GET` | `/auth/me` | Authenticated | Return current user profile and resolved permissions. |
| `PATCH` | `/auth/change-password` | Authenticated | Change own password (verifies current password). |

### 2.3 User Management (`/users`)
| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/users` | `users:read` | List users (filter by role, status, search). |
| `GET` | `/users/:id` | `users:read` | Get user details. |
| `POST` | `/users` | `users:create` | Create user account & assign role. |
| `PATCH` | `/users/:id` | `users:update` | Update name, role, department, status (deactivating revokes sessions). |
| `POST` | `/users/:id/reset-password` | `users:update` | Admin resets temporary password (`mustChangePassword: true`). |
| `POST` | `/users/:id/unlock` | `users:unlock` | Unlock locked user account. |

### 2.4 Suppliers (`/suppliers`)
| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/suppliers` | `suppliers:read` / `read_basic` | Paginated supplier list (fields projected by permission). |
| `GET` | `/suppliers/:id` | `suppliers:read` / `read_basic` | Supplier profile. |
| `POST` | `/suppliers` | `suppliers:create` | Create supplier. |
| `PATCH` | `/suppliers/:id` | `suppliers:update` | Update supplier details or status (`ACTIVE`/`INACTIVE`/`BLOCKED`). |

### 2.5 Materials Master (`/api/materials` and `/api/v1/materials`)
*No stock quantities accepted/stored on Material Master; no permanent `DELETE` endpoint exposed.*

| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/materials` | `materials:read` | Paginated list supporting `search` (code/name/sub-category), `category`, `status`, `supplierId`, `sortBy`, `sortOrder`. Masks `standardUnitPrice` for non-pricing roles. |
| `GET` | `/materials/:id` | `materials:read` | Material details with populated `preferredSupplier` & `alternativeSuppliers` and specifications. |
| `POST` | `/materials` | `materials:manage` (`admin`, `purchase_manager`) | Create material SKU; validates UoM, thresholds, unique code, and supplier references. |
| `PATCH` | `/materials/:id` | `materials:manage` | Update material details, thresholds, specs, or supplier references. |
| `PATCH` | `/materials/:id/status` | `materials:manage` | Activate/deactivate material (`active`/`inactive`); inactive materials are blocked from new POs. |

### 2.6 Purchase Orders (`/purchase-orders`)
*Never mutates inventory (**BR-01**).*

| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/purchase-orders` | `po:read` / `po:read_no_price` | List POs (filter by status, supplier, overdue, material). |
| `GET` | `/purchase-orders/:id` | `po:read` / `po:read_no_price` | PO details with lines, linked dispatches, gate entries & GRNs. |
| `POST` | `/purchase-orders` | `po:create` | Create `DRAFT` PO. |
| `PATCH` | `/purchase-orders/:id` | `po:update` | Edit `DRAFT` PO only. |
| `POST` | `/purchase-orders/:id/submit` | `po:submit` | Submit `DRAFT` → `PENDING_APPROVAL` (or auto-approve per setting). |
| `POST` | `/purchase-orders/:id/approve` | `po:approve` | Approve PO (`PENDING_APPROVAL` → `APPROVED`). |
| `POST` | `/purchase-orders/:id/reject` | `po:approve` | Return PO to `DRAFT` or cancel with reason. |
| `POST` | `/purchase-orders/:id/issue` | `po:issue` | Issue approved PO to supplier (`APPROVED` → `ISSUED`). |
| `POST` | `/purchase-orders/:id/close` | `po:close` | Close `FULLY_RECEIVED` or short-close `PARTIALLY_RECEIVED` with reason. |
| `POST` | `/purchase-orders/:id/cancel` | `po:cancel` | Cancel PO (blocked if any GRN posted). |

### 2.7 Supplier Dispatches (`/dispatches`)
*Never mutates inventory (**BR-02**).*

| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/dispatches` | `dispatches:read` | List dispatches (filter by status, PO, supplier, ETA, vehicle). |
| `GET` | `/dispatches/:id` | `dispatches:read` | Dispatch details. |
| `POST` | `/dispatches` | `dispatches:create` | Record advance dispatch against an issued PO. |
| `PATCH` | `/dispatches/:id` | `dispatches:update` | Update ETA/vehicle/driver before arrival. |
| `POST` | `/dispatches/:id/mark-in-transit` | `dispatches:update` | Transition `SCHEDULED` → `IN_TRANSIT`. |
| `POST` | `/dispatches/:id/cancel` | `dispatches:cancel` | Cancel dispatch (only before gate arrival). |

### 2.8 Vehicle Gate Arrivals (`/gate-arrivals`)
*Never mutates inventory (**BR-03**).*

| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/gate-arrivals` | `gate:read` | List gate entries (filter by status, date, vehicle, flagged). |
| `GET` | `/gate-arrivals/expected` | `gate:read` | Queue of `IN_TRANSIT` / `SCHEDULED` dispatches expected today. |
| `GET` | `/gate-arrivals/:id` | `gate:read` | Gate arrival details. |
| `POST` | `/gate-arrivals` | `gate:create` | Log vehicle arrival (linked to dispatch or unscheduled flagged). |
| `PATCH` | `/gate-arrivals/:id/verify` | `gate:update` | Complete security check, seal check, and dock assignment. |
| `POST` | `/gate-arrivals/:id/send-to-warehouse` | `gate:update` | Hand vehicle off to warehouse unloading queue. |
| `POST` | `/gate-arrivals/:id/reject` | `gate:update` | Reject delivery at gate with reason. |
| `POST` | `/gate-arrivals/:id/exit` | `gate:exit` | Record vehicle exit time & complete gate entry. |

### 2.9 Goods Receipts (`/goods-receipts`)
*Only `/post` increases available inventory (**BR-04**, **BR-05**, **BR-06**).*

| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/goods-receipts` | `grn:read` | List GRNs (filter by status, PO, supplier, date, discrepancies). |
| `GET` | `/goods-receipts/:id` | `grn:read` | GRN detail with line variance summary & linked discrepancies. |
| `POST` | `/goods-receipts` | `grn:create` | Create `DRAFT` GRN from gate arrival or PO. |
| `PATCH` | `/goods-receipts/:id` | `grn:update` | Update counts/inspection notes (only `DRAFT` / `UNDER_INSPECTION`). |
| `POST` | `/goods-receipts/:id/verify` | `grn:verify` | Validate math & transition to `VERIFIED`. |
| `POST` | `/goods-receipts/:id/post` | `grn:post` + `Idempotency-Key` | **Transactional:** Post accepted stock, quarantine buckets, ledger, discrepancies, PO sync, audit & notifications. |
| `POST` | `/goods-receipts/:id/cancel` | `grn:cancel` | Cancel unposted GRN (`DRAFT` / `UNDER_INSPECTION`). |

### 2.10 Material Discrepancies (`/discrepancies`)
| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/discrepancies` | `discrepancies:read` | List discrepancies (filter by type, status, severity, supplier). |
| `GET` | `/discrepancies/:id` | `discrepancies:read` | Discrepancy detail & linked GRN/PO. |
| `PATCH` | `/discrepancies/:id` | `discrepancies:manage` | Update status (`UNDER_REVIEW`, `PENDING_SUPPLIER`), assignee, notes. |
| `POST` | `/discrepancies/:id/resolve` | `discrepancies:resolve` | Record resolution (`CREDIT_NOTE`, `REPLACEMENT_EXPECTED`, `SHORT_CLOSED`). |
| `POST` | `/discrepancies/:id/approve-excess` | `grn:approve_excess` | Approve excess receipt posting (transactional `EXCESS_ACCEPT_IN`). |
| `POST` | `/discrepancies/:id/disposition` | `discrepancies:disposition` | Physical RTV/scrap removal from `damagedQuarantineQty`/`rejectedQty`. |
| `POST` | `/discrepancies/:id/waive` | `discrepancies:approve_waiver` | Plant Manager waiver/write-off with mandatory reason. |

### 2.11 Inventory & Stock Adjustments (`/inventory`)
| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/inventory` | `inventory:read` | Live stock balances (`onHandQty`, `reservedQty`, `availableQty`, `damagedQuarantineQty`, `rejectedQty`, plus read-only incoming pipeline summary). |
| `GET` | `/inventory/:materialId` | `inventory:read` | Detailed material stock breakdown, active reservations, and incoming pipeline. |
| `GET` | `/inventory/adjustments` | `inventory:read` | List manual stock adjustment requests. |
| `POST` | `/inventory/adjustments` | `inventory:adjust_request` | Create `PENDING_APPROVAL` adjustment request with mandatory reason. |
| `POST` | `/inventory/adjustments/:id/approve` | `inventory:adjust_approve` + `Idempotency-Key` | Atomically apply adjustment + write ledger + audit log. |
| `POST` | `/inventory/adjustments/:id/reject` | `inventory:adjust_approve` | Reject adjustment request with reason. |

### 2.12 Stock Transaction Ledger (`/stock-transactions`)
*Strictly read-only; no POST/PATCH/DELETE exposed (**BR-07**).*

| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/stock-transactions` | `ledger:read` / `read_scoped` | Filterable, paginated immutable ledger. |
| `GET` | `/stock-transactions/:id` | `ledger:read` / `read_scoped` | Single ledger entry details. |
| `GET` | `/stock-transactions/export` | `reports:ledger` | Export filtered ledger as sanitized CSV. |

### 2.13 Production Requirements & Readiness (`/production-requirements`)
| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/production-requirements` | `production:read` | List requirements (filter by status, readiness, priority, date). |
| `GET` | `/production-requirements/:id` | `production:read` | Detail view with lines, reservations, shortages & latest readiness. |
| `POST` | `/production-requirements` | `production:create` | Create `DRAFT` production requirement. |
| `PATCH` | `/production-requirements/:id` | `production:update` | Edit `DRAFT` requirement. |
| `POST` | `/production-requirements/:id/submit` | `production:create` | Submit requirement for readiness check. |
| `POST` | `/production-requirements/:id/evaluate-readiness` | `readiness:evaluate` | Run live readiness calculation strictly from `availableQty` (**BR-08**). |
| `POST` | `/production-requirements/:id/reserve` | `reservations:manage` + `Idempotency-Key` | Atomically reserve available stock (**BR-09**). |
| `POST` | `/production-requirements/:id/release-reservations` | `reservations:manage` | Release active reserved stock back to available. |
| `POST` | `/production-requirements/:id/issue` | `inventory:issue` + `Idempotency-Key` | Warehouse issues reserved material (`PRODUCTION_ISSUE`). |
| `POST` | `/production-requirements/:id/status` | `production:update` | Transition to `IN_PRODUCTION` or `COMPLETED`. |
| `POST` | `/production-requirements/:id/cancel` | `production:cancel` | Cancel requirement (auto-releases active reservations atomically). |

### 2.14 Material Shortages (`/shortages`)
| Method | Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/shortages` | `shortages:read` | List open/resolved shortages sorted by severity & due date. |
| `GET` | `/shortages/:id` | `shortages:read` | Shortage detail & linked requirement/PO. |
| `POST` | `/shortages` | `shortages:create` | Manually raise shortage alert. |
| `PATCH` | `/shortages/:id` | `shortages:update` | Update owner, status, notes. |
| `POST` | `/shortages/:id/link-po` | `shortages:link_po` | Link existing PO to shortage (`status: PO_RAISED`). |
| `POST` | `/shortages/:id/resolve` | `shortages:update` | Mark shortage resolved once verified stock covers need. |

### 2.15 Dashboards, Reports, Audit Logs, Notifications & Settings
| Domain | Method & Endpoint | Permission | Purpose |
| --- | --- | --- | --- |
| **Dashboards** | `GET /dashboards/summary` | Role-scoped `dashboard:*` | Returns KPIs and action queues tailored strictly to authenticated user's role. |
| **Reports** | `GET /reports/po-fulfillment` | `reports:po` | PO ordered vs. dispatched vs. accepted vs. pending (+ `?format=csv`). |
| | `GET /reports/supplier-performance` | `reports:supplier` | On-time %, average delay days, rejection %. |
| | `GET /reports/gate-turnaround` | `reports:gate` | Gate arrival → dock → exit turnaround durations. |
| | `GET /reports/grn-discrepancies` | `reports:grn` | Short/excess/damaged/rejected summary by supplier & material. |
| | `GET /reports/inventory-summary` | `reports:inventory` | Current stock breakdown (+ optional indicative value). |
| | `GET /reports/readiness-shortages` | `reports:readiness` | Readiness distribution & shortage aging. |
| | `GET /reports/audit-summary` | `reports:audit` | Audit event frequency & exception summary. |
| **Audit Logs** | `GET /audit-logs` | `audit:read_business` / `audit:read_security` | Read-only searchable audit trail (`auth` module events filtered out unless `audit:read_security`). |
| | `GET /audit-logs/:id` | `audit:read_business` | Audit entry with sanitized before/after diff. |
| **Notifications** | `GET /notifications` | `notifications:own` | Paginated notifications for current user + `unreadCount`. |
| | `PATCH /notifications/:id/read` | `notifications:own` | Mark single own notification read. |
| | `POST /notifications/read-all` | `notifications:own` | Mark all own notifications read. |
| **Settings** | `GET /settings` | `settings:read` | Fetch plant configuration. |
| | `PATCH /settings` | `settings:update` | Update plant configuration (writes `auditLogs`). |

---

## 3. Sample Key Request / Response Payloads

### 3.1 Post Goods Receipt (`POST /api/v1/goods-receipts/:id/post`)
Header: `Idempotency-Key: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d`

Response (`200 OK`):
```json
{
  "success": true,
  "message": "Goods receipt GRN-2026-0042 posted successfully",
  "data": {
    "grnId": "67c1f2a3e4b0c9d1a2b3c4d5",
    "grnNumber": "GRN-2026-0042",
    "status": "POSTED",
    "isPosted": true,
    "postedAt": "2026-03-10T09:42:15.120Z",
    "summary": {
      "totalAcceptedQty": 70,
      "totalDamagedQty": 5,
      "totalRejectedQty": 3,
      "totalShortQty": 2,
      "totalExcessQty": 0,
      "ledgerEntriesCreated": 3,
      "discrepanciesCreated": 3
    },
    "poStatus": "PARTIALLY_RECEIVED"
  },
  "meta": { "requestId": "req_01j8k2m" }
}
```

### 3.2 Evaluate Production Readiness (`POST /api/v1/production-requirements/:id/evaluate-readiness`)
Response (`200 OK`):
```json
{
  "success": true,
  "message": "Production readiness evaluated",
  "data": {
    "requirementId": "67c2a1b4e4b0c9d1a2b3c999",
    "requirementNumber": "PR-2026-0018",
    "readinessStatus": "PARTIALLY_READY",
    "evaluatedAt": "2026-03-10T10:15:00.000Z",
    "lines": [
      {
        "materialId": "67c10000e4b0c9d1a2b30001",
        "materialCode": "RM-STEEL-12",
        "unitOfMeasure": "KG",
        "requiredQty": 75,
        "alreadyIssuedQty": 0,
        "thisReqAllocatedQty": 0,
        "freeAvailableQty": 40,
        "effectiveAvailableQty": 40,
        "shortageQty": 35,
        "lineReadiness": "PARTIALLY_READY",
        "incomingPipeline": {
          "inTransitQty": 50,
          "atGateQty": 30,
          "pendingInspectionQty": 0,
          "earliestExpectedEta": "2026-03-12T00:00:00.000Z",
          "includedInReadiness": false
        }
      }
    ],
    "shortagesUpserted": 1
  },
  "meta": { "requestId": "req_01j8k9x" }
}
```
