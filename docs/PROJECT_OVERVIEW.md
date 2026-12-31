# Samanvay – Project Overview

## 1. Executive Summary

**Samanvay** (*Industrial Material Tracking & Production Readiness Platform*) is an enterprise-oriented manufacturing operations management system built on the **MERN stack** (MongoDB, Express.js, React.js, Node.js) using JavaScript and JSX.

The platform connects procurement, suppliers, security gate staff, warehouse personnel, production planners, and plant leadership on a single source of truth. Its core purpose is to give manufacturing organisations complete, traceable visibility over incoming materials—from purchase order issuance through physical receipt and verification—and to evaluate accurately whether **actual, verified, unreserved inventory** is sufficient to start or continue production.

### Core Material Flow

```mermaid
flowchart LR
    PO["1. Purchase Order (Commitment Only)"] --> DSP["2. Supplier Dispatch (In-Transit Visibility)"]
    DSP --> GA["3. Vehicle Gate Arrival (Physical Gate Entry)"]
    GA --> WV["4. Warehouse Verification (Count & Quality Check)"]
    WV --> GRN["5. Goods Receipt (Post Once, Idempotent)"]
    GRN --> INV["6. Accepted Inventory (Available Stock)"]
    INV --> PR["7. Production Readiness (Allocation & Gap Analysis)"]
    WV -.-> DISC["Discrepancies (Short / Excess / Damaged / Rejected)"]
    DISC -.-> SUP["Supplier Claim / Procurement Action"]
```

> **Foundational Principle:** Inventory increases **only** when Warehouse Staff verify, accept, and atomically post a Goods Receipt (GRN). Neither purchase orders, supplier dispatches, nor gate arrivals ever mutate available stock.

---

## 2. Business Problem Statement

Mid-sized and growing manufacturing plants often operate with disconnected spreadsheets, paper gate registers, WhatsApp updates, and delayed ERP data entry. This fragmentation leads directly to operational and financial losses:

| Pain Point | Root Cause | Samanvay Solution |
| --- | --- | --- |
| **Lack of incoming material visibility** | Procurement, gate, and warehouse maintain separate logs. | Unified pipeline showing PO → Dispatch → Gate Arrival → Pending Inspection → Accepted Stock. |
| **Delayed supplier deliveries** | No proactive tracking of expected dispatch dates vs. actual arrival. | Dispatch tracking with ETA, overdue alerts, and supplier delivery performance reports. |
| **Vehicle arrival bottlenecks** | Manual paper gate registers slow unloading and confuse dock priorities. | Digital Gate Entry log linked directly to dispatch records, vehicle numbers, and timestamps. |
| **Ordered vs. received quantity mismatches** | Paper tallies are hard to reconcile against PO line items and challans. | Line-level GRN reconciliation comparing ordered, dispatched, received, accepted, short, and excess quantities. |
| **Damaged or rejected materials mixed into stock** | Poor quarantine segregation inflates usable stock counts. | Separate `damagedQuarantineQty` and `rejectedQty` buckets plus formal discrepancy records. |
| **Incorrect inventory records** | Double-posted receipts, untracked manual adjustments, and silent edits. | Idempotent GRN posting, MongoDB ACID transactions, and an append-only stock transaction ledger. |
| **Production delays from unexpected shortages** | Production planners check gross on-hand stock or open POs instead of freely available stock. | Real-time readiness engine using `availableQty = onHandQty - reservedQty`, excluding reserved and incoming stock. |
| **Poor inter-departmental communication** | Status updates rely on phone calls and verbal handoffs. | Role-scoped dashboards and event-driven in-app notifications at every handoff. |
| **Lack of traceability & accountability** | No immutable history of who approved, received, posted, or adjusted stock. | Immutable audit logs and ledger entries capturing actor, role, timestamp, reference document, and before/after values. |

---

## 3. Project Objectives & Success Criteria

1. **End-to-End Material Traceability:** Every unit of accepted, quarantined, rejected, reserved, or issued material traces back to a source document (`GRN`, `Production Requirement`, or `Approved Stock Adjustment`) and an authenticated user.
2. **Zero Premature Stock Inflation:** Enforce server-side state and transaction invariants guaranteeing PO creation, dispatch logging, and gate entry never alter stock balances.
3. **Accurate Production Readiness:** Enable Production and Plant Managers to determine immediately whether a production batch is `READY`, `PARTIALLY_READY`, or `NOT_READY` (shortage) based strictly on verified, unreserved stock.
4. **Controlled Discrepancy Handling:** Capture short, excess, damaged, and rejected quantities distinctly without corrupting available inventory counts.
5. **Audit-Ready Accountability:** Produce complete audit trails for all critical business operations, approvals, status changes, and inventory movements.
6. **Operational Velocity:** Deliver clear role-specific dashboards, actionable alerts, and exportable/printable operational reports (CSV/JSON and print-friendly views).

---

## 4. Scope Definition

### 4.1 In Scope (Target Platform)

