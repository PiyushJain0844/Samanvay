# Samanvay – Database Design (MongoDB / Mongoose)

## 1. Design Principles

- **MongoDB Document Strategy:** Embed line items directly inside bounded transactional documents (`purchaseOrders`, `dispatches`, `goodsReceipts`, `productionRequirements`) because they are always created, read, and updated together and stay well below the 16 MB BSON limit.
- **Reference Independent Entities:** Keep high-growth, independently queried, or cross-referenced entities in separate collections (`suppliers`, `materials`, `inventoryBalances`, `stockTransactions`, `materialDiscrepancies`, `stockReservations`, `materialShortages`, `auditLogs`, `notifications`).
- **Numeric Precision:** Use JavaScript safe numbers rounded consistently (e.g., max 4 decimal places for decimal UoMs like `KG`/`LTR`, integers for `PCS`/`BOX`) validated at service level. Avoid floating-point drift using helper `roundQty(value, decimals)` or MongoDB `Decimal128` for currency if accounting precision is later required.
- **Immutability:** `stockTransactions` and `auditLogs` are strictly append-only (no `updatedAt`, no edit/delete endpoints).
- **Soft Deactivation over Hard Delete:** Master records (`users`, `suppliers`, `materials`) use `status: 'INACTIVE'` instead of deletion to preserve historical referential traceability.
- **Atomic Document Numbers:** Human-readable codes (`PO-2026-0001`, `GRN-2026-0001`, etc.) come from the `counters` collection via `findOneAndUpdate({ $inc: { seq: 1 } }, { upsert: true, new: true })`.

