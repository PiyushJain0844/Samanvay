# Samanvay – Functional & Non-Functional Requirements

## 1. Mandatory Core Business Rules

These **11 rules** are non-negotiable system invariants enforced strictly in the backend service layer and database schema/transactions.

| ID | Rule Statement | Enforcement Mechanism |
| --- | --- | --- |
| **BR-01** | Creating or approving a Purchase Order must never increase inventory. | PO service never reads/writes `inventoryBalances` or `stockTransactions`. |
| **BR-02** | Supplier dispatch must never automatically increase inventory. | Dispatch service updates PO `dispatchedQty` metadata only; zero inventory mutation. |
| **BR-03** | Vehicle gate arrival must never automatically increase inventory. | Gate service updates arrival/dock status only; zero inventory mutation. |
| **BR-04** | Only warehouse-verified and accepted quantities can be posted to available inventory. | Only `POST /api/v1/goods-receipts/:id/post` posts `acceptedQty` to `inventoryBalances.onHandQty`. |
| **BR-05** | Rejected, damaged, short, and excess quantities must be recorded separately. | Distinct GRN line fields, separate `damagedQuarantineQty` & `rejectedQty` buckets, and separate `materialDiscrepancies` records. |
| **BR-06** | Goods Receipts must not be posted more than once. | MongoDB transaction + conditional atomic state check (`status === 'VERIFIED' && isPosted === false`) + unique index on `stockTransactions(referenceType, referenceId, materialId, transactionType)` + `Idempotency-Key`. |
| **BR-07** | Every stock-increase and stock-decrease transaction must be traceable. | Append-only `stockTransactions` ledger capturing `beforeQty`, `changeQty`, `afterQty`, `referenceType`, `referenceId`, `actorId`, `reason`, and timestamp. |
| **BR-08** | Production readiness must be calculated using actual available stock. | Readiness service queries `inventoryBalances.availableQty = onHandQty - reservedQty`; never adds PO, dispatch, gate, damaged, or rejected quantities to usable supply. |
| **BR-09** | Reserved or allocated stock must not be treated as freely available. | Reservations atomically increment `reservedQty` and decrement `availableQty`; readiness for other batches excludes `reservedQty`. |
| **BR-10** | Unauthorised users must not perform restricted operations. | JWT authentication + server-side RBAC middleware on every protected API endpoint; denies by default (`403 Forbidden`). |
| **BR-11** | Important business operations must generate audit records. | Audit service writes append-only `auditLogs` inside the same database transaction for critical state/stock changes (and immediately for auth/admin events). |

---

## 2. Detailed Functional Module Specifications (18 Modules)

