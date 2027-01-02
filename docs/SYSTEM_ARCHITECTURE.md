# Samanvay – System Architecture

## 1. Architecture Overview

Samanvay follows a **modular monolith MERN stack architecture** written strictly in **JavaScript and JSX** (ES Modules `"type": "module"`). A modular monolith is chosen deliberately over microservices because critical manufacturing workflows—such as posting a Goods Receipt, segregating discrepancies, updating inventory, writing the ledger, and logging the audit event—require **strong ACID multi-document transactional consistency**, low operational overhead, and fast end-to-end testability.

### 1.1 High-Level System Diagram

```mermaid
flowchart TB
    subgraph ClientLayer["Client Tier (React.js + Vite + Tailwind CSS)"]
        UI["Role-Based SPA UI (JS / JSX)"]
        Router["React Router v7 (Lazy & Protected Routes)"]
        QueryState["Auth/Sidebar Context & Axios API Client"]
    end

    subgraph SecurityEdge["API Edge & Middleware (Express.js / Node.js)"]
        SecMW["Helmet, CORS, Sanitizer, Rate Limiter, Request ID"]
        AuthMW["HttpOnly JWT Auth & RBAC Middleware"]
        ValMW["Zod Request Validation Middleware"]
    end

    subgraph AppLayer["Backend Application Layers"]
        Ctrl["Controllers (HTTP Mapping)"]
        Svc["Domain Services (Business Rules & ACID Transactions)"]
        Audit["Audit & Notification Services"]
        Repo["Mongoose Models & Aggregation Queries"]
    end

    subgraph DataLayer["Data Tier"]
        Mongo["MongoDB Replica Set / Atlas (Collections + Transactions)"]
    end

    UI --> Router
    Router --> QueryState
    QueryState -->|"HTTPS JSON + HttpOnly Session Cookie"| SecMW
    SecMW --> AuthMW
    AuthMW --> ValMW
    ValMW --> Ctrl
    Ctrl --> Svc
    Svc --> Audit
    Svc --> Repo
    Audit --> Repo
    Repo -->|"Mongoose ODM / ClientSession"| Mongo
```

---

## 2. Technology Stack (MERN Compliant)

