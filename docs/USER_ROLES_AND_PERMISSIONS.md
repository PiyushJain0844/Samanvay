# Samanvay – User Roles and Permissions

## 1. Access Control Model

Samanvay implements **server-side Role-Based Access Control (RBAC)** using explicit `module:action` permission strings enforced on every protected Express API route (**BR-10**).

### Core Security Rules
1. **Deny by Default:** Any endpoint without an explicit role/permission match returns `403 Forbidden`.
2. **Least Privilege:** Users receive only the permissions required for their operational responsibility.
3. **Separation of Duties:**
   - Procurement (`PURCHASE_MANAGER`) raises POs and logs dispatches, but **cannot** post Goods Receipts to inventory.
   - Gate Security (`GATE_STAFF`) logs physical vehicle arrival and exit, but **cannot** view pricing or alter inventory.
   - Warehouse (`WAREHOUSE_STAFF`) verifies and posts Goods Receipts and issues stock, but **cannot** unilaterally approve manual stock adjustments.
   - Production (`PRODUCTION_MANAGER`) plans requirements and reserves available stock, but **cannot** bypass verification or alter inventory balances directly.
   - System Admin (`ADMIN`) governs users, roles, and settings, and audits operations—but cannot silently edit or delete `stockTransactions` or `auditLogs`.
4. **Pricing Confidentiality (Assumption A-12):** PO `unitPrice`, `totalEstimatedValue`, and supplier payment terms are masked in API response projections for `GATE_STAFF`, `WAREHOUSE_STAFF`, and `PRODUCTION_MANAGER`.
5. **UI Guards Are UX-Only:** Hiding buttons or routes in React improves clarity but never replaces backend middleware enforcement.

---

## 2. Role Profiles

| Role Key | Display Name | Primary Responsibilities | Key Restrictions |
| --- | --- | --- | --- |
| `ADMIN` | **Admin** | Manage user accounts, assign roles, unlock accounts, configure application settings, oversee audit logs and operational health. | Cannot edit/delete immutable ledger or audit logs. Should not routinely approve/post warehouse receipts unless emergency override is explicitly enabled (disabled by default). |
| `PURCHASE_MANAGER` | **Purchase Manager** | Manage suppliers and materials; create, edit, submit, issue, and close POs; log supplier dispatches; investigate and resolve commercial discrepancies (`SHORT`, supplier claims); link POs to material shortages. | Cannot post GRNs, cannot modify inventory balances, cannot approve stock adjustments, cannot manage users or view security audit logs. |
| `GATE_STAFF` | **Gate Staff** | Verify arriving vehicles against expected dispatches; record gate entry, seal/document checks, dock assignment, unscheduled flags, and vehicle exit timestamps. | Cannot view PO pricing; cannot create POs, dispatches, GRNs, or production requirements; cannot touch inventory or reports beyond gate turnaround. |
| `WAREHOUSE_STAFF` | **Warehouse Staff** | View gate queue; create, count, inspect, verify, and **post Goods Receipts (GRNs)**; segregate damaged/rejected stock; issue verified stock to production; request manual stock adjustments; execute physical RTV/scrap dispositions (with approval). | Cannot create/approve POs; cannot approve their own manual stock adjustments; cannot view pricing or manage users. |
| `PRODUCTION_MANAGER` | **Production Manager** | Create and manage production requirements; trigger readiness checks; reserve/release available stock; monitor and escalate material shortages. | Cannot post GRNs or adjust stock; cannot approve POs or manage suppliers; cannot view PO pricing or user audit logs. |
| `PLANT_MANAGER` | **Plant Manager** | Plant-wide visibility across procurement, gate, warehouse, inventory, and production; approve POs (per threshold policy); approve manual stock adjustments, excess-receipt overrides, and discrepancy waivers; access executive dashboards, all operational reports, and business audit logs. | Cannot manage system user credentials/roles directly (reserved for `ADMIN`) and cannot edit/delete immutable ledger or audit records. |

---

## 3. Master Role-Permission Matrix

Legend:
- **FULL** = Create, Read, Edit (within valid state), and operational actions allowed
- **V** = View / Read only
- **V\*** = View only (non-pricing / scoped fields)
- **C** = Create
- **E** = Edit (draft/active operational fields)
- **A** = Approve / Reject / Override
- **R** = Receive / Record physical handling
- **P** = Post to Inventory (transactional)
- **REQ** = Request only (requires approval)
- **OWN** = Own records only (e.g., personal notifications)
- **—** = Denied (`403 Forbidden`)

### 3.1 Operations Matrix (Viewing, Creating, Editing, Approving, Receiving, Posting, Adjusting, Reports)