For each module: **Purpose**, **Key Fields**, **User Permissions** (summary; see [USER_ROLES_AND_PERMISSIONS.md](file:///c:/Users/HP/OneDrive/Desktop/Samanvay/docs/USER_ROLES_AND_PERMISSIONS.md) for the complete matrix), **Workflows**, and **Dependencies**.

### Module 1: Authentication and User Management
- **Purpose:** Authenticate internal users securely, manage user accounts, assign roles, enforce password hygiene, and control session lifecycle.
- **Key Fields:** `fullName`, `employeeCode`, `email`, `passwordHash`, `role`, `department`, `phone`, `status` (`ACTIVE`, `INACTIVE`, `LOCKED`), `lastLoginAt`, `failedLoginAttempts`, `lockUntil`, `mustChangePassword`. Refresh sessions store `userId`, `tokenHash`, `expiresAt`, `revokedAt`, `userAgent`, `ipAddress`.
- **User Permissions:** Public: login, token refresh. Authenticated: view own profile, change password, logout. `ADMIN`: create/view/edit/deactivate users, reset passwords, unlock accounts, assign roles.
- **Workflows:** Login (email/password → access + HttpOnly refresh cookie) → Token refresh with rotation → Logout (revoke token) → Admin creates user with temporary password → Account lockout after repeated failed logins.
- **Dependencies:** `auditLogs`, `settings` (session/lockout config). Foundational for all other modules.

### Module 2: Supplier Management
- **Purpose:** Maintain a validated master directory of material suppliers, contact details, lead times, and active/inactive eligibility for purchase orders.
- **Key Fields:** `supplierCode`, `name`, `legalName`, `contactPerson`, `email`, `phone`, `address` (line1, city, state, postalCode, country), `taxId` (optional/configurable), `defaultLeadTimeDays`, `paymentTerms`, `status` (`ACTIVE`, `INACTIVE`, `BLOCKED`), `notes`.
- **User Permissions:** `ADMIN` / `PURCHASE_MANAGER`: create, edit, deactivate. All operational roles (except restricted fields if needed): read-only lookup. `GATE_STAFF` & `WAREHOUSE_STAFF`: view basic supplier name/code/contact.
- **Workflows:** Register supplier → Validate uniqueness (`supplierCode`, optional `taxId`) → Block/deactivate supplier (prevents new POs while preserving historical records).
- **Dependencies:** Referenced by `purchaseOrders`, `dispatches`, `goodsReceipts`, `materialDiscrepancies`, and reports.

### Module 3: Material Master Management
- **Purpose:** Standardise raw materials, components, consumables, and packaging items with consistent units of measure, categories, reorder thresholds, and storage rules.
- **Key Fields:** `materialCode` (SKU), `name`, `description`, `category`, `unitOfMeasure` (`KG`, `G`, `LTR`, `ML`, `PCS`, `MTR`, `BOX`, `SET`, etc.), `allowDecimalQty`, `minStockLevel`, `reorderLevel`, `standardCost` (optional), `defaultWarehouseLocation`, `inspectionRequired`, `status` (`ACTIVE`, `INACTIVE`).
- **User Permissions:** `ADMIN` / `PURCHASE_MANAGER`: create, edit, deactivate. `WAREHOUSE_STAFF` / `PRODUCTION_MANAGER` / `PLANT_MANAGER`: read. `GATE_STAFF`: read basic name/code/UoM for verification.
- **Workflows:** Create material → Initialize zero-balance `inventoryBalances` record (or lazy-create on first GRN posting) → Update reorder thresholds → Deactivate unused SKU (only if no active open PO or non-zero stock, or warn/block).
- **Dependencies:** Referenced by almost every operational collection (`purchaseOrders`, `dispatches`, `goodsReceipts`, `inventoryBalances`, `stockTransactions`, `productionRequirements`, `materialShortages`).

### Module 4: Purchase Order (PO) Management
- **Purpose:** Create, review, approve, issue, track, and close formal material procurement commitments with suppliers. Never modifies inventory (**BR-01**).
- **Key Fields:** `poNumber` (auto-generated), `supplierId`, `poDate`, `expectedDeliveryDate`, `status` (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `ISSUED`, `PARTIALLY_DISPATCHED`, `DISPATCHED`, `PARTIALLY_RECEIVED`, `FULLY_RECEIVED`, `CLOSED`, `CANCELLED`), `currency`, `totalEstimatedValue`, `terms`, `notes`, `approvedBy`, `approvedAt`, `issuedAt`, `cancelReason`, `lines[]` (`materialId`, `orderedQty`, `unitPrice`, `dispatchedQty`, `receivedQty`, `acceptedQty`, `rejectedQty`, `damagedQty`, `pendingQty`, `lineStatus`).
- **User Permissions:** `PURCHASE_MANAGER`: create/edit draft, submit, issue, close/cancel draft. `PLANT_MANAGER` / `ADMIN`: approve (if approval threshold enabled) and view all. `GATE_STAFF`: view approved/issued/dispatched PO summary (no pricing). `WAREHOUSE_STAFF` / `PRODUCTION_MANAGER`: view PO status and quantities.
- **Workflows:** Draft PO → Submit for approval → Approve (Plant Manager or Purchase Manager per setting) → Issue to supplier → Status auto-updates via Dispatch and GRN events → Close (manually when complete or short-closed with reason).
- **Dependencies:** `suppliers`, `materials`, `counters`, `auditLogs`, `notifications`.

### Module 5: Supplier Dispatch Management
- **Purpose:** Record advance shipment details (vehicle, driver, transporter, challan/invoice, dispatched quantities, ETA) before the vehicle reaches the plant gate. Never modifies inventory (**BR-02**).
- **Key Fields:** `dispatchNumber`, `poId`, `supplierId`, `dispatchDate`, `expectedArrivalDate`, `transporterName`, `vehicleNumber`, `driverName`, `driverPhone`, `lrNumber` (Lorry Receipt), `invoiceNumber`, `challanNumber`, `status` (`SCHEDULED`, `IN_TRANSIT`, `ARRIVED`, `UNLOADING`, `COMPLETED`, `CANCELLED`), `lines[]` (`poLineId`, `materialId`, `dispatchedQty`, `packagingNotes`), `recordedBy`, `remarks`.
- **User Permissions:** `PURCHASE_MANAGER` (and optionally `WAREHOUSE_STAFF` view, `GATE_STAFF` view for incoming checks). `ADMIN` full oversight. `PRODUCTION_MANAGER` / `PLANT_MANAGER` read-only incoming pipeline visibility.
- **Workflows:** Select issued/partially-dispatched PO → Validate `dispatchedQty` does not exceed remaining open qty (unless tolerance allows) → Log dispatch → PO line `dispatchedQty` updates & status becomes `PARTIALLY_DISPATCHED`/`DISPATCHED` → Notify Gate Staff & Warehouse Staff.
- **Dependencies:** `purchaseOrders`, `suppliers`, `materials`, `counters`, `notifications`, `auditLogs`.

### Module 6: Vehicle Gate Arrival Management
- **Purpose:** Digitally log physical vehicle arrival at the plant security gate, verify documents/vehicle identity against expected dispatches, manage yard/dock queue, and record gate exit. Never modifies inventory (**BR-03**).
- **Key Fields:** `gateEntryNumber`, `dispatchId` (optional if unscheduled walk-in delivery), `poId`, `supplierId`, `vehicleNumber`, `driverName`, `driverPhone`, `invoiceNumber`, `challanNumber`, `arrivalTime`, `dockAssigned`, `securityCheckStatus` (`PENDING`, `VERIFIED`, `FLAGGED`), `sealIntact`, `unscheduledFlag`, `status` (`ARRIVED`, `AWAITING_UNLOAD`, `SENT_TO_WAREHOUSE`, `COMPLETED`, `REJECTED_AT_GATE`), `exitTime`, `recordedBy`, `remarks`.
- **User Permissions:** `GATE_STAFF`: create gate entry, verify security check, send to warehouse, record exit. `WAREHOUSE_STAFF`: view gate queue and confirm dock arrival. `PURCHASE_MANAGER` / `PLANT_MANAGER`: view all & receive unscheduled/flagged alerts. `PRODUCTION_MANAGER`: read-only view.
- **Workflows:** Vehicle arrives → Gate Staff searches by dispatch/PO/vehicle number → Confirms invoice/challan & seal → Marks `ARRIVED` / `SENT_TO_WAREHOUSE` (updates linked dispatch to `ARRIVED`) → Warehouse processes GRN → Gate Staff logs `exitTime` & `COMPLETED`.
- **Dependencies:** `dispatches`, `purchaseOrders`, `suppliers`, `counters`, `notifications`, `auditLogs`.

### Module 7: Goods Receipt (GRN) Management
- **Purpose:** Record physical unloading, quantity counting, and quality inspection by Warehouse Staff, calculate discrepancies, and atomically post accepted quantities to available inventory exactly once (**BR-04**, **BR-05**, **BR-06**).
- **Key Fields:** `grnNumber`, `poId`, `dispatchId` (optional), `gateArrivalId` (optional but strongly linked), `supplierId`, `warehouseLocation`, `receivedDate`, `status` (`DRAFT`, `UNDER_INSPECTION`, `VERIFIED`, `POSTED`, `CANCELLED`), `isPosted` (boolean), `postedAt`, `postedBy`, `verifiedBy`, `verifiedAt`, `postingIdempotencyKey`, `lines[]` (`poLineId`, `materialId`, `expectedQty`, `receivedQty`, `acceptedQty`, `rejectedQty`, `damagedQty`, `shortQty`, `excessQty`, `batchNumber`, `storageBin`, `inspectionNotes`), `remarks`.
- **User Permissions:** `WAREHOUSE_STAFF`: create draft GRN, enter counts/inspection results, verify, post GRN (unless separation-of-duties setting requires verifier != creator or Plant Manager override for large excess). `PURCHASE_MANAGER` / `PLANT_MANAGER`: view GRNs and discrepancies; cannot post inventory directly (unless explicitly granted in a special policy — default: Warehouse only). `ADMIN`: view & audit.
- **Workflows:** Select gate arrival / PO → Draft GRN → Record line counts & quality split (`receivedQty === acceptedQty + rejectedQty + damagedQty`) → System computes `shortQty` & `excessQty` → Verify GRN (`VERIFIED`) → Post GRN (`POSTED`) inside MongoDB transaction (updates `inventoryBalances`, writes `stockTransactions`, creates `materialDiscrepancies`, updates `purchaseOrders` progress, writes `auditLogs`, emits `notifications`).
- **Dependencies:** `purchaseOrders`, `dispatches`, `gateArrivals`, `inventoryBalances`, `stockTransactions`, `materialDiscrepancies`, `counters`, `auditLogs`, `notifications`.

### Module 8: Material Quality and Discrepancy Tracking
- **Purpose:** Track, investigate, and resolve every variance between expected and accepted material—specifically `SHORT`, `EXCESS`, `DAMAGED`, and `QUALITY_REJECTED` items—outside available stock (**BR-05**).
- **Key Fields:** `discrepancyNumber`, `grnId`, `grnLineId`, `poId`, `supplierId`, `materialId`, `type` (`SHORT`, `EXCESS`, `DAMAGED`, `QUALITY_REJECTED`), `quantity`, `unitOfMeasure`, `severity` (`LOW`, `MEDIUM`, `HIGH`), `status` (`OPEN`, `UNDER_REVIEW`, `PENDING_SUPPLIER`, `RESOLVED`, `CLOSED`), `resolutionType` (`RETURN_TO_VENDOR`, `REPLACEMENT_EXPECTED`, `CREDIT_NOTE`, `SCRAPPED`, `EXCESS_APPROVED_PO_AMENDED`, `SHORT_CLOSED`, `WAIVED`), `resolutionNotes`, `resolvedBy`, `resolvedAt`, `assignedTo`.
- **User Permissions:** Created automatically on GRN posting. `PURCHASE_MANAGER`: review, assign supplier actions, resolve commercial claims (`SHORT`, `CREDIT_NOTE`, `REPLACEMENT_EXPECTED`). `WAREHOUSE_STAFF`: inspect/disposition physical damaged/rejected stock (`RETURN_TO_VENDOR`, `SCRAPPED`) with approval. `PLANT_MANAGER`: approve write-offs/waivers/excess approvals.
- **Workflows:** GRN posting auto-generates discrepancy record(s) → Notify Purchase Manager & Plant Manager → Investigation & supplier communication → Resolution action (e.g., RTV reduces `rejectedQty`/`damagedQuarantineQty` via ledger entry; scrap writes off quarantine stock; approved excess posts stock only via dedicated controlled flow).
- **Dependencies:** `goodsReceipts`, `purchaseOrders`, `suppliers`, `materials`, `inventoryBalances`, `stockTransactions`, `auditLogs`, `notifications`.

### Module 9: Inventory Management
- **Purpose:** Maintain real-time, authoritative stock balances per material (and warehouse location) separating usable stock, reserved stock, freely available stock, damaged quarantine, and rejected stock (**BR-04**, **BR-08**, **BR-09**).
- **Key Fields:** `materialId`, `warehouseLocation` (default `'MAIN_STORE'`), `onHandQty` (accepted usable physical stock), `reservedQty` (allocated to active production requirements), `availableQty` (`onHandQty - reservedQty`), `damagedQuarantineQty`, `rejectedQty`, `lastMovementAt`, `version` (optimistic concurrency).
- **User Permissions:** Read: `WAREHOUSE_STAFF`, `PRODUCTION_MANAGER`, `PLANT_MANAGER`, `PURCHASE_MANAGER`, `ADMIN`. Manual Stock Adjustment: `WAREHOUSE_STAFF` requests / initiates adjustment draft; `PLANT_MANAGER` (or `ADMIN` per policy) approves & applies adjustment (**no silent edits**). Issue to Production: `WAREHOUSE_STAFF`.
- **Workflows:** View stock levels with live low-stock indicators → View breakdown (On Hand / Reserved / Available / Quarantine / Rejected / Incoming Pipeline read-only) → Request manual adjustment (cycle count, damage found in storage, scrap) with mandatory reason → Approve & post adjustment atomically with ledger entry.
- **Dependencies:** `materials`, `stockTransactions`, `goodsReceipts`, `stockReservations`, `auditLogs`.

### Module 10: Stock Transaction Ledger
- **Purpose:** Provide an immutable, chronological, auditable ledger of every inventory increase, decrease, reservation, release, quarantine, and adjustment (**BR-07**).
- **Key Fields:** `transactionNumber`, `materialId`, `warehouseLocation`, `bucket` (`ON_HAND`, `RESERVED`, `DAMAGED_QUARANTINE`, `REJECTED`), `transactionType` (`GRN_RECEIPT`, `DAMAGED_QUARANTINE`, `QUALITY_REJECT`, `RESERVATION`, `RESERVATION_RELEASE`, `PRODUCTION_ISSUE`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `RTV_OUT`, `SCRAP_OUT`, `EXCESS_ACCEPT_IN`), `direction` (`IN`, `OUT`, `LOCK`, `UNLOCK`), `quantity` (positive number), `signedChange`, `beforeQty`, `afterQty`, `referenceType`, `referenceId`, `referenceNumber`, `reason`, `idempotencyKey`, `performedBy`, `approvedBy`, `createdAt`.
- **User Permissions:** Read-only for `ADMIN`, `PLANT_MANAGER`, `WAREHOUSE_STAFF`, `PURCHASE_MANAGER` (scoped), `PRODUCTION_MANAGER` (scoped to consumption/reservations). **No user—including Admin—can edit or delete ledger entries via API.**
- **Workflows:** Automatically written inside the same MongoDB transaction as any balance change → Filterable by material, date range, transaction type, reference document, and user → Exportable to CSV.
- **Dependencies:** `inventoryBalances`, `materials`, `users`.

### Module 11: Production Requirements
- **Purpose:** Capture planned manufacturing orders/batches and their required bill of materials (BOM) quantities so readiness can be evaluated and stock reserved before production starts.
- **Key Fields:** `requirementNumber`, `title` / `productName`, `productCode`, `batchNumber`, `plannedStartDate`, `plannedEndDate`, `priority` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), `status` (`DRAFT`, `SUBMITTED`, `CHECKED`, `RESERVED`, `PARTIALLY_ISSUED`, `ISSUED`, `IN_PRODUCTION`, `COMPLETED`, `CANCELLED`), `readinessStatus` (`NOT_EVALUATED`, `READY`, `PARTIALLY_READY`, `NOT_READY`), `lines[]` (`materialId`, `requiredQty`, `allocatedQty`, `issuedQty`, `availableSnapshotQty`, `shortageQty`, `lineReadiness`), `createdBy`, `approvedBy`, `notes`.
- **User Permissions:** `PRODUCTION_MANAGER`: create, edit draft, submit, trigger readiness check, reserve/release stock, cancel. `WAREHOUSE_STAFF`: view reserved/issued requirements and issue stock. `PLANT_MANAGER` / `PURCHASE_MANAGER`: view requirements and shortages. `ADMIN`: full view.
- **Workflows:** Create production requirement with material lines → Submit → Run readiness check → Reserve available stock (creates `stockReservations` + updates `reservedQty`) → Warehouse issues reserved material (`PRODUCTION_ISSUE`, decrements `onHandQty` & `reservedQty`) → Start/Complete production (releasing any unused reservations).
- **Dependencies:** `materials`, `inventoryBalances`, `stockReservations`, `materialShortages`, `stockTransactions`, `counters`, `auditLogs`, `notifications`.

### Module 12: Production Readiness Calculation
- **Purpose:** Deterministically calculate whether a production requirement (or set of requirements) has sufficient **actual, unreserved, verified** stock to begin or continue (**BR-08**, **BR-09**).
- **Key Fields / Calculation Output:** Per line: `requiredQty`, `alreadyIssuedQty`, `remainingRequiredQty`, `thisReqAllocatedQty`, `currentFreeAvailableQty`, `effectiveAvailableForReq = thisReqAllocatedQty + currentFreeAvailableQty`, `shortageQty = max(0, remainingRequiredQty - effectiveAvailableForReq)`, `incomingInTransitQty` (informational only!), `incomingAtGateQty` (informational only!), `incomingPendingGrnQty` (informational only!), `earliestExpectedEta`, `lineReadiness` (`READY`, `PARTIALLY_READY`, `SHORT`). Header roll-up: `READY` (all lines ready), `PARTIALLY_READY` (some lines covered or partial stock exists), `NOT_READY` (zero coverage on one or more critical lines or any shortage under strict mode — documented in assumptions).
- **User Permissions:** `PRODUCTION_MANAGER`, `PLANT_MANAGER`, `WAREHOUSE_STAFF`, `PURCHASE_MANAGER`, `ADMIN` can view readiness evaluations; `PRODUCTION_MANAGER` / `PLANT_MANAGER` can run/refresh checks and simulate batch feasibility.
- **Workflows:** Trigger evaluation on demand, on reservation, or when relevant GRN posts → Compute strictly from live `inventoryBalances` → Present actionable gap table + incoming ETA side-by-side (visually separated from usable stock) → Optionally auto-generate `materialShortages` records when shortfalls exist.
- **Dependencies:** `productionRequirements`, `inventoryBalances`, `stockReservations`, `purchaseOrders`, `dispatches`, `gateArrivals`, `goodsReceipts`, `materialShortages`.

### Module 13: Material Shortage Management
- **Purpose:** Convert readiness shortfalls and low-stock alerts into trackable action items so procurement and plant leadership can expedite deliveries or adjust schedules.
- **Key Fields:** `shortageNumber`, `productionRequirementId` (optional if triggered by reorder level), `materialId`, `requiredQty`, `availableAtDetectionQty`, `shortageQty`, `unitOfMeasure`, `severity` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), `requiredByDate`, `linkedPoId` (optional), `status` (`OPEN`, `PO_RAISED`, `IN_TRANSIT`, `PARTIALLY_RESOLVED`, `RESOLVED`, `CANCELLED`), `ownerId`, `notes`, `resolvedAt`.
- **User Permissions:** `PRODUCTION_MANAGER`: create/escalate/view. `PURCHASE_MANAGER`: acknowledge, link PO, update procurement status. `PLANT_MANAGER`: oversee, reprioritize, escalate. `WAREHOUSE_STAFF`: read-only.
- **Workflows:** Readiness check flags shortfall → Shortage record created (deduplicated per requirement+material while `OPEN`) → Notify Purchase Manager & Plant Manager → Purchase Manager links existing/new PO → Auto-alert when GRN covers shortage → Mark `RESOLVED` upon verified stock availability.
- **Dependencies:** `productionRequirements`, `materials`, `inventoryBalances`, `purchaseOrders`, `goodsReceipts`, `notifications`, `auditLogs`.