| Layer | Technology | Purpose |
| --- | --- | --- |
| **Runtime** | Node.js (v20 LTS or v22 LTS) | Backend JavaScript runtime (ESM). |
| **Backend Framework** | Express.js | REST API routing, middleware pipeline, error handling. |
| **Database** | MongoDB (v7+ Replica Set / Atlas) | Document database supporting multi-document ACID transactions. |
| **ODM** | Mongoose | Schema definition, validation, indexing, sessions, aggregations. |
| **Frontend Framework** | React.js (v19) with Vite | Fast SPA build, route code splitting (`React.lazy`), and modular JSX component UI. |
| **Routing** | React Router v7 | Nested layouts, role-guarded routes, deep linking from notifications & global search. |
| **HTTP Client** | Axios | Interceptors for credentialed cookies (`withCredentials: true`), 401 session expiry handling, standardized error parsing. |
| **Styling** | Tailwind CSS | Responsive utility-first enterprise UI design system. |
| **Charts (Reports/Dashboards)** | Zero-dependency SVG & CSS Charts (`AnalyticsCharts.jsx`) | Lightweight memoized bar, donut, and line charts inside dashboards and analytics. |
| **Exports** | `exceljs`, `pdfkit`, CSV generator | Bounded Excel (`.xlsx`), PDF, and CSV report exports. |
| **Icons** | Lucide React | Consistent operational icon set. |
| **Validation** | Zod | Strict runtime schema validation for request body, params, query, environment, and forms. |
| **Auth & Security** | `bcrypt`, `jsonwebtoken`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit` | Password hashing, HS256 JWT HttpOnly cookies (`samanvay_token`), HTTP hardening, brute-force protection. |
| **Logging** | `morgan` (`requestLogger.js`) | Structured HTTP request logging with correlation `requestId`. |
| **Testing** | Vitest, React Testing Library, Supertest, Playwright | Unified JS unit, real-MongoDB integration, and Chrome/Edge/Firefox E2E testing. |
| **Code Quality** | ESLint | Static analysis and JS/JSX lint checks across `client/` and `server/`. |

> **Explicit Exclusions:** No TypeScript, Python, Flask, FastAPI, SQL databases, GraphQL, message brokers (Kafka/RabbitMQ), or AI/ML services.

---

## 3. Repository & Directory Structure

Single repository with cleanly separated `client/` and `server/` packages (plus `docs/`):

```text
Samanvay/
├── docs/                           # Architecture & requirements documentation
├── client/                         # React + Vite + Tailwind CSS (JS / JSX)
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── tailwind.config.js
│   └── src/
│       ├── main.jsx
│       ├── App.jsx
│       ├── api/                    # Axios instance & domain API modules
│       │   ├── axiosClient.js
│       │   ├── authApi.js
│       │   ├── purchaseOrdersApi.js
│       │   ├── dispatchesApi.js
│       │   ├── gateArrivalsApi.js
│       │   ├── goodsReceiptsApi.js
│       │   ├── inventoryApi.js
│       │   ├── productionApi.js
│       │   └── ...
│       ├── components/             # Reusable UI primitives & shared domain widgets
│       │   ├── ui/                 # Button, Input, Select, Modal, Badge, Table, Pagination, Drawer
│       │   ├── layout/             # AppShell, Sidebar, Topbar, NotificationBell, Breadcrumbs
│       │   └── common/             # StatusBadge, EmptyState, ConfirmDialog, ErrorBoundary, LoadingSkeleton
│       ├── context/                # AuthContext, ToastContext, SettingsContext
│       ├── hooks/                  # useAuth, usePermission, useDebounce, usePagination, useNotifications
│       ├── pages/                  # Route-level views grouped by module
│       │   ├── auth/
│       │   ├── dashboard/
│       │   ├── users/
│       │   ├── suppliers/
│       │   ├── materials/
│       │   ├── purchaseOrders/
│       │   ├── dispatches/
│       │   ├── gateArrivals/
│       │   ├── goodsReceipts/
│       │   ├── discrepancies/
│       │   ├── inventory/
│       │   ├── ledger/
│       │   ├── production/
│       │   ├── shortages/
│       │   ├── reports/
│       │   ├── auditLogs/
│       │   └── settings/
│       ├── routes/                 # AppRouter.jsx, ProtectedRoute.jsx, RoleRoute.jsx
│       ├── utils/                  # permissions.js, formatters.js, validators.js, csv.js
│       └── test/                   # Vitest + React Testing Library setup & tests
└── server/                         # Node.js + Express.js + Mongoose (JS ESM)
    ├── package.json
    ├── .env.example
    └── src/
        ├── server.js               # Bootstrap, DB connect, graceful shutdown
        ├── app.js                  # Express app composition (middleware + routes)
        ├── config/                 # env.js (Zod-validated), db.js, logger.js, cors.js
        ├── constants/              # roles.js, permissions.js, enums.js, errorCodes.js
        ├── middleware/
        │   ├── requestId.js
        │   ├── authMiddleware.js
        │   ├── rbacMiddleware.js
        │   ├── validateRequest.js
        │   ├── rateLimiters.js
        │   ├── idempotencyMiddleware.js
        │   └── errorHandler.js
        ├── modules/                # Feature modules (route + validation + controller + service + model)
        │   ├── auth/
        │   ├── users/
        │   ├── suppliers/
        │   ├── materials/
        │   ├── purchaseOrders/
        │   ├── dispatches/
        │   ├── gateArrivals/
        │   ├── goodsReceipts/
        │   ├── discrepancies/
        │   ├── inventory/
        │   ├── stockTransactions/
        │   ├── productionRequirements/
        │   ├── readiness/
        │   ├── shortages/
        │   ├── dashboards/
        │   ├── reports/
        │   ├── auditLogs/
        │   ├── notifications/
        │   └── settings/
        ├── shared/                 # counterService.js, transactionHelper.js, csvExporter.js, AppError.js, pagination.js
        ├── seed/                   # Idempotent dev/demo seed scripts (roles, admin, sample master data)
        └── tests/                  # Integration & unit tests (Vitest + Supertest + mongodb-memory-server)