| Module / Capability | Admin | Purchase Manager | Gate Staff | Warehouse Staff | Production Manager | Plant Manager |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Users & Auth Admin** | V, C, E, A | — | — | — | — | V |
| **Suppliers** | V, C, E | V, C, E | V\* | V\* | V\* | V |
| **Materials Master** | V, C, E | V, C, E | V\* | V\* | V\* | V |
| **Purchase Orders (Draft/Issue/Close)** | V | V, C, E | V\* | V\* | V\* | V |
| **Purchase Orders (Approve / Cancel Issued)** | V | — (or A below threshold) | — | — | — | **A** |
| **Supplier Dispatches** | V | V, C, E | V\* | V\* | V\* | V |
| **Vehicle Gate Arrivals** | V | V | **V, C, E, R** | V | V | V |
| **Goods Receipts (Draft / Inspect / Verify)** | V | V\* | — | **V, C, E, R** | V\* | V |
| **Goods Receipts (Post to Inventory)** | — | — | — | **P** | — | — (override excess: **A**) |
| **Discrepancies (Commercial Resolution)** | V | **V, E** | — | V | V | **V, A** (waivers/excess) |
| **Discrepancies (Physical RTV / Scrap)** | V | V | — | **R** (after A) | — | **A** |
| **Inventory Balances (View)** | V | V | — | V | V | V |
| **Manual Stock Adjustments** | V | — | — | **REQ** | — | **A, P** |
| **Stock Transaction Ledger** | V (read-only) | V\* (scoped) | — | V | V\* (scoped) | V (read-only) |
| **Production Requirements** | V | V | — | V (for issue) | **V, C, E** | V, A (priority) |
| **Production Readiness Check** | V | V | — | V | **V, C** (run) | **V, C** (run) |
| **Stock Reservations (Reserve / Release)** | V | — | — | V | **C, E** | V, A (force release) |
| **Issue Material to Production** | V | — | — | **R, P** | V | V |
| **Material Shortages** | V | V, E (link PO) | — | V | **V, C, E** | **V, E, A** |
| **Operational Dashboards** | V (Admin) | V (Procurement) | V (Gate) | V (Warehouse) | V (Production) | V (Plant) |
| **Reports – PO / Supplier / Discrepancy** | V | V | — | V (GRN/Disc) | V\* (summary) | V |
| **Reports – Gate Turnaround** | V | V | V | V | — | V |
| **Reports – Inventory / Ledger** | V | V\* | — | V | V\* | V |
| **Reports – Production Readiness / Shortage** | V | V | — | V | V | V |
| **Audit Logs (Business)** | V | — | — | — | — | V |
| **Audit Logs (Auth / Security Events)** | V | — | — | — | — | — |
| **In-App Notifications** | OWN | OWN | OWN | OWN | OWN | OWN |
| **Application Settings** | V, E | — | — | — | — | V |