### Module 14: Operational Dashboards
- **Purpose:** Provide role-tailored command views surfacing urgent actions, pipeline counts, stock health, and production readiness KPIs without clutter.
- **Key Widgets/Metrics:**
  - *Plant Manager:* Overall readiness %, critical shortages count, overdue POs, open discrepancies, vehicles at gate, low-stock SKUs, recent ledger movements.
  - *Purchase Manager:* Draft/pending POs, overdue deliveries, dispatches in transit, open short/excess/quality discrepancies, linked shortages awaiting PO.
  - *Gate Staff:* Expected arrivals today, vehicles currently inside plant, flagged/unscheduled entries, completed exits today.
  - *Warehouse Staff:* Vehicles waiting for unloading, draft/under-inspection GRNs, verified GRNs awaiting posting, pending production material issues, low-stock alerts.
  - *Production Manager:* Production requirements by readiness (`READY` / `PARTIALLY_READY` / `NOT_READY`), active reservations, open shortages by due date, materials expected soon (informational).
  - *Admin:* Active/locked users, recent security/audit events, system configuration health, pending operational exceptions.
- **User Permissions:** Each role sees strictly its permitted dashboard widgets and aggregated endpoints.
- **Workflows:** Load dashboard summary API → Drill down directly into filtered lists/detail pages.
- **Dependencies:** Aggregated read queries across operational collections (optimized with MongoDB aggregation pipelines and targeted indexes).