```

### Module Organization Rationale
Each backend module in `server/src/modules/<domain>/` colocates:
- `<domain>.model.js` — Mongoose schema & indexes
- `<domain>.validation.js` — Zod schemas (`create`, `update`, `query`, `params`)
- `<domain>.service.js` — Pure business rules, state transitions, DB transactions
- `<domain>.controller.js` — Extracts HTTP input, invokes service, formats standard JSON response
- `<domain>.routes.js` — Express Router wiring auth, RBAC, validation, and controller

This vertical-slice modular layout prevents massive monolithic `controllers/` or `services/` folders and keeps changes localized.

---

## 4. Frontend Architecture

### 4.1 Routing & Role-Based UI
- Public route: `/login` (redirects authenticated users to `/dashboard`).
- Protected layout shell (`AppShell`): Sidebar (items dynamically filtered by user role permissions), Topbar (global search/quick jump, Notification Bell, user menu), and main content outlet.
- `<RoleRoute allowedRoles={[...]} />` prevents accidental navigation to unauthorized screens and displays a clean `403 Access Denied` screen. **Security remains strictly enforced by the backend.**

### 4.2 Axios Client & Token Refresh Flow
- Access token lives **in memory** inside `AuthContext` (never `localStorage`, minimizing XSS token theft).
- Refresh token lives exclusively in an **`HttpOnly; SameSite=Strict; Secure`** cookie scoped to `/api/v1/auth`.
- On initial page load, `AuthProvider` silently calls `POST /api/v1/auth/refresh` to hydrate session state.
- An Axios response interceptor catches `401 TOKEN_EXPIRED`, queues concurrent failed requests behind a single refresh call (preventing refresh stampedes), updates the in-memory access token, and replays queued requests. If refresh fails, it clears state and navigates to `/login`.

### 4.3 Enterprise UI Patterns
- Consistent status badge palette across workflows (e.g., Draft = Slate, Pending/In-Transit = Blue/Amber, Ready/Posted/Accepted = Emerald, Partial/Warning/Short = Orange, Not Ready/Rejected/Damaged/Critical = Rose).
- Clear visual distinction on Production Readiness screens between **Usable Available Stock** (`availableQty`) and **Incoming Pipeline** (`inTransitQty`, `atGateQty`, `pendingInspectionQty`) so users never confuse ETA material with usable stock.
- Reusable server-paginated DataTable with sorting, filter bar, loading skeletons, empty states, and confirmation modals for irreversible actions (such as posting a GRN or approving a stock adjustment).
- Field-level validation errors mapped directly from backend Zod `details[]` into form controls.

---

## 5. Backend Layered Architecture & Service Layer Rules

```text
HTTP Request
  -> requestId + Helmet + CORS + Body Parser (size-limited) + Rate Limiter
  -> authMiddleware (verify JWT, check active user)
  -> rbacMiddleware (verify role/permission matrix)
  -> validateRequest (Zod parse body/query/params; strip unknown fields)
  -> controller (thin: maps req -> service DTO -> HTTP response)
  -> service (business rules, state machine checks, MongoDB transactions, ledger + audit + notifications)
  -> model (Mongoose schema constraints, unique indexes, optimistic version checks)
  -> errorHandler (maps AppError / Mongoose / Zod errors -> consistent envelope)
