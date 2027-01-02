# Samanvay – Demonstration & Evaluation Guide

This guide describes how to populate Samanvay with realistic, relationship-consistent sample operational data and run a complete end-to-end demonstration walkthrough for evaluation.

> [!CAUTION]
> **Demonstration-Only Accounts & Guardrails:**
> - Never run demo seeding against a production database (`seedDemoData` strictly throws an error and aborts if `NODE_ENV=production`).
> - Demo passwords are hashed with `bcrypt` via [hashPassword](../server/utils/password.js). Rotate demo passwords or delete demo users before moving an environment toward live plant operations.

---

## 1. Prerequisites & Database Setup

1. Configure `server/.env` and `client/.env` from their `.env.example` templates.
2. Ensure `MONGODB_URI` points to a local development or evaluation MongoDB instance (replica set `rs0` or Atlas non-production cluster).
3. Start the backend and frontend locally:
   ```bash
   npm --prefix server run dev
   npm --prefix client run dev
   ```

---

## 2. Running & Cleaning Up the Demo Seed

The seed script is located at [server/seeds/demoSeed.js](../server/seeds/demoSeed.js) and **never executes automatically on server startup**.

### Populate Demo Data
Pass an explicit local demonstration passphrase via `DEMO_USER_PASSWORD` (minimum 8 characters), or omit it to let the script generate and print a random runtime passphrase:

**PowerShell:**
```powershell
$env:DEMO_USER_PASSWORD="DemoEval#2026!"
npm --prefix server run seed:demo
```

**Bash:**
```bash
DEMO_USER_PASSWORD="DemoEval#2026!" npm --prefix server run seed:demo
```

- **Safe Reruns:** Running `seed:demo` multiple times detects existing demo identifiers (`*.demo@samanvay.local`, `SUP-DEMO-*`, `MAT-DEMO-*`, `PO-DEMO-*`, `PR-DEMO-*`) and skips recreating them without overwriting or deleting existing user data.

### Cleanup Demo Data
To remove demonstration records while keeping pre-existing non-demo user data intact:
```bash
npm --prefix server run seed:demo:cleanup
```
*(Note: Append-only `AuditLog` and immutable `StockTransaction` records remain preserved by schema immutability rules.)*

---

## 3. Demonstration Accounts (Non-Production Only)

All 6 operational roles are created with `.demo@samanvay.local` accounts hashed via `bcrypt` using your `DEMO_USER_PASSWORD`:

| Role | Email | Evaluation Focus |
| --- | --- | --- |
| **Admin** | `admin.demo@samanvay.local` | Full platform overview, Users, Settings, Audit Logs, all workflows |
| **Purchase Manager** | `pm.demo@samanvay.local` | Suppliers, Materials, PO creation/submission, Dispatches |
| **Plant Manager** | `plant.demo@samanvay.local` | Dual-control PO & Requirement approvals, Analytics, Readiness oversight |
| **Gate Staff** | `gate.demo@samanvay.local` | Vehicle Gate Arrivals, Security/Document Gate Verification, Warehouse forwarding |
| **Warehouse Staff** | `warehouse.demo@samanvay.local` | Goods Receipts (`GRN`), Quality Inspections, Discrepancies, Adjustments & Transfers |
| **Production Manager** | `production.demo@samanvay.local` | Production Requirements, Stock Reservations, Readiness Engine, Shortages |

**Changing Demo Account Passwords:** Sign in with any demo account, open `/account` (**Account & Security**) from the top-right user menu, and rotate the password (or use `PATCH /api/v1/auth/change-password`).

---

## 4. Seeded Dataset Summary