### Module 15: Reports and Analytics
- **Purpose:** Deliver structured operational reports and historical trend analytics for management review, supplier evaluation, and audit compliance.
- **Key Reports:**
  1. Purchase Order Fulfillment Report (ordered vs. dispatched vs. received vs. accepted vs. pending).
  2. Supplier Delivery Performance & Lead-Time Variance Report (on-time vs. delayed, rejection %).
  3. Gate Arrival & Vehicle Turnaround Report (arrival to warehouse handoff to exit duration).
  4. Goods Receipt & Discrepancy Summary Report (short/excess/damaged/rejected rates by supplier/material).
  5. Current Inventory Valuation & Stock Breakdown Report (on-hand, reserved, available, quarantine, rejected).
  6. Stock Movement / Ledger Statement Report (per material and date range).
  7. Production Readiness & Shortage Aging Report.
  8. Audit Activity Summary Report (`ADMIN` / `PLANT_MANAGER` only).
- **User Permissions:** Role-filtered report access (e.g., Gate Staff limited to Gate Turnaround report; Admin/Plant Manager full access; Purchase Manager excludes user-security audit reports). Export formats: CSV (server-generated with formula-injection sanitization) and print-friendly React views.
- **Workflows:** Select report + filters (date range, supplier, material, status) → View paginated preview + summary KPIs/charts (Recharts or similar JS charting lib) → Download CSV or print.
- **Dependencies:** Read-only MongoDB aggregations across operational collections.

