# Samanvay – Business Workflows & State Machines

## 1. End-to-End Material Tracking & Production Readiness Workflow

This master workflow connects all six operational departments while enforcing **zero premature stock increases** (**BR-01**, **BR-02**, **BR-03**) and strict verification before inventory posting (**BR-04**).

```mermaid
flowchart TD
    A["Purchase Manager: Create and Issue PO"] -->|"No Stock Change (BR-01)"| B["Purchase Manager: Record Supplier Dispatch"]
    B -->|"No Stock Change (BR-02)"| C["Gate Staff: Log Vehicle Gate Arrival"]
    C -->|"No Stock Change (BR-03)"| D["Warehouse Staff: Unload, Count and Inspect"]
    D --> E["Warehouse Staff: Create and Verify GRN"]
    E --> F{"GRN Post Action (Idempotent, BR-06)"}
    F -->|"acceptedQty only (BR-04)"| G["Inventory: Increment onHandQty and availableQty"]
    F -->|"damagedQty / rejectedQty (BR-05)"| H["Quarantine / Rejected Buckets"]
    F -->|"shortQty / excessQty (BR-05)"| I["Material Discrepancies Record"]
    G --> J["Immutable Stock Ledger Entry (BR-07)"]
    H --> J
    G --> K["Production Manager: Run Readiness Check (BR-08)"]
    K -->|"Sufficient availableQty"| L["Reserve Stock (BR-09)"]
    K -->|"Shortfall detected"| M["Create Material Shortage Record"]
    M -->|"Escalate to Procurement"| A
    L --> N["Warehouse Staff: Issue Material to Production"]
    N --> J
```

---

## 2. Document Lifecycle State Machines

### 2.1 Purchase Order (PO) Lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PENDING_APPROVAL : Submit
    DRAFT --> CANCELLED : Cancel Draft
    PENDING_APPROVAL --> APPROVED : Plant Mgr Approve
    PENDING_APPROVAL --> DRAFT : Return for Revision
    PENDING_APPROVAL --> CANCELLED : Reject
    APPROVED --> ISSUED : Issue to Supplier
    APPROVED --> CANCELLED : Cancel Before Issue
    ISSUED --> PARTIALLY_DISPATCHED : Partial Dispatch Logged
    ISSUED --> DISPATCHED : Full Dispatch Logged
    ISSUED --> PARTIALLY_RECEIVED : Direct Partial GRN Posted
    ISSUED --> CANCELLED : Cancel (No Receipts)
    PARTIALLY_DISPATCHED --> DISPATCHED : Remaining Dispatched
    PARTIALLY_DISPATCHED --> PARTIALLY_RECEIVED : GRN Posted
    DISPATCHED --> PARTIALLY_RECEIVED : Partial GRN Posted
    DISPATCHED --> FULLY_RECEIVED : Full Accepted GRN Posted
    PARTIALLY_RECEIVED --> FULLY_RECEIVED : Remaining Accepted GRN Posted
    PARTIALLY_RECEIVED --> CLOSED : Short-Close with Reason
    FULLY_RECEIVED --> CLOSED : Close Completed PO
    CLOSED --> [*]
    CANCELLED --> [*]
```

*Note:* If `settings.poApprovalRequired === false` or the value is below threshold, `DRAFT` may transition directly to `APPROVED` by `PURCHASE_MANAGER`.

### 2.2 Supplier Dispatch Lifecycle

```mermaid
stateDiagram-v2
    [*] --> SCHEDULED
    SCHEDULED --> IN_TRANSIT : Vehicle Dispatched
    SCHEDULED --> CANCELLED : Cancel
    IN_TRANSIT --> ARRIVED : Gate Entry Logged
    IN_TRANSIT --> CANCELLED : Cancel / Diverted
    ARRIVED --> UNLOADING : Sent to Warehouse / GRN Started
    UNLOADING --> COMPLETED : GRN Posted
    COMPLETED --> [*]
    CANCELLED --> [*]
```

### 2.3 Vehicle Gate Arrival Lifecycle

```mermaid
stateDiagram-v2
    [*] --> ARRIVED
    ARRIVED --> AWAITING_UNLOAD : Security Verified
    ARRIVED --> REJECTED_AT_GATE : Failed Check / Wrong Delivery
    AWAITING_UNLOAD --> SENT_TO_WAREHOUSE : Dock Assigned
    SENT_TO_WAREHOUSE --> COMPLETED : Exit Logged After Unloading
    REJECTED_AT_GATE --> COMPLETED : Vehicle Exited
    COMPLETED --> [*]