*Note on **Purchase Orders Approve**: If `settings.poApprovalRequired` is `false` or PO total is below `poApprovalThresholdAmount`, Purchase Manager may self-approve; otherwise `PLANT_MANAGER` approval is strictly enforced. See Assumption **A-04** in [REQUIREMENTS.md](file:///c:/Users/HP/OneDrive/Desktop/Samanvay/docs/REQUIREMENTS.md).*

---

## 4. Permission Key Registry (`server/src/constants/permissions.js`)

For clean implementation in Express middleware (`requirePermission(...)`), these atomic permission strings map directly to the matrix above:

| Domain | Permission Keys |
| --- | --- |
| Users | `users:read`, `users:create`, `users:update`, `users:unlock` |
| Suppliers | `suppliers:read`, `suppliers:read_basic`, `suppliers:create`, `suppliers:update` |
| Materials | `materials:read`, `materials:read_basic`, `materials:create`, `materials:update` |
| Purchase Orders | `po:read`, `po:read_no_price`, `po:create`, `po:update`, `po:submit`, `po:approve`, `po:issue`, `po:close`, `po:cancel` |
| Dispatches | `dispatches:read`, `dispatches:create`, `dispatches:update`, `dispatches:cancel` |
| Gate Arrivals | `gate:read`, `gate:create`, `gate:update`, `gate:exit` |
| Goods Receipts | `grn:read`, `grn:create`, `grn:update`, `grn:verify`, `grn:post`, `grn:cancel`, `grn:approve_excess` |
| Discrepancies | `discrepancies:read`, `discrepancies:manage`, `discrepancies:resolve`, `discrepancies:approve_waiver`, `discrepancies:disposition` |
| Inventory | `inventory:read`, `inventory:issue`, `inventory:adjust_request`, `inventory:adjust_approve` |
| Ledger | `ledger:read`, `ledger:read_scoped` |
| Production | `production:read`, `production:create`, `production:update`, `production:cancel`, `readiness:evaluate`, `reservations:manage` |
| Shortages | `shortages:read`, `shortages:create`, `shortages:update`, `shortages:link_po` |
| Dashboards | `dashboard:admin`, `dashboard:purchase`, `dashboard:gate`, `dashboard:warehouse`, `dashboard:production`, `dashboard:plant` |
| Reports | `reports:po`, `reports:supplier`, `reports:gate`, `reports:grn`, `reports:inventory`, `reports:ledger`, `reports:readiness`, `reports:audit` |
| Audit & Settings | `audit:read_business`, `audit:read_security`, `settings:read`, `settings:update` |
| Notifications | `notifications:own` |

---

## 5. Escalation & Special Case Controls

- **Dual Verification on GRN (`grnRequireDualVerification`):** When enabled in `settings`, the `grn:post` service verifies `grn.verifiedBy !== grn.createdBy` (unless plant operates single-clerk shifts where it stays `false`).
- **Force-Release of Stock Reservations:** If a critical production order needs stock currently reserved by a lower-priority order, `PLANT_MANAGER` can release the reservation with a mandatory audit reason, immediately notifying the `PRODUCTION_MANAGER`.
- **Deactivated User Tokens:** When `ADMIN` changes a user's role or sets `status: 'INACTIVE'`, the backend revokes all active sessions immediately and `authenticate` checks live user status and `tokenVersion` so access stops on the next request.

## 6. Implemented Backend Authentication & RBAC Architecture

### 6.1 Canonical Role Keys (`server/config/roles.js`)
Database and API role values use lowercase snake_case enums:
- `admin`
- `purchase_manager`
- `gate_staff`
- `warehouse_staff`
- `production_manager`
- `plant_manager`

### 6.2 Centralized Permission Registry (`server/config/permissions.js`)
All route-level authorization rules reference `PERMISSIONS` constants and `ROLE_PERMISSIONS` mappings in one file so permissions can evolve without editing individual route files. Helper functions:
- `getPermissionsForRole(role)`
- `hasPermission(role, permission)`
- `hasAllPermissions(role, requiredPermissions)`
- `hasAnyPermission(role, candidatePermissions)`

### 6.3 Authentication & Authorization Flow

```mermaid
flowchart TD
    REQ["Incoming Protected API Request"] --> EXT["Extract JWT from HttpOnly Cookie (samanvay_token) or Bearer Header"]
    EXT -->|"Missing"| R401A["401 AUTH_REQUIRED"]
    EXT -->|"Present"| VER["Verify JWT Signature, Issuer, Audience, Expiry"]
    VER -->|"Expired / Invalid"| R401B["401 TOKEN_EXPIRED / AUTH_REQUIRED"]
    VER -->|"Valid"| DB["Load Live User from MongoDB"]
    DB -->|"Not Found"| R401C["401 AUTH_REQUIRED"]
    DB -->|"isActive === false"| R403A["403 ACCOUNT_INACTIVE"]
    DB -->|"tokenVersion !== payload.tv"| R401D["401 TOKEN_REVOKED"]
    DB -->|"Active & Valid"| ATTACH["Attach Safe User (req.user) + req.auth (userId, role, permissions)"]
    ATTACH --> RBAC{"RBAC Middleware (requireRoles / requirePermission)"}
    RBAC -->|"Unauthorized"| LOG["Safe Structured AUTHZ_DENIED Log (No Secrets)"] --> R403B["403 FORBIDDEN"]
    RBAC -->|"Authorized"| AUD["prepareAuditContext() (Sensitive Routes)"] --> HANDLER["Controller / Service Handler"]
```

### 6.4 API Access Rules & Middleware Usage
- `authenticate` (`server/middleware/authMiddleware.js`) — Mandatory on every protected route; returns **HTTP `401`** when credentials are missing, invalid, expired, or revoked, and **HTTP `403`** when an account is inactive.
- `requireRoles(...roles)` (`server/middleware/rbacMiddleware.js`) — Supports single or multiple permitted roles.
- `requirePermission(...perms)` / `requireAnyPermission(...perms)` — Centralized capability checks returning **HTTP `403`** on denial.
- `preventSelfRoleEscalation()` — Blocks non-admin callers from assigning or modifying `role` in request payloads (`403 ROLE_ESCALATION_DENIED`).
- `prepareAuditContext(action, module)` (`server/middleware/auditMiddleware.js`) — Attaches sanitized actor/request metadata (`requestId`, `ipAddress`, `userAgent`, never credentials) for transactional audit logging.
- `GET /api/auth/permissions` — Returns `{ role, permissions }` for the authenticated user so the frontend can adapt navigation UX while the backend remains the sole security authority.