### Module 16: Audit Logs
- **Purpose:** Maintain a tamper-resistant, searchable chronological record of all significant business, security, and administrative actions (**BR-11**).
- **Key Fields:** `action` (e.g., `PO_APPROVED`, `GRN_POSTED`, `STOCK_ADJUSTMENT_APPROVED`, `USER_ROLE_CHANGED`, `LOGIN_FAILED`), `module`, `entityType`, `entityId`, `entityNumber`, `actorId`, `actorName`, `actorRole`, `outcome` (`SUCCESS`, `FAILURE`), `summary`, `changes` (`before`, `after` sanitized snapshots—never passwords/tokens), `ipAddress`, `userAgent`, `requestId`, `createdAt`.
- **User Permissions:** Read-only for `ADMIN` and `PLANT_MANAGER` (with sensitive auth logs restricted to `ADMIN` if preferred). No create/update/delete API routes exposed to users.
- **Workflows:** Filter by date range, module, entity ID, actor, action, outcome → Inspect before/after diff drawer → Export CSV for compliance audits.
- **Dependencies:** Written by all other modules.

### Module 17: In-App Notifications
- **Purpose:** Alert the right roles promptly when handoffs, exceptions, approvals, or shortages require action.
- **Key Fields:** `recipientUserId` (or fan-out per role to individual user rows for clean per-user read tracking), `type`, `severity` (`INFO`, `WARNING`, `CRITICAL`), `title`, `message`, `entityType`, `entityId`, `entityNumber`, `actionUrl`, `isRead`, `readAt`, `createdAt`.
- **User Permissions:** Authenticated users can read and mark **only their own** notifications as read.
- **Trigger Events:** PO pending approval / approved / cancelled; Dispatch logged / overdue; Gate arrival / flagged / unscheduled; GRN posted / discrepancy detected; Shortage created / critical / stock replenished; Stock adjustment pending approval / approved; Low stock / reorder breach.
- **Workflows:** Bell icon badge with unread count (polled periodically, e.g., 30–60s, keeping architecture simple without requiring WebSockets in v1) → Notification drawer/page → Click navigates directly to target record & marks read.
- **Dependencies:** `users`, operational service events.