```

### 2.4 Goods Receipt (GRN) Lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> UNDER_INSPECTION : Counts Entered / Dock Check Started
    DRAFT --> CANCELLED : Cancel Draft
    UNDER_INSPECTION --> VERIFIED : Qty Split Validated and Verified
    UNDER_INSPECTION --> DRAFT : Revise Counts
    UNDER_INSPECTION --> CANCELLED : Cancel
    VERIFIED --> POSTED : Post Once (ACID Transaction)
    VERIFIED --> UNDER_INSPECTION : Reopen Before Posting
    POSTED --> [*]
    CANCELLED --> [*]
```

> **Terminal State Guarantee:** Once a GRN reaches `POSTED` (`isPosted: true`), it can **never** be edited, cancelled, or posted again (**BR-06**). Any subsequent correction must go through a controlled `stockAdjustments` or `materialDiscrepancies` workflow so the audit ledger remains intact.

### 2.5 Production Requirement Lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> SUBMITTED : Submit Requirement
    DRAFT --> CANCELLED : Cancel
    SUBMITTED --> CHECKED : Run Readiness Check
    CHECKED --> RESERVED : Reserve Available Stock
    CHECKED --> CANCELLED : Cancel
    RESERVED --> PARTIALLY_ISSUED : Warehouse Issues Partial Qty
    RESERVED --> ISSUED : Warehouse Issues All Qty
    RESERVED --> CHECKED : Release Reservations
    PARTIALLY_ISSUED --> ISSUED : Remaining Qty Issued
    PARTIALLY_ISSUED --> IN_PRODUCTION : Production Started
    ISSUED --> IN_PRODUCTION : Production Started
    IN_PRODUCTION --> COMPLETED : Batch Completed
    CHECKED --> [*]
    COMPLETED --> [*]
    CANCELLED --> [*]
```

---

## 3. Critical Operational Sequence Diagrams

### 3.1 Atomic GRN Posting Workflow (Idempotent & Transactional)

```mermaid
sequenceDiagram
    participant WS as Warehouse Staff (UI)
    participant API as Express API (GRN Service)
    participant INV as Inventory & Ledger Service
    participant DB as MongoDB (Replica Set)

    WS->>API: POST /api/v1/goods-receipts/:id/post (Idempotency-Key)
    API->>DB: Start ClientSession + ACID Transaction
    API->>DB: Conditional Update GRN (status=VERIFIED, isPosted=false -> POSTED)
    alt Already Posted or Invalid Status
        API->>DB: Abort Transaction
        API-->>WS: 409 GRN_ALREADY_POSTED (or 422 INVALID_STATUS)
    else Lock Acquired
        API->>API: Validate line math: received = accepted + rejected + damaged
        API->>API: Check excessQty policy (hold unless approved)
        loop Each GRN Line
            API->>INV: Post acceptedQty to onHandQty & availableQty (GRN_RECEIPT)
            opt damagedQty > 0
                API->>INV: Post damagedQty to damagedQuarantineQty (DAMAGED_QUARANTINE)
                API->>DB: Create materialDiscrepancies (DAMAGED)
            end
            opt rejectedQty > 0
                API->>INV: Post rejectedQty to rejectedQty (QUALITY_REJECT)
                API->>DB: Create materialDiscrepancies (QUALITY_REJECTED)
            end
            opt shortQty > 0
                API->>DB: Create materialDiscrepancies (SHORT)
            end
            opt excessQty > 0
                API->>DB: Create materialDiscrepancies (EXCESS)
            end
            API->>DB: Update PO line received/accepted/rejected/damaged/pending
        end
        API->>DB: Sync PO, Dispatch, and Gate Arrival statuses
        API->>DB: Write auditLogs (GRN_POSTED)
        API->>DB: Create notifications (Purchase Mgr / Production Mgr / Plant Mgr)
        API->>DB: Commit Transaction
        API-->>WS: 200 OK { grn, ledgerEntriesCreated, discrepanciesCreated }
    end
```

### 3.2 Production Readiness Check, Reservation & Shortage Flow

```mermaid
sequenceDiagram
    participant PM as Production Manager
    participant API as Readiness Service
    participant DB as MongoDB

    PM->>API: POST /api/v1/production-requirements/:id/evaluate-readiness
    API->>DB: Load requirement lines & active reservations for this req
    API->>DB: Load live inventoryBalances (onHand, reserved, available, quarantine, rejected)
    API->>DB: Aggregate incoming pipeline (inTransit, atGate, pendingInspection)
    Note over API: Incoming and Quarantine are DISPLAY-ONLY (never added to available)
    API->>API: For each line compute effectiveAvailable = thisReqAllocated + freeAvailable
    API->>API: shortageQty = max(0, remainingRequired - effectiveAvailable)
    API->>API: Compute header status: READY / PARTIALLY_READY / NOT_READY
    API->>DB: Save readiness snapshot on requirement + auditLogs
    opt One or more lines have shortageQty > 0
        API->>DB: Upsert open materialShortages + notify Purchase & Plant Managers
    end
    API-->>PM: 200 OK { readinessStatus, lineBreakdown, incomingPipeline }