- Web-based responsive enterprise application built strictly with **MongoDB, Express.js, React.js, and Node.js (JavaScript/JSX)**.
- **18 integrated functional modules** covering authentication/RBAC, master data (suppliers, materials), inbound workflow (PO, dispatch, gate arrival, GRN, discrepancies), inventory & ledger, production planning & readiness (requirements, readiness engine, reservations, shortages), dashboards, reports, audit logs, in-app notifications, and application settings.
- Multi-role internal access for **6 distinct operational roles**: Admin, Purchase Manager, Gate Staff, Warehouse Staff, Production Manager, and Plant Manager.
- Transactional integrity for stock postings, reservations, issues, and adjustments via MongoDB replica-set sessions.

### 4.2 Out of Scope (Current Architecture Baseline)

- Python, Flask, FastAPI, SQL databases, or AI/ML forecasting services.
- External ERP/SAP bi-directional sync, IoT weighbridge/barcode hardware drivers, or RFID readers (architecture keeps clean REST boundaries so integrations could be added later if approved).
- Email/SMS/WhatsApp external notification gateways (in-app notifications are in scope; external channels are documented as optional future extensions).
- Accounting/general ledger, invoice payment processing, taxation/GST filing, or payroll.
- Multi-company / multi-tenant SaaS billing (designed as a single-organisation, single-plant deployment initially; warehouse location field supports future multi-plant expansion).
- Supplier self-service login portal (deferred to avoid external attack surface in initial release; internal procurement staff record supplier dispatch details from supplier invoices/challans).

---

## 5. Stakeholders & User Groups

| Stakeholder | Role in Samanvay | Primary Value Gained |
| --- | --- | --- |
| **System Administrator** | `ADMIN` | Manages users, roles, system configuration, and monitors audit/security integrity. |
| **Procurement Team** | `PURCHASE_MANAGER` | Tracks PO fulfillment, supplier dispatches, late deliveries, and quantity/quality discrepancies. |
| **Security & Gate Team** | `GATE_STAFF` | Quickly verifies incoming vehicles against expected dispatches and records gate entry/exit. |
| **Warehouse & Stores Team** | `WAREHOUSE_STAFF` | Executes dock verification, records GRNs, isolates damaged/rejected items, posts accepted stock, and issues material to production. |
| **Production Planning Team** | `PRODUCTION_MANAGER` | Defines production material requirements, runs readiness checks, reserves stock, and tracks shortages. |
| **Plant Leadership** | `PLANT_MANAGER` | Oversees plant-wide KPIs, approves high-impact stock adjustments and shortage escalations, and reviews operational reports. |

---

## 6. Key Architecture Principles

- **Backend as the Single Source of Truth:** All business rules, quantity calculations, state transitions, and RBAC checks execute strictly in the Node.js/Express service layer. Frontend checks exist solely for UX guidance.
- **Immutable Financial-Grade Ledger:** Stock quantities are never arbitrarily overwritten without a paired immutable `stockTransactions` record explaining the exact reason and source document.
- **Idempotency by Design:** Posting a GRN or applying a critical stock mutation uses atomic status guards, idempotency keys, and unique database indexes to make duplicate execution impossible.
- **Explicit Separation of Concerns:** Clean layered architecture — Routes → Auth/RBAC & Validation Middleware → Controllers → Services → Mongoose Models.
- **Simplicity Within MERN:** Avoid premature microservices or heavy external brokers. A well-structured modular monolith delivers strong transactional guarantees, easier testing, and straightforward deployment.

---

## 7. Related Documentation

| Document | Purpose |
| --- | --- |
| [REQUIREMENTS.md](file:///c:/Users/HP/OneDrive/Desktop/Samanvay/docs/REQUIREMENTS.md) | Functional requirements for all 18 modules, non-functional requirements, mandatory business rules, assumptions, and open decisions. |
| [SYSTEM_ARCHITECTURE.md](file:///c:/Users/HP/OneDrive/Desktop/Samanvay/docs/SYSTEM_ARCHITECTURE.md) | Full-stack MERN architecture, folder structure, security, transactions, error handling, validation, testing, and deployment. |
| [DATABASE_DESIGN.md](file:///c:/Users/HP/OneDrive/Desktop/Samanvay/docs/DATABASE_DESIGN.md) | MongoDB collections, schema definitions, indexes, relationships, invariants, and ERD. |
| [USER_ROLES_AND_PERMISSIONS.md](file:///c:/Users/HP/OneDrive/Desktop/Samanvay/docs/USER_ROLES_AND_PERMISSIONS.md) | Detailed responsibilities, RBAC policy design, and full role-permission matrix. |
| [BUSINESS_WORKFLOW.md](file:///c:/Users/HP/OneDrive/Desktop/Samanvay/docs/BUSINESS_WORKFLOW.md) | End-to-end operational workflows, state machines, sequence diagrams, and edge-case flows. |
| [API_DESIGN.md](file:///c:/Users/HP/OneDrive/Desktop/Samanvay/docs/API_DESIGN.md) | REST API conventions, endpoint catalog, sample payloads, error codes, and idempotency contract. |