### Module 18: Application Settings
- **Purpose:** Centralise configurable operational parameters so business rules can be tuned safely without code redeployment.
- **Key Fields:** `plantName`, `plantCode`, `timezone`, `currency`, `defaultWarehouseLocation`, `documentPrefixes` (`PO`, `DSP`, `GE`, `GRN`, `DISC`, `PR`, `SHG`, `TXN`, `ADJ`), `poApprovalRequired`, `poApprovalThresholdAmount`, `grnRequireDualVerification` (creator != verifier), `excessQuantityPolicy` (`HOLD_FOR_APPROVAL`, `ALLOW_WITH_TOLERANCE`), `excessTolerancePercent`, `allowPartialReadinessStart`, `stockAdjustmentApprovalRequired`, `lowStockAlertEnabled`, `sessionSettings` (`maxFailedLogins`, `lockoutMinutes`), `updatedBy`, `updatedAt`.
- **User Permissions:** `ADMIN`: full edit access. `PLANT_MANAGER`: read access (and optional approval-policy view). Other roles: read only non-sensitive operational subsets via bootstrap config endpoint.
- **Workflows:** Admin updates setting → Zod validation → Persists + writes `auditLogs` entry showing old/new values.
- **Dependencies:** `auditLogs`, read by PO, GRN, Readiness, Auth, and Counter services.