```

### Strict Service Layer Rules
1. Controllers never import Mongoose models directly and never contain business math or transaction boilerplate.
2. Only `inventory.service.js` and `stockTransaction.service.js` mutate `inventoryBalances` or insert into `stockTransactions`. All other modules (`goodsReceipts`, `productionRequirements`, `discrepancies`) **must** invoke those domain services and pass the active MongoDB `session`.
3. Every cross-module write that updates quantities passes an explicit `ClientSession` from `withTransaction(async (session) => { ... })`.
4. Response projections explicitly omit sensitive fields (`passwordHash`, refresh tokens, internal notes) and hide pricing fields from roles without pricing permission (`GATE_STAFF`, `WAREHOUSE_STAFF`, `PRODUCTION_MANAGER`).

---

## 6. Authentication & Authorization Flow

```mermaid
sequenceDiagram
    participant U as User Browser
    participant FE as React App
    participant API as Express API
    participant DB as MongoDB

    U->>FE: Enter email and password
    FE->>API: POST /api/v1/auth/login
    API->>DB: Find user by email
    API->>API: Check status, lockUntil, bcrypt.compare()
    alt Invalid credentials
        API->>DB: Increment failedLoginAttempts (lock if threshold hit)
        API->>DB: Write auditLogs (LOGIN_FAILED)
        API-->>FE: 401 INVALID_CREDENTIALS
    else Valid credentials
        API->>API: Sign Access JWT (15m) and Refresh Token (7d)
        API->>DB: Store SHA-256 hash of Refresh Token in refreshTokens
        API->>DB: Reset failedLoginAttempts, update lastLoginAt
        API->>DB: Write auditLogs (LOGIN_SUCCESS)
        API-->>FE: 200 { accessToken, user } + Set-Cookie (HttpOnly refresh)
    end

    Note over FE,API: Protected API Call
    FE->>API: GET /api/v1/goods-receipts (Bearer accessToken)
    API->>API: authMiddleware verifies JWT + user active
    API->>API: rbacMiddleware checks permission key
    API-->>FE: 200 OK (or 401/403)

    Note over FE,API: Token Rotation on Refresh
    FE->>API: POST /api/v1/auth/refresh (HttpOnly Cookie)
    API->>DB: Lookup hashed token; check revokedAt and expiry
    alt Token reused after revocation
        API->>DB: Revoke all refresh tokens for user (breach response)
        API-->>FE: 401 TOKEN_REUSE_DETECTED
    else Valid refresh token
        API->>DB: Mark old token revoked, insert new hashed token
        API-->>FE: 200 { accessToken } + rotated HttpOnly cookie
    end