Running `seed:demo` creates consistent, cross-linked records executed through Samanvay's real business services:
- **4 Suppliers (`SUP-DEMO-01..04`)** & **5 Materials (`MAT-DEMO-STL01`, `SHT02`, `BRG03`, `BOX04`, plus inactive `LUB05`)** across 3 warehouse locations (`MAIN`, `WH-B`, `COMP`).
- **5 Purchase Orders:**
  - `PO-DEMO-2026-001` (`Received`): Full flow posted through `DSP-DEMO-001` → `GATE-DEMO-001` → `GRN-DEMO-001` (`480 KG` accepted steel bar + `15 KG` rejected + `5 KG` damaged isolated; `210 KG` CRCA sheet with `10 KG` excess) + `DISC-DEMO-001`.
  - `PO-DEMO-2026-002` (`Partially Received`): Partial dispatch `DSP-DEMO-002` → `GATE-DEMO-002` → `GRN-DEMO-002` (`130 PCS` bearings accepted, `20 PCS` short discrepancy `DISC-DEMO-002`).
  - `PO-DEMO-2026-003` (`Dispatched`): Arrived through `GRN-DEMO-003` left intentionally in **Draft** (`200 BOX`) — proves unposted GRNs never inflate inventory (`MAT-DEMO-BOX04` available stock = `0`).
  - `PO-DEMO-2026-004` (`Dispatched`): `GATE-DEMO-004` awaiting **Gate Verification** at `GATE-LANE-2`.
  - `PO-DEMO-2026-005` (`Pending Approval`): Sitting in **Plant Manager Approval Queue**.
- **Inventory & Ledger:** `MAT-DEMO-STL01` holds `450 KG` in `MAIN` (`120 KG` reserved via `RES-DEMO-001`, `330 KG` available) plus `50 KG` transferred to `WH-B`, all backed by immutable `StockTransaction` entries.
- **Production Readiness & Shortages:**
  - `PR-DEMO-2026-001` (`Industrial Gearbox Housing`): Evaluates **Ready (`100%`)** against verified available stock.
  - `PR-DEMO-2026-002` (`High-Torque Spindle Drive`): Evaluates **Partially Ready**, generating real `MaterialShortage` records (`120 PCS` bearings & `80 BOX` cartons) linked to active POs (`PO-DEMO-2026-002` & `PO-DEMO-2026-003`).

---

## 5. Step-by-Step Live Demonstration Sequence

1. **Purchase Order Creation & Approval (`pm.demo` → `plant.demo`):**
   - Sign in as `pm.demo@samanvay.local`, inspect `/purchase-orders`, and note how `PO-DEMO-2026-005` is awaiting approval while `MAT-DEMO-LUB05` (inactive) cannot be added to new orders.
   - Sign in as `plant.demo@samanvay.local`, open `PO-DEMO-2026-005`, and approve it cleanly.
2. **Supplier Dispatch (`pm.demo`):**
   - Open `/dispatches`, inspect `DSP-DEMO-004`, or create a dispatch against your newly approved `PO-DEMO-2026-005`.
3. **Gate Arrival & Security Verification (`gate.demo`):**
   - Sign in as `gate.demo@samanvay.local`, open `/gate-arrivals`, open pending `GATE-DEMO-004`, complete the document & vehicle verification checklist, and click **Forward to Warehouse**.
4. **Warehouse Verification & Quality Inspection (`warehouse.demo`):**
   - Sign in as `warehouse.demo@samanvay.local`, open `/goods-receipts/quality` and `/goods-receipts/discrepancies` to show isolated rejected/damaged stock (`QI-DEMO-001`, `DISC-DEMO-001`).
   - Open draft `GRN-DEMO-003` (`200 BOX` corrugated cartons) — point out on `/inventory` that `MAT-DEMO-BOX04` currently shows `0` available until posted.
5. **Goods Receipt Posting & Inventory Update (`warehouse.demo`):**
   - Post `GRN-DEMO-003` to `MAIN` -> verify `/inventory` immediately reflects `200 BOX` and `/inventory/ledger` records `goods_receipt_in`.
6. **Production Readiness Recalculation & Shortage Resolution (`production.demo`):**
   - Sign in as `production.demo@samanvay.local`, open `/production/readiness` and click **Refresh / Recalculate** on `PR-DEMO-2026-002` — observe the carton line transition immediately to **Ready** while bearings remain **Short** until `PO-DEMO-2026-004` / remaining PO balance is received and posted!
7. **Dashboards & Operational Analytics (`admin.demo` / `plant.demo`):**
   - Open `/dashboard`, `/reports` (Procurement, Warehouse, Inventory, Production tabs), `/reports/exports` (CSV/Excel/PDF), `/notifications`, and `/audit-logs` to conclude full traceability.