---

## 3. Non-Functional Requirements (NFRs)

| Category | Requirement | Target / Standard |
| --- | --- | --- |
| **Performance** | Typical list/detail API response time (p95) under normal plant load (up to 50 concurrent users, 100k ledger records). | `< 300 ms` (read), `< 600 ms` (transactional write). |
| **Reliability & Integrity** | Zero partial updates during GRN posting, reservation, production issue, or stock adjustment. | MongoDB multi-document ACID transactions (replica set required). |
| **Idempotency** | Duplicate HTTP requests/retries on critical posting routes never duplicate ledger entries or stock balances. | `Idempotency-Key` + atomic status predicate + unique compound DB index. |
| **Security** | Protection against OWASP Top 10 (injection, broken access control, XSS, CSRF, brute-force, data exposure). | bcrypt (12 rounds), short-lived JWT + HttpOnly refresh cookie, Helmet, CORS allowlist, Zod strict schemas, rate limiting, Mongo sanitize, server-side RBAC. |
| **Auditability** | Complete traceability for all stock and critical state transitions. | Immutable `stockTransactions` & `auditLogs`; no delete/edit APIs. |
| **Usability & Responsiveness** | Usable by office managers on desktop (`1280px+`) and gate/warehouse staff on tablets (`768px+`). | Responsive Tailwind CSS UI, clear status badges, keyboard-friendly forms, accessible contrast. |
| **Maintainability** | Clear modular JS/JSX codebase, consistent conventions, linted and tested. | Layered architecture, ESLint/Prettier, JSDoc comments on core service contracts. |
| **Testability** | Automated verification of business rules, RBAC, and transactions. | Unit + integration + UI tests (Vitest, Supertest, React Testing Library, `mongodb-memory-server` replica set). |
| **Scalability (Realistic)** | Support multi-year operational history without degrading dashboard/list performance. | Compound indexes, mandatory pagination (default 20, max 100), archived reporting queries. |
| **Observability** | Traceable runtime failures and request correlation. | Structured JSON logging with `requestId`, `/api/v1/health` readiness endpoint, centralized error handler. |

---