```

### RBAC Design
- Permissions are defined declaratively as `module:action` constants in `server/src/constants/permissions.js` (e.g., `po:approve`, `grn:post`, `inventory:adjust_approve`, `readiness:evaluate`).
- Roles map to explicit permission arrays (deny-by-default).
- `requirePermission('grn:post')` middleware checks the authenticated user's role permissions on every route.
- Resource-level checks run inside services where needed (e.g., `grnRequireDualVerification`: verifier cannot equal creator; user can only mark *their own* notifications as read).

---

## 7. Database Transaction Strategy (Critical Inventory Operations)

All inventory-affecting workflows execute inside a single MongoDB multi-document ACID transaction using a shared helper:

```js
// Conceptual pattern in server/src/shared/transactionHelper.js
export async function withTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(
      async () => {
        result = await fn(session);
      },
      {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
        readPreference: 'primary',
      }
    );
    return result;
  } finally {
    await session.endSession();
  }
}
```

### Operations Requiring Multi-Document Transactions

| Operation | Collections Updated Atomically in Same Session | Duplicate/Race Protection |
| --- | --- | --- |
| **Post Goods Receipt (`POST /goods-receipts/:id/post`)** | `goodsReceipts` (flip to `POSTED`, `isPosted: true`), `inventoryBalances` (`$inc` `onHandQty`/`availableQty`/`damagedQuarantineQty`/`rejectedQty`), `stockTransactions` (insert immutable rows), `materialDiscrepancies` (insert short/excess/damaged/rejected), `purchaseOrders` (update line totals & status), `dispatches` & `gateArrivals` (status sync), `auditLogs`, `notifications` | Conditional update `{ _id, status: 'VERIFIED', isPosted: false }` returns null → `409 GRN_ALREADY_POSTED`; unique ledger index `(referenceType, referenceId, materialId, bucket, transactionType)`. |
| **Reserve Stock for Production** | `stockReservations` (insert active), `inventoryBalances` (`$inc` `reservedQty`, `-availableQty`), `productionRequirements` (update `allocatedQty` & status), `stockTransactions` (`RESERVATION`), `auditLogs` | Atomic query filter `availableQty >= reserveQty` inside transaction prevents over-allocation under concurrent requests. |
| **Release Reservation** | `stockReservations` (mark `RELEASED`), `inventoryBalances` (`-reservedQty`, `+availableQty`), `productionRequirements`, `stockTransactions` (`RESERVATION_RELEASE`), `auditLogs` | Conditional check `status: 'ACTIVE'` and `remainingReservedQty >= releaseQty`. |
| **Issue Material to Production** | `inventoryBalances` (`-onHandQty`, `-reservedQty` if reserved; or `-onHandQty`, `-availableQty` if unreserved direct issue prohibited by policy), `stockReservations` (decrement/consume), `productionRequirements` (`+issuedQty`), `stockTransactions` (`PRODUCTION_ISSUE`), `auditLogs` | Prevents issuing more than remaining requirement or available/reserved balance. |
| **Approve Manual Stock Adjustment** | `stockAdjustments` (flip to `APPROVED`), `inventoryBalances` (adjust target bucket), `stockTransactions` (`ADJUSTMENT_IN` / `ADJUSTMENT_OUT` / `SCRAP_OUT` / `RTV_OUT`), `auditLogs`, `notifications` | Conditional update `{ status: 'PENDING_APPROVAL' }`; guards against negative balance (`onHandQty >= reservedQty`). |
| **Discrepancy Physical Disposition (RTV / Scrap)** | `materialDiscrepancies` (update status/resolution), `inventoryBalances` (`-damagedQuarantineQty` or `-rejectedQty`), `stockTransactions` (`RTV_OUT` / `SCRAP_OUT`), `auditLogs` | Ensures disposition quantity cannot exceed quarantined/rejected balance. |

> **Important Deployment Requirement:** MongoDB multi-document transactions **require a Replica Set** (MongoDB Atlas M0/M2/M10+ runs as a replica set by default; local Docker/dev uses a single-node replica set `--replSet rs0`).

---

## 8. Validation Strategy

1. **Client-Side (UX):** React form checks using shared Zod schemas (instant feedback, zero wasted round trips).
2. **API Boundary (Security):** `validateRequest({ body, query, params })` runs Zod `.strict()` parsing to reject malformed types, negative quantities, unexpected/injected fields, and invalid ObjectIds.
3. **Domain / Service Validation (Integrity):**
   - Quantity reconciliation on GRN: `receivedQty === acceptedQty + rejectedQty + damagedQty`.
   - Integer vs. decimal enforcement per material's `allowDecimalQty` flag.
   - Allowed state transition matrix check (e.g., cannot jump `DRAFT` → `POSTED` on GRN, cannot cancel a `POSTED` GRN).
   - Cross-document integrity (e.g., referenced `materialId` belongs to the linked PO line).
4. **Database Constraints (Last Line of Defense):** Mongoose `min: 0`, enum validators, `required`, and compound unique indexes.

---

## 9. Error-Handling Strategy

- Custom `AppError` class extending `Error` with `statusCode`, `code` (machine-readable enum), `message`, `details`, and `isOperational`.
- All async controllers wrapped in `asyncHandler` (or Express 5 async propagation) forwarding errors to centralized `errorHandler.js`.
- Mapping table:
  - `ZodError` → `400 VALIDATION_ERROR` with sanitized field array.
  - Invalid Mongo `ObjectId` (`CastError`) → `400 INVALID_ID`.
  - Duplicate key (`E11000`) → `409 CONFLICT` with contextual field message.
  - Mongoose `ValidationError` → `400 VALIDATION_ERROR`.
  - JWT invalid/expired → `401 AUTH_REQUIRED` / `401 TOKEN_EXPIRED`.
  - RBAC denial → `403 FORBIDDEN`.
  - Missing resource → `404 NOT_FOUND`.
  - Invalid state transition / double-posting / insufficient stock → `409 CONFLICT` (or `422 UNPROCESSABLE_ENTITY` for business-rule violations).
  - Unexpected errors → `500 INTERNAL_ERROR` (generic message to client, full stack + `requestId` to structured server log; never leak secrets or stack traces in production).

---

## 10. Security Architecture

| Area | Control |
| --- | --- |
| **Transport** | HTTPS enforced in production; HSTS header via Helmet. |
| **Authentication** | `bcrypt` cost factor 12; short-lived access JWT (15m); rotating HttpOnly/Secure/SameSite=Strict refresh token stored SHA-256 hashed in DB; account lockout after N failed logins. |
| **Authorization** | Server-side deny-by-default RBAC on every protected route; ownership checks on user-scoped resources. |
| **Injection Prevention** | Zod strict schemas reject MongoDB operator keys (`$gt`, `$where`, `$ne`); sanitize query parameters; parameterized Mongoose queries only; no `eval` or `dangerouslySetInnerHTML`. |
| **CSV Formula Injection** | Server-side CSV export prefixes cells starting with `=`, `+`, `-`, `@`, `\t`, `\r` with a single quote (`'`). |
| **CORS & CSRF** | Strict origin allowlist (`CLIENT_ORIGIN`) with `credentials: true`; `SameSite=Strict` refresh cookie + Authorization header Bearer token neutralizes classic CSRF on state-changing APIs. |
| **Rate Limiting** | Strict rate limit on `/auth/login` & `/auth/refresh` (e.g., 10 req/15 min per IP+account); broader limit on general `/api/v1/*` routes. |
| **Payload Limits** | `express.json({ limit: '1mb' })` prevents oversized payload DoS. |
| **Secrets Management** | `.env` validated at boot via Zod; server fails fast if required secrets (`JWT_ACCESS_SECRET`, `MONGO_URI`) are missing or weak. Never commit `.env`. |
| **Audit & Privacy** | Sensitive fields (`password`, `passwordHash`, `refreshToken`, `cookie`, `authorization`) scrubbed before audit snapshot logging. |