```

---

## 4. Detailed Quantity Math Examples

### Scenario A: Partial & Damaged Delivery
- **PO Ordered:** `100 KG` Steel Rod (`pendingQty = 100`).
- **Supplier Dispatched:** `80 KG`.
- **Gate Arrived:** Vehicle verified (`availableQty` stays **0**).
- **Warehouse GRN Verification:**
  - `expectedQty = 80` (against dispatch; note PO still expects 20 later).
  - `receivedQty = 78` physically unloaded.
  - Breakdown: `acceptedQty = 70`, `damagedQty = 5`, `rejectedQty = 3`.
  - Check: `70 + 5 + 3 = 78` ✓
  - Computed variances: `shortQty = max(0, 80 - 78) = 2`, `excessQty = 0`.
- **Upon GRN Posting:**
  - `inventoryBalances.onHandQty` increases by **+70** (`availableQty` +70).
  - `inventoryBalances.damagedQuarantineQty` increases by **+5**.
  - `inventoryBalances.rejectedQty` increases by **+3**.
  - `materialDiscrepancies` creates **3** records: `SHORT` (2 KG), `DAMAGED` (5 KG), `QUALITY_REJECTED` (3 KG).
  - `PO` line becomes: `acceptedQty = 70`, `pendingQty = 30`, status = `PARTIALLY_RECEIVED`.

### Scenario B: Excess Delivery (Policy: `HOLD_FOR_APPROVAL`)
- **PO Ordered:** `100 PCS` Bearing (`pendingQty = 100`).
- **Warehouse Received:** `110 PCS` (all good condition).
- `excessQty = 10 PCS`.
- Under default policy (**A-03**), `acceptedQty` capped at `100 PCS` for immediate posting; `10 PCS` logged in `EXCESS` discrepancy (`status: OPEN`).
- Plant Manager / Purchase Manager chooses either:
  1. **Return Excess to Vendor** (zero stock impact), or
  2. **Approve Excess Acceptance & Amend PO** (writes `EXCESS_ACCEPT_IN` ledger entry for +10 PCS and increments `onHandQty`).

### Scenario C: Production Readiness with Existing Reservation
- Material `M-STEEL`: `onHandQty = 100 KG`, `reservedQty = 60 KG` (for Batch A), so `availableQty = 40 KG`.
- Incoming pipeline: `50 KG` in transit, `30 KG` at gate (**excluded from readiness!**).
- Batch B requires `75 KG` of `M-STEEL`:
  - `effectiveAvailableForBatchB = 0 (allocated) + 40 (free available) = 40 KG`.
  - `shortageQty = 75 - 40 = 35 KG`.
  - Line status = `PARTIALLY_READY` (`SHORT`).
  - UI clearly informs planner: **"35 KG short right now (80 KG incoming in pipeline — not yet verified)."**

---

## 5. Edge Cases & Exception Handling Workflows

| Edge Case | System Behavior |
| --- | --- |
| **Vehicle arrives without dispatch record** | Gate Staff logs `unscheduledFlag: true`, `securityCheckStatus: 'FLAGGED'`, linked to open PO; Purchase Manager notified immediately before unloading proceeds. |
| **Multiple GRNs for a single PO or dispatch** | Fully supported—each GRN posts only its own incremental verified quantities and recalculates PO remaining `pendingQty`. |
| **Duplicate click / network timeout on "Post GRN"** | Frontend disables button + sends unique `Idempotency-Key`; backend conditional atomic update + unique ledger index guarantees **exactly one** posting; retry safely returns `409 GRN_ALREADY_POSTED` (or cached success metadata). |
| **Two Production Managers reserve the same last 50 units simultaneously** | MongoDB snapshot transaction checks `availableQty >= reserveQty` atomically; first succeeds, second receives `409 INSUFFICIENT_AVAILABLE_STOCK`. |
| **Material rejected after physical damage found in storage** | Warehouse Staff submits `stockAdjustments` (`STORAGE_DAMAGE`, `ADJUSTMENT_OUT` from `ON_HAND` or transfer to quarantine); Plant Manager approves before balance changes. |
| **Cancelled PO with open shortage** | Alert notifies Production Manager to reassign shortage to a new replacement PO. |
| **GRN posted with 0 acceptedQty (entire shipment rejected/damaged)** | Allowed! `onHandQty` stays unchanged; `damagedQuarantineQty`/`rejectedQty` and discrepancies + ledger entries post cleanly. |