## 4. Assumptions & Unresolved Business Decisions

Rather than silently inventing enterprise policy, the following items are flagged for confirmation prior to implementation (with **recommended v1 defaults** documented so development can proceed smoothly once approved):

| ID | Topic | Assumption / Open Question | Recommended v1 Default | Impact if Changed |
| --- | --- | --- | --- | --- |
| **A-01** | **Supplier Portal Access** | Will external suppliers log into Samanvay to submit dispatches, or will internal staff record dispatches from supplier challans/emails? | Internal `PURCHASE_MANAGER` records supplier dispatches in v1. | Adds external auth role, tenant-data isolation, and onboarding UI if enabled. |
| **A-02** | **Warehouse Structure** | Is the plant a single store (`MAIN_STORE`), or does it track multiple warehouses/zones/bins? | Single default `warehouseLocation` field (`MAIN_STORE`) + optional free-text `storageBin` on GRN lines. | Multi-warehouse transfers require a `STOCK_TRANSFER` workflow and UI location selector. |
| **A-03** | **Excess Quantity Policy** | When a supplier delivers more than the ordered PO quantity, can Warehouse Staff accept & post the excess immediately, or must it be held pending PO amendment/approval? | Hold excess separately (`excessQty` discrepancy); only up to `expectedQty` posts automatically unless `PLANT_MANAGER`/`PURCHASE_MANAGER` approves excess acceptance. | Directly affects GRN posting logic and discrepancy resolution workflow. |
| **A-04** | **PO Approval Workflow** | Do all POs require `PLANT_MANAGER` approval, only those above a value threshold, or can `PURCHASE_MANAGER` self-approve? | Configurable in `settings`: `poApprovalRequired = true`, threshold-based or Plant Manager approval for all POs above threshold. | Affects PO state transitions and approval queue UI. |
| **A-05** | **Dual Verification on GRN** | Must the user who *posts* a GRN be different from the user who *created/counted* it (four-eyes principle)? | Configurable (`grnRequireDualVerification = false` for small teams, toggleable to `true` for stricter plants). | Changes Warehouse Staff workflow when only one clerk is on shift. |
| **A-06** | **Batch / Lot & Expiry Tracking** | Do raw materials require FIFO/FEFO lot-level stock tracking and expiry dates (e.g., chemicals, food-grade inputs)? | Record optional `batchNumber` on GRN lines for traceability, but maintain aggregate SKU-level `inventoryBalances` in v1. | Lot-level allocation substantially complicates `inventoryBalances`, `stockReservations`, and picking UI. |
| **A-07** | **Valuation / Costing Method** | Are financial costing methods (FIFO, Weighted Average Cost) required, or is Samanvay quantity-first with indicative PO unit prices? | Quantity-first operations; optional `standardCost` / PO `unitPrice` for procurement value reports only. | Accounting costing changes ledger schema and financial close workflows. |
| **A-08** | **Unscheduled Gate Arrivals** | Can a vehicle arrive without a prior dispatch record (urgent/local purchase)? | Allowed only as a `FLAGGED` / `unscheduledFlag: true` entry linked to an approved PO (or held at gate pending Purchase Manager confirmation). | Tightens or loosens Gate Staff UX during urgent deliveries. |
| **A-09** | **Production Readiness Threshold** | If 1 of 5 required materials is short, should header readiness be `NOT_READY` or `PARTIALLY_READY`? | `READY` = all lines 100% covered; `PARTIALLY_READY` = some lines covered (>0%) but at least one line short; `NOT_READY` = zero stock available for one or more required lines (configurable alert emphasis). | Affects dashboard KPI percentages and warning severity. |
| **A-10** | **Multi-Plant Support** | Will Samanvay serve one manufacturing plant or multiple plants sharing one database? | Single-plant v1 with `warehouseLocation` ready for expansion. | Multi-plant adds `plantId` scoping across all collections and RBAC rules. |
| **A-11** | **Manual Stock Adjustment Approval** | Can `WAREHOUSE_STAFF` apply small adjustments directly, or must every adjustment require `PLANT_MANAGER` approval? | Every manual adjustment requires `PLANT_MANAGER` approval (`PENDING_APPROVAL` → `APPROVED`). | Balances audit strictness against warehouse speed. |
| **A-12** | **Pricing Visibility** | Should `WAREHOUSE_STAFF`, `GATE_STAFF`, and `PRODUCTION_MANAGER` see PO unit prices and supplier payment terms? | Hide unit prices/totals from `GATE_STAFF`, `WAREHOUSE_STAFF`, and `PRODUCTION_MANAGER` via API projection DTOs. | Simple projection change per business preference. |