---

## 11. Testing Strategy

Unified JavaScript testing pyramid using **Vitest** across both client and server:

| Test Layer | Tools | Scope & Critical Scenarios |
| --- | --- | --- |
| **Unit Tests (Backend)** | Vitest | Pure business calculations: GRN reconciliation math, readiness calculation (`available = onHand - reserved`, incoming excluded), state machine transition validators, permission helpers, CSV sanitizer. |
| **Integration / API Tests (Backend)** | Vitest + Supertest + `mongodb-memory-server` (Replica Set) | Auth login/refresh/lockout; RBAC matrix (every role denied unauthorized actions); **BR-01 to BR-11 invariants**; GRN double-posting race (`Promise.all`); stock reservation concurrency; rollback verification when ledger write fails mid-transaction; audit log creation. |
| **Component / UI Tests (Frontend)** | Vitest + React Testing Library | Role-gated navigation; login flow & 401 refresh interceptor; GRN line math live validation; Readiness table distinguishing usable vs. incoming stock; error banner/empty states. |
| **End-to-End Smoke (Optional Post-Build)** | Playwright (optional later phase) | Full happy path: PO → Dispatch → Gate Arrival → GRN Post → Inventory Check → Readiness Check → Shortage Resolution. |

**Mandatory CI Gate:** No release merges if any BR-01 through BR-11 test fails.

---

## 12. Deployment Architecture

```mermaid
flowchart LR
    Users["Plant Users (Desktop and Tablet)"] -->|"HTTPS"| CDN["Static Hosting / CDN (React Vite Build)"]
    Users -->|"HTTPS /api/v1"| Proxy["Reverse Proxy / Platform TLS (Nginx or Managed PaaS)"]
    Proxy --> NodeApp["Node.js + Express API Server (PM2 / Container)"]
    NodeApp -->|"TLS mongodb+srv"| Atlas["MongoDB Atlas Replica Set (Automated Backups)"]
    NodeApp --> Logs["Structured Log Sink (Stdout / Cloud Logs)"]
```

### Environments
- **Local Development:** Vite dev server (`localhost:5173`) proxying `/api` to Express (`localhost:5000`); local MongoDB single-node replica set (`rs0`) via Docker Compose or local service.
- **Staging:** Isolated staging DB replica set with seeded realistic test data; mirrors production env flags.
- **Production:**
  - Frontend: Static production bundle (`vite build`) served via CDN/Nginx with SPA fallback to `index.html`.
  - Backend: Containerized or PM2-managed Node.js LTS process behind TLS reverse proxy, with `/api/v1/health` (checks DB ping & replica set primary) and graceful `SIGTERM` shutdown.
  - Database: **MongoDB Atlas Replica Set** (minimum 3-node cluster recommended for prod HA) with automated daily snapshots and point-in-time recovery, IP allowlisting, and least-privilege DB user.
  - Backups & Recovery: Regular backup restore drills and immutable retention policy for `stockTransactions` and `auditLogs`.