---

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : "has"
    USERS ||--o{ AUDIT_LOGS : "performs"
    USERS ||--o{ NOTIFICATIONS : "receives"

    SUPPLIERS ||--o{ PURCHASE_ORDERS : "receives"
    MATERIALS ||--o{ INVENTORY_BALANCES : "tracked in"
    MATERIALS ||--o{ STOCK_TRANSACTIONS : "ledger for"

    PURCHASE_ORDERS ||--o{ DISPATCHES : "fulfilled by"
    DISPATCHES ||--o| GATE_ARRIVALS : "checked in at"
    PURCHASE_ORDERS ||--o{ GOODS_RECEIPTS : "received via"
    GATE_ARRIVALS ||--o| GOODS_RECEIPTS : "unloaded as"

    GOODS_RECEIPTS ||--o{ MATERIAL_DISCREPANCIES : "records"
    GOODS_RECEIPTS ||--o{ STOCK_TRANSACTIONS : "posts"
    STOCK_ADJUSTMENTS ||--o{ STOCK_TRANSACTIONS : "posts"

    PRODUCTION_REQUIREMENTS ||--o{ STOCK_RESERVATIONS : "reserves"
    INVENTORY_BALANCES ||--o{ STOCK_RESERVATIONS : "allocates"
    PRODUCTION_REQUIREMENTS ||--o{ MATERIAL_SHORTAGES : "identifies"
    PURCHASE_ORDERS ||--o{ MATERIAL_SHORTAGES : "mitigates"
    INVENTORY_BALANCES ||--o{ STOCK_TRANSACTIONS : "summarizes"
```

---

## 3. Core Inventory Quantity Model & Invariants

Every `inventoryBalances` document maintains **distinct, non-overlapping buckets** per `(materialId, warehouseLocation)`:

| Field | Meaning | Included in Production Readiness? |
| --- | --- | --- |
| `onHandQty` | Physically stored **accepted, usable** material inside the warehouse. | Indirectly (via `availableQty`) |
| `reservedQty` | Subset of `onHandQty` locked for active `productionRequirements`. | **NO** for other requirements (**BR-09**) |
| `availableQty` | **Freely available stock** = `onHandQty - reservedQty`. | **YES** (**BR-08**) |
| `damagedQuarantineQty` | Damaged goods physically segregated pending RTV/scrap/disposition. | **NO** (**BR-05**) |
| `rejectedQty` | Quality-rejected goods physically segregated pending RTV/disposal. | **NO** (**BR-05**) |

### Mathematical Invariants (Must Always Hold)
1. `onHandQty >= 0`
2. `reservedQty >= 0`
3. `availableQty >= 0`
4. `availableQty === onHandQty - reservedQty`
5. `damagedQuarantineQty >= 0`
6. `rejectedQty >= 0`
7. **Derived Incoming Pipeline (never stored in `inventoryBalances`):**
   - `inTransitQty` = sum of dispatched lines where dispatch status is `SCHEDULED` or `IN_TRANSIT`.
   - `atGateQty` = sum of dispatched lines where gate arrival is `ARRIVED` / `AWAITING_UNLOAD` / `SENT_TO_WAREHOUSE` (not yet GRN-posted).
   - `pendingInspectionQty` = sum of GRN lines where status is `DRAFT` / `UNDER_INSPECTION` / `VERIFIED` (not yet `POSTED`).

---

## 4. Collection Specifications

*All collections include `createdAt` and `updatedAt` via Mongoose `{ timestamps: true }` unless marked append-only (only `createdAt`).*

### 4.1 `users` *(Implemented in `server/models/User.js`)*

| Field | Type | Required | Constraints / Validation / Notes |
| --- | --- | :---: | --- |
| `_id` | ObjectId | Auto | Primary key |
| `fullName` | String | Yes | Trimmed, `minlength: 2`, `maxlength: 100` |
| `email` | String | Yes | Trimmed, normalized `lowercase`, `maxlength: 254`, email format regex, unique index |
| `passwordHash` | String | Yes | `select: false`, `minlength: 20` (bcrypt hash only; never plaintext or serialized) |
| `employeeId` | String | No | Trimmed, normalized `uppercase`, `2–30` chars (`A-Z`, `0-9`, `-`, `_`), sparse unique index |
| `phoneNumber` | String | No | Trimmed, `7–15` digits (optional `+`, spaces, hyphens, parentheses) |
| `role` | String | Yes | Lowercase enum, **no admin default** (see controlled role list below) |
| `department` | String | No | Lowercase enum: `administration`, `procurement`, `security`, `warehouse`, `production`, `quality`, `management`, `operations` |
| `isActive` | Boolean | Yes | Default `true` (soft deactivation preserves historical traceability) |
| `lastLoginAt` | Date | No | Default `null` |
| `failedLoginAttempts` | Number | No | Default `0`, `min: 0`, `select: false` (account lockout tracking) |
| `lockUntil` | Date | No | Default `null`, `select: false` |
| `mustChangePassword` | Boolean | No | Default `false` |
| `createdAt` | Date | Auto | Managed by Mongoose `timestamps: true` |
| `updatedAt` | Date | Auto | Managed by Mongoose `timestamps: true` |

**Controlled Role Definitions (`server/config/roles.js`):**
- `admin` — System Administrator
- `purchase_manager` — Purchase Manager
- `gate_staff` — Security Gate Staff
- `warehouse_staff` — Warehouse / Stores Staff
- `production_manager` — Production Manager
- `plant_manager` — Plant Manager

**Indexes:**
- `{ email: 1 }` — unique (`uniq_users_email`)
- `{ employeeId: 1 }` — unique, sparse (`uniq_users_employee_id_sparse`)
- `{ role: 1, isActive: 1 }` — non-unique query index (`idx_users_role_is_active`)

**Safe Serialization (`server/utils/userSerializer.js`):**
- `toJSON` transform, `user.toSafeObject()`, and `serializeUser(user)` use an explicit field allowlist that excludes `passwordHash`, `failedLoginAttempts`, `lockUntil`, and `__v`.

### 4.2 `refreshTokens`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `userId` | ObjectId | Ref `users`, required |
| `tokenHash` | String | SHA-256 hex, unique, required |
| `familyId` | String | Token rotation family for reuse detection |
| `expiresAt` | Date | Required, TTL index (`expireAfterSeconds: 0`) |
| `revokedAt` | Date | Nullable |
| `replacedByTokenHash` | String | Nullable |
| `ipAddress` | String | Optional |
| `userAgent` | String | Optional |

- **Indexes:** `{ tokenHash: 1 }` (unique), `{ userId: 1, revokedAt: 1 }`, `{ expiresAt: 1 }` (TTL).

### 4.3 `suppliers`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `supplierCode` | String | Required, unique, uppercase |
| `name` | String | Required, indexed |
| `legalName` | String | Optional |
| `contactPerson` | String | Optional |
| `email` | String | Optional, lowercase |
| `phone` | String | Optional |
| `address` | Subdoc | `{ line1, line2, city, state, postalCode, country }` |
| `taxId` | String | Optional, sparse unique |
| `defaultLeadTimeDays` | Number | Default `7`, min `0` |
| `paymentTerms` | String | Optional |
| `status` | String | Enum: `ACTIVE`, `INACTIVE`, `BLOCKED` |
| `notes` | String | Optional |
| `createdBy` / `updatedBy` | ObjectId | Ref `users` |

- **Indexes:** `{ supplierCode: 1 }` (unique), `{ status: 1, name: 1 }`, `{ taxId: 1 }` (unique, sparse).

### 4.4 `materials` *(Implemented in `server/models/Material.js`)*

> Actual stock quantities are **never** stored on Material documents. `minimumStockLevel` and `reorderLevel` are reference thresholds only.

| Field | Type | Required | Constraints / Validation / Notes |
| --- | --- | :---: | --- |
| `_id` | ObjectId | Auto | Primary key |
| `materialCode` | String | Yes | Trimmed, normalized `uppercase`, `2–30` chars `[A-Z0-9_-]`, unique index |
| `materialName` | String | Yes | Trimmed, `2–150` chars |
| `description` | String | No | Trimmed, max `1000` chars |
| `category` | String | Yes | Enum: `raw_material`, `component`, `packaging`, `consumable`, `chemical`, `electrical`, `fastener`, `other` |
| `subCategory` | String | No | Trimmed, max `80` chars |
| `unitOfMeasurement` | String | Yes | Controlled uppercase enum from `server/config/units.js`: `PCS`, `KG`, `G`, `LTR`, `ML`, `MTR`, `SQM`, `CUM`, `BOX`, `SET`, `ROLL`, `PACK` |
| `specifications` | Array | No | `[{ key, value }]` key-value pairs |
| `minimumStockLevel` | Number | Yes | Default `0`, `min: 0` (reference threshold only) |
| `reorderLevel` | Number | Yes | Default `0`, `min: 0`, must be `>= minimumStockLevel` when `> 0` |
| `standardUnitPrice` | Number | No | `min: 0` (masked for non-pricing roles) |
| `preferredSupplier` | ObjectId | No | Ref `Supplier`, validated against existing records |
| `alternativeSuppliers` | [ObjectId] | No | Refs `Supplier`, deduplicated and validated |
| `status` | String | Yes | Enum: `active`, `inactive` (default `active`) |
| `createdBy` / `updatedBy` | ObjectId | Yes | Ref `User` |
| `createdAt` / `updatedAt` | Date | Auto | Managed by `timestamps: true` |

- **Indexes:** `{ materialCode: 1 }` (unique), `{ status: 1, category: 1 }`, `{ materialName: 1 }`, `{ preferredSupplier: 1 }`.

### 4.5 `purchaseOrders`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `poNumber` | String | Required, unique (e.g., `PO-2026-0001`) |
| `supplierId` | ObjectId | Ref `suppliers`, required |
| `poDate` | Date | Required |
| `expectedDeliveryDate` | Date | Required |
| `status` | String | Enum: `DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `ISSUED`, `PARTIALLY_DISPATCHED`, `DISPATCHED`, `PARTIALLY_RECEIVED`, `FULLY_RECEIVED`, `CLOSED`, `CANCELLED` |
| `currency` | String | Default `'INR'` |
| `totalEstimatedValue` | Number | Min `0`, server-computed from lines |
| `lines` | Array | Embedded PO lines (see below) |
| `terms` / `notes` | String | Optional |
| `submittedAt` | Date | Nullable |
| `approvedBy` / `approvedAt` | ObjectId / Date | Ref `users`, nullable |
| `issuedAt` | Date | Nullable |
| `closedBy` / `closedAt` / `closeReason` | Mixed | Nullable |
| `cancelReason` | String | Nullable |
| `createdBy` / `updatedBy` | ObjectId | Ref `users` |

**Embedded `lines[]`:**
- `_id` (ObjectId, used as `poLineId` reference)
- `materialId` (ObjectId, ref `materials`, required)
- `materialCode` / `materialName` / `unitOfMeasure` (snapshot for historical accuracy)
- `orderedQty` (Number, `> 0`)
- `unitPrice` (Number, `>= 0`)
- `lineTotal` (Number, computed)
- `dispatchedQty` (Number, default `0`)
- `receivedQty` (Number, default `0`)
- `acceptedQty` (Number, default `0`)
- `rejectedQty` (Number, default `0`)
- `damagedQty` (Number, default `0`)
- `pendingQty` (Number, computed `max(0, orderedQty - acceptedQty)`)
- `lineStatus` (`OPEN`, `PARTIAL`, `COMPLETE`, `SHORT_CLOSED`)

- **Indexes:** `{ poNumber: 1 }` (unique), `{ supplierId: 1, status: 1 }`, `{ status: 1, expectedDeliveryDate: 1 }`, `{ 'lines.materialId': 1 }`.

### 4.6 `dispatches`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `dispatchNumber` | String | Required, unique (`DSP-2026-0001`) |
| `poId` | ObjectId | Ref `purchaseOrders`, required |
| `supplierId` | ObjectId | Ref `suppliers`, required |
| `dispatchDate` | Date | Required |
| `expectedArrivalDate` | Date | Required |
| `transporterName` | String | Optional |
| `vehicleNumber` | String | Required, uppercase normalized |
| `driverName` / `driverPhone` | String | Optional |
| `lrNumber` | String | Optional (Lorry Receipt) |
| `invoiceNumber` / `challanNumber` | String | Optional (at least one recommended) |
| `status` | String | Enum: `SCHEDULED`, `IN_TRANSIT`, `ARRIVED`, `UNLOADING`, `COMPLETED`, `CANCELLED` |
| `lines` | Array | `[{ poLineId, materialId, materialCode, unitOfMeasure, dispatchedQty, packagingNotes }]` |
| `remarks` | String | Optional |
| `recordedBy` | ObjectId | Ref `users`, required |

- **Indexes:** `{ dispatchNumber: 1 }` (unique), `{ poId: 1, status: 1 }`, `{ supplierId: 1, expectedArrivalDate: 1 }`, `{ vehicleNumber: 1, status: 1 }`, `{ status: 1, expectedArrivalDate: 1 }`.

### 4.7 `gateArrivals`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `gateEntryNumber` | String | Required, unique (`GE-2026-0001`) |
| `dispatchId` | ObjectId | Ref `dispatches`, nullable (if unscheduled) |
| `poId` | ObjectId | Ref `purchaseOrders`, required |
| `supplierId` | ObjectId | Ref `suppliers`, required |
| `vehicleNumber` | String | Required, uppercase |
| `driverName` / `driverPhone` | String | Optional |
| `invoiceNumber` / `challanNumber` | String | Optional |
| `arrivalTime` | Date | Required, default `Date.now` |
| `dockAssigned` | String | Optional |
| `securityCheckStatus` | String | Enum: `PENDING`, `VERIFIED`, `FLAGGED` |
| `sealIntact` | Boolean | Optional |
| `unscheduledFlag` | Boolean | Default `false` |
| `status` | String | Enum: `ARRIVED`, `AWAITING_UNLOAD`, `SENT_TO_WAREHOUSE`, `COMPLETED`, `REJECTED_AT_GATE` |
| `exitTime` | Date | Nullable |
| `recordedBy` | ObjectId | Ref `users`, required |
| `remarks` | String | Optional |

- **Indexes:** `{ gateEntryNumber: 1 }` (unique), `{ status: 1, arrivalTime: -1 }`, `{ dispatchId: 1 }`, `{ poId: 1 }`, `{ vehicleNumber: 1, arrivalTime: -1 }`.

### 4.8 `goodsReceipts`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `grnNumber` | String | Required, unique (`GRN-2026-0001`) |
| `poId` | ObjectId | Ref `purchaseOrders`, required |
| `dispatchId` | ObjectId | Ref `dispatches`, nullable |
| `gateArrivalId` | ObjectId | Ref `gateArrivals`, nullable |
| `supplierId` | ObjectId | Ref `suppliers`, required |
| `warehouseLocation` | String | Required, default `'MAIN_STORE'` |
| `receivedDate` | Date | Required |
| `status` | String | Enum: `DRAFT`, `UNDER_INSPECTION`, `VERIFIED`, `POSTED`, `CANCELLED` |
| `isPosted` | Boolean | Required, default `false` (**BR-06** guard) |
| `postingIdempotencyKey` | String | Unique sparse index (prevents duplicate posting retries) |
| `verifiedBy` / `verifiedAt` | ObjectId / Date | Nullable |
| `postedBy` / `postedAt` | ObjectId / Date | Nullable |
| `lines` | Array | Embedded GRN lines (see below) |
| `remarks` | String | Optional |
| `createdBy` / `updatedBy` | ObjectId | Ref `users` |

**Embedded `lines[]`:**
- `_id` (ObjectId, used as `grnLineId`)
- `poLineId` (ObjectId, required)
- `materialId` (ObjectId, ref `materials`, required)
- `materialCode` / `materialName` / `unitOfMeasure` (snapshot)
- `expectedQty` (Number, `>= 0`)
- `receivedQty` (Number, `>= 0`)
- `acceptedQty` (Number, `>= 0`)
- `rejectedQty` (Number, `>= 0`)
- `damagedQty` (Number, `>= 0`)
- `shortQty` (Number, `>= 0`, server-computed `max(0, expectedQty - receivedQty)`)
- `excessQty` (Number, `>= 0`, server-computed `max(0, receivedQty - expectedQty)`)
- `excessAcceptedApproved` (Boolean, default `false` — per policy **A-03**)
- `batchNumber` / `storageBin` / `inspectionNotes` (String, optional)

- **Line Validation:** `receivedQty === acceptedQty + rejectedQty + damagedQty`.
- **Indexes:** `{ grnNumber: 1 }` (unique), `{ postingIdempotencyKey: 1 }` (unique, sparse), `{ poId: 1, status: 1 }`, `{ gateArrivalId: 1 }`, `{ status: 1, receivedDate: -1 }`, `{ 'lines.materialId': 1 }`.

### 4.9 `materialDiscrepancies`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `discrepancyNumber` | String | Unique (`DISC-2026-0001`) |
| `grnId` | ObjectId | Ref `goodsReceipts`, required |
| `grnLineId` | ObjectId | Required |
| `poId` | ObjectId | Ref `purchaseOrders`, required |
| `supplierId` | ObjectId | Ref `suppliers`, required |
| `materialId` | ObjectId | Ref `materials`, required |
| `type` | String | Enum: `SHORT`, `EXCESS`, `DAMAGED`, `QUALITY_REJECTED` |
| `quantity` | Number | `> 0`, required |
| `resolvedQty` | Number | `>= 0`, default `0` |
| `unitOfMeasure` | String | Required |
| `severity` | String | Enum: `LOW`, `MEDIUM`, `HIGH` |
| `status` | String | Enum: `OPEN`, `UNDER_REVIEW`, `PENDING_SUPPLIER`, `RESOLVED`, `CLOSED` |
| `resolutionType` | String | Nullable enum: `RETURN_TO_VENDOR`, `REPLACEMENT_EXPECTED`, `CREDIT_NOTE`, `SCRAPPED`, `EXCESS_APPROVED_PO_AMENDED`, `SHORT_CLOSED`, `WAIVED` |
| `resolutionNotes` | String | Optional |
| `assignedTo` / `resolvedBy` | ObjectId | Ref `users`, nullable |
| `resolvedAt` | Date | Nullable |

- **Indexes:** `{ discrepancyNumber: 1 }` (unique), `{ grnId: 1, grnLineId: 1, type: 1 }` (unique — prevents duplicate discrepancy generation), `{ status: 1, type: 1 }`, `{ supplierId: 1, status: 1 }`, `{ materialId: 1 }`.

### 4.10 `inventoryBalances`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `materialId` | ObjectId | Ref `materials`, required |
| `warehouseLocation` | String | Required, default `'MAIN_STORE'` |
| `onHandQty` | Number | Required, `>= 0`, default `0` |
| `reservedQty` | Number | Required, `>= 0`, default `0` |
| `availableQty` | Number | Required, `>= 0`, default `0` (`onHandQty - reservedQty`) |
| `damagedQuarantineQty` | Number | Required, `>= 0`, default `0` |
| `rejectedQty` | Number | Required, `>= 0`, default `0` |
| `lastMovementAt` | Date | Nullable |
| `version` | Number | Optimistic concurrency counter |

- **Indexes:** `{ materialId: 1, warehouseLocation: 1 }` (unique), `{ availableQty: 1 }`, `{ materialId: 1 }`.

### 4.11 `stockTransactions` *(Append-Only Immutable Ledger)*
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `transactionNumber` | String | Required, unique (`TXN-2026-00001`) |
| `materialId` | ObjectId | Ref `materials`, required |
| `warehouseLocation` | String | Required |
| `bucket` | String | Enum: `ON_HAND`, `RESERVED`, `DAMAGED_QUARANTINE`, `REJECTED` |
| `transactionType` | String | Enum: `GRN_RECEIPT`, `DAMAGED_QUARANTINE`, `QUALITY_REJECT`, `EXCESS_ACCEPT_IN`, `RESERVATION`, `RESERVATION_RELEASE`, `PRODUCTION_ISSUE`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `RTV_OUT`, `SCRAP_OUT` |
| `direction` | String | Enum: `IN`, `OUT`, `LOCK`, `UNLOCK` |
| `quantity` | Number | Required, `> 0` |
| `signedChange` | Number | Signed delta applied to `bucket` |
| `beforeQty` | Number | Required, `>= 0` |
| `afterQty` | Number | Required, `>= 0` |
| `referenceType` | String | Enum: `GOODS_RECEIPT`, `PRODUCTION_REQUIREMENT`, `STOCK_RESERVATION`, `STOCK_ADJUSTMENT`, `MATERIAL_DISCREPANCY` |
| `referenceId` | ObjectId | Required |
| `referenceNumber` | String | Required |
| `referenceLineId` | ObjectId | Optional (e.g., `grnLineId`) |
| `idempotencyKey` | String | Unique sparse index |
| `reason` | String | Required |
| `performedBy` | ObjectId | Ref `users`, required |
| `approvedBy` | ObjectId | Ref `users`, nullable |
| `createdAt` | Date | Immutable timestamp |

- **Indexes:**
  - `{ transactionNumber: 1 }` (unique)
  - `{ idempotencyKey: 1 }` (unique, sparse)
  - `{ referenceType: 1, referenceId: 1, referenceLineId: 1, bucket: 1, transactionType: 1 }` (unique, partial/sparse for `GOODS_RECEIPT` postings — database-level **BR-06** guarantee)
  - `{ materialId: 1, createdAt: -1 }`
  - `{ transactionType: 1, createdAt: -1 }`
  - `{ referenceId: 1, referenceType: 1 }`

### 4.12 `stockAdjustments` *(Controlled Manual Adjustment Workflow)*
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `adjustmentNumber` | String | Unique (`ADJ-2026-0001`) |
| `materialId` | ObjectId | Ref `materials`, required |
| `warehouseLocation` | String | Default `'MAIN_STORE'` |
| `bucket` | String | Enum: `ON_HAND`, `DAMAGED_QUARANTINE`, `REJECTED` |
| `adjustmentType` | String | Enum: `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `SCRAP_OUT` |
| `quantity` | Number | `> 0`, required |
| `reasonCategory` | String | Enum: `CYCLE_COUNT_GAIN`, `CYCLE_COUNT_LOSS`, `STORAGE_DAMAGE`, `OPENING_STOCK`, `CORRECTION` |
| `reason` | String | Required, min 10 chars |
| `status` | String | Enum: `PENDING_APPROVAL`, `APPROVED`, `REJECTED`, `CANCELLED` |
| `requestedBy` | ObjectId | Ref `users`, required |
| `approvedBy` / `approvedAt` | ObjectId / Date | Nullable |
| `rejectionReason` | String | Nullable |

- **Indexes:** `{ adjustmentNumber: 1 }` (unique), `{ status: 1, createdAt: -1 }`, `{ materialId: 1 }`.

### 4.13 `productionRequirements`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `requirementNumber` | String | Unique (`PR-2026-0001`) |
| `title` | String | Required |
| `productCode` / `batchNumber` | String | Optional |
| `plannedStartDate` | Date | Required |
| `plannedEndDate` | Date | Optional |
| `priority` | String | Enum: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` |
| `status` | String | Enum: `DRAFT`, `SUBMITTED`, `CHECKED`, `RESERVED`, `PARTIALLY_ISSUED`, `ISSUED`, `IN_PRODUCTION`, `COMPLETED`, `CANCELLED` |
| `readinessStatus` | String | Enum: `NOT_EVALUATED`, `READY`, `PARTIALLY_READY`, `NOT_READY` |
| `lastEvaluatedAt` | Date | Nullable |
| `lines` | Array | `[{ _id, materialId, materialCode, unitOfMeasure, requiredQty, allocatedQty, issuedQty, availableSnapshotQty, shortageQty, lineReadiness }]` |
| `notes` | String | Optional |
| `createdBy` / `approvedBy` | ObjectId | Ref `users` |

- **Indexes:** `{ requirementNumber: 1 }` (unique), `{ status: 1, plannedStartDate: 1 }`, `{ readinessStatus: 1, priority: 1 }`, `{ 'lines.materialId': 1 }`.

### 4.14 `stockReservations`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `productionRequirementId` | ObjectId | Ref `productionRequirements`, required |
| `requirementLineId` | ObjectId | Required |
| `inventoryBalanceId` | ObjectId | Ref `inventoryBalances`, required |
| `materialId` | ObjectId | Ref `materials`, required |
| `warehouseLocation` | String | Default `'MAIN_STORE'` |
| `reservedQty` | Number | Original/total reserved (`> 0`) |
| `consumedQty` | Number | Issued to production (`>= 0`) |
| `releasedQty` | Number | Released back to available (`>= 0`) |
| `activeQty` | Number | Remaining locked (`reservedQty - consumedQty - releasedQty`) |
| `status` | String | Enum: `ACTIVE`, `PARTIALLY_CONSUMED`, `CONSUMED`, `RELEASED` |
| `reservedBy` | ObjectId | Ref `users`, required |

- **Indexes:** `{ productionRequirementId: 1, status: 1 }`, `{ materialId: 1, status: 1 }`, `{ inventoryBalanceId: 1, status: 1 }`.

### 4.15 `materialShortages`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `shortageNumber` | String | Unique (`SHG-2026-0001`) |
| `productionRequirementId` | ObjectId | Ref `productionRequirements`, nullable (if reorder-level alert) |
| `materialId` | ObjectId | Ref `materials`, required |
| `requiredQty` | Number | `> 0` |
| `availableAtDetectionQty` | Number | `>= 0` |
| `shortageQty` | Number | `> 0` |
| `unitOfMeasure` | String | Required |
| `severity` | String | Enum: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` |
| `requiredByDate` | Date | Nullable |
| `linkedPoId` | ObjectId | Ref `purchaseOrders`, nullable |
| `status` | String | Enum: `OPEN`, `PO_RAISED`, `IN_TRANSIT`, `PARTIALLY_RESOLVED`, `RESOLVED`, `CANCELLED` |
| `ownerId` | ObjectId | Ref `users`, nullable |
| `notes` | String | Optional |
| `resolvedAt` | Date | Nullable |

- **Indexes:** `{ shortageNumber: 1 }` (unique), `{ productionRequirementId: 1, materialId: 1, status: 1 }`, `{ status: 1, severity: 1, requiredByDate: 1 }`, `{ materialId: 1, status: 1 }`.

### 4.16 `auditLogs` *(Append-Only)*
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `action` | String | Required (e.g., `GRN_POSTED`, `PO_APPROVED`, `LOGIN_FAILED`) |
| `module` | String | Required |
| `entityType` | String | Required |
| `entityId` | ObjectId | Nullable (for failed login of unknown user) |
| `entityNumber` | String | Optional |
| `actorId` | ObjectId | Ref `users`, nullable |
| `actorName` / `actorRole` | String | Snapshot at time of event |
| `outcome` | String | Enum: `SUCCESS`, `FAILURE` |
| `summary` | String | Required |
| `changes` | Mixed | Sanitized `{ before, after }` (secrets stripped) |
| `ipAddress` / `userAgent` / `requestId` | String | Trace metadata |
| `createdAt` | Date | Immutable timestamp |

- **Indexes:** `{ createdAt: -1 }`, `{ module: 1, action: 1, createdAt: -1 }`, `{ entityType: 1, entityId: 1, createdAt: -1 }`, `{ actorId: 1, createdAt: -1 }`.

### 4.17 `notifications`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `recipientUserId` | ObjectId | Ref `users`, required |
| `type` | String | Required (e.g., `GRN_DISCREPANCY`, `SHORTAGE_CRITICAL`, `PO_APPROVAL_REQUIRED`) |
| `severity` | String | Enum: `INFO`, `WARNING`, `CRITICAL` |
| `title` | String | Required |
| `message` | String | Required |
| `entityType` / `entityId` / `entityNumber` | Mixed | Deep-link metadata |
| `actionUrl` | String | Relative React route (e.g., `/goods-receipts/<id>`) |
| `isRead` | Boolean | Default `false` |
| `readAt` | Date | Nullable |

- **Indexes:** `{ recipientUserId: 1, isRead: 1, createdAt: -1 }`, `{ createdAt: 1 }` (optional TTL e.g., 90 days if approved).

### 4.18 `settings` & `counters`

**`settings`** (singleton document keyed by `key: 'PLANT_CONFIG'`):
- `plantName`, `plantCode`, `timezone`, `currency`, `defaultWarehouseLocation`
- `documentPrefixes` (`{ PO, DSP, GE, GRN, DISC, PR, SHG, TXN, ADJ }`)
- `poApprovalRequired`, `poApprovalThresholdAmount`
- `grnRequireDualVerification`
- `excessQuantityPolicy` (`HOLD_FOR_APPROVAL` | `ALLOW_WITH_TOLERANCE`), `excessTolerancePercent`
- `stockAdjustmentApprovalRequired`
- `allowPartialReadinessStart`
- `lowStockAlertEnabled`
- `sessionSettings` (`{ maxFailedLogins, lockoutMinutes }`)
- `updatedBy`, `updatedAt`

**`counters`** (atomic sequence generator):
- `_id`: String key (e.g., `'GRN-2026'`, `'PO-2026'`, `'TXN-2026'`)
- `seq`: Number (atomically incremented via `$inc: { seq: 1 }`)

---

## 5. Mongoose Data Integrity Conventions & Transaction Deployment Requirements

### 5.1 Standardized Conventions (`server/utils/dbHelpers.js`)
- **Collection Naming:** Use camelCase collection names registered in `COLLECTION_NAMES` matching the 19 collections above (including the 12 primary operational collections: `users`, `suppliers`, `materials`, `purchaseOrders`, `dispatches`, `gateArrivals`, `goodsReceipts`, `inventoryBalances`, `stockTransactions`, `productionRequirements`, `notifications`, `auditLogs`).
- **ObjectId References:** Store cross-collection relationships as `mongoose.Schema.Types.ObjectId` with explicit `ref` matching the model name. Validate incoming route IDs using `assertValidObjectId(id, fieldName)` (returns `400 INVALID_ID` rather than leaking raw CastErrors).
- **Timestamps:** Mutable models inherit `baseSchemaOptions` (`timestamps: true`, `strict: true`, `versionKey: 'version'`). Append-only ledgers (`stockTransactions`, `auditLogs`) override timestamps to `{ createdAt: true, updatedAt: false }`.
- **Required Fields & Schema Validation:** Mark mandatory domain fields `required: true`, apply `trim: true` on codes/names, enforce enums and `min: 0` on quantities, and mirror API validation rules (Zod) at the Mongoose layer as a second line of defense.
- **Unique Indexes:** Define unique constraints explicitly on business keys (`email`, `employeeCode`, `supplierCode`, `materialCode`, document numbers) and idempotency keys (`postingIdempotencyKey`, ledger posting compound key). Disable automatic runtime index builds in production (`MONGODB_AUTO_INDEX=false`) and build indexes deliberately during deployment.
- **Atomic Operations:** Prefer conditional `findOneAndUpdate` filters (e.g., `{ _id, status: 'VERIFIED', isPosted: false }`) and `withTransaction(session)` for all balance-affecting mutations.

### 5.2 Multi-Document Transaction Deployment Requirements
MongoDB multi-document ACID transactions (`withTransaction` using `readConcern: 'snapshot'` and `writeConcern: 'majority'`) **require a Replica Set or Sharded Cluster**. Standalone `mongod` instances cannot execute transactions.

- **Production (Recommended):** Use **MongoDB Atlas** (all tiers run as a replica set by default) with a least-privilege database user, IP allowlist, TLS (`mongodb+srv://`), and automated backups.
- **Local Development (Windows PowerShell):**
  1. Start `mongod` with `--replSet rs0` (e.g., `mongod --dbpath C:\data\db --replSet rs0`).
  2. Initialize once via `mongosh`: `rs.initiate()`.
  3. Set `MONGODB_URI=mongodb://127.0.0.1:27017/samanvay?replicaSet=rs0` in `server/.env`.
- On startup, `server/server.js` invokes `checkTransactionSupport()` and logs a warning if connected to a standalone instance.

### 5.3 Concurrency & Idempotency Safeguards
- **Optimistic Compare-And-Set (`Inventory` & `StockReservation`):** All inventory mutations (`applyStockMovement`) and reservation balance updates (`releaseReservation`, `consumeReservation`) execute conditional `findOneAndUpdate` filters asserting unchanged `totalQuantity` / `reservedQuantity` (or `releasedQuantity` / `consumedQuantity`) so concurrent writers cannot lose updates or oversell stock even when running against a standalone dev instance; mismatches throw `409 INVENTORY_CONFLICT` or `409 RESERVATION_CONFLICT` before ledger entries are committed.
- **Deterministic Idempotency Keys:** `goods_receipt_in` (`GRN:<grnId>:MAT:<materialId>:LOC:<location>`), reservation initialization (`RES:<reservationId>:INIT`), and client-supplied `idempotencyKey` values on manual adjustments, transfers (`:OUT` / `:IN`), releases, and consumptions are checked session-scoped and enforced via the unique sparse index on `StockTransaction.idempotencyKey` (`11000` -> `409 DUPLICATE_TRANSACTION`).
- **Transaction-Scoped Side Effects:** Audit logs for transactional inventory and GRN postings are written inside the active Mongoose `session` so aborted transactions leave no orphan audit entries; reactive readiness sync and low-stock alerts run only post-commit.
- **Immutable Ledger Hooks:** `StockTransaction` blocks all `update*`, `replace*`, and `delete*` Mongoose query middleware hooks at the schema layer.

