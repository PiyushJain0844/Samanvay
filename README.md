# Samanvay

[![Samanvay CI](https://github.com/PiyushJain0844/Samanvay/actions/workflows/ci.yml/badge.svg)](https://github.com/PiyushJain0844/Samanvay/actions/workflows/ci.yml)

**Connecting Materials. Coordinating Production.**

Samanvay is a full-stack MERN (**MongoDB, Express.js, React.js, Node.js**) Industrial Material Tracking & Production Readiness Platform built in JavaScript and JSX. It unifies procurement, suppliers, gate security, warehouse verification, inventory control, and production readiness into one traceable manufacturing operations platform.

---

## Table of Contents
1. [Project Overview](#project-overview)
2. [Problem Statement & Proposed Solution](#problem-statement--proposed-solution)
3. [Key Features](#key-features)
4. [Complete Business Workflow](#complete-business-workflow)
5. [User Roles & Permissions](#user-roles--permissions)
6. [Technology Stack](#technology-stack)
7. [System Architecture](#system-architecture)
8. [Database Overview](#database-overview)
9. [Screenshots](#screenshots)
10. [Installation & Setup](#installation--setup)
11. [Environment Variables](#environment-variables)
12. [Running & Testing Commands](#running--testing-commands)
13. [Deployment Architecture & Live URL Status](#deployment-architecture--live-url-status)
14. [Repository Structure](#repository-structure)
15. [Documentation Index](#documentation-index)
16. [Future Improvements](#future-improvements)
17. [Author & Project Information](#author--project-information)

---

## Project Overview

Manufacturing plants lose production hours when incoming materials are tracked across disconnected spreadsheets, paper gate logs, and verbal updates. Samanvay provides end-to-end operational visibility from Purchase Order issuance through verified warehouse acceptance, immutable stock ledgers, and priority-ordered production readiness calculation.

**Foundational Integrity Invariant:** Available inventory increases **only** when Warehouse Staff physically inspect, accept, and atomically post a Goods Receipt (`GRN`). Creating Purchase Orders, recording Supplier Dispatches, registering Gate Arrivals, or drafting receipts never inflates stock balances.

---

## Problem Statement & Proposed Solution

| Manufacturing Challenge | Root Cause | Samanvay Solution |
| --- | --- | --- |
| **No incoming material visibility** | Procurement, gate, and warehouse maintain separate logs. | Connected PO → Dispatch → Gate Arrival → Verification → GRN pipeline with cross-module workflow linking. |
| **Order vs. receipt mismatches & damaged goods** | Paper tallies mix short, damaged, and rejected quantities into usable stock. | Line-level GRN reconciliation, standalone Quality Inspections, and Material Discrepancy tracking isolating rejected/damaged goods. |
| **Premature inventory inflation** | Open POs or gate arrivals counted toward production availability. | Strict backend guards enforcing `Available = Total − Reserved` updated solely via posted GRNs, atomic transfers, or approved adjustments. |
| **Production delays from hidden shortages** | Planners allocate reserved stock or double-count across competing jobs. | Deterministic Production Readiness Engine evaluating live unreserved inventory in priority order with zero double-counting. |
| **Weak accountability** | Manual quantity edits without history or sign-off separation. | Append-only `StockTransaction` ledger, immutable `AuditLog`, and dual-control PO approval rules. |

---

## Key Features

- **Procurement & Master Data:** Supplier Master, Material Master (reference reorder/minimum levels without editable stock), and multi-line Purchase Orders with dual-control submission, approval, rejection, cancellation, and workflow event logs.
- **Inbound Logistics & Gate Security:** Supplier Dispatches linked to approved POs, Vehicle Gate Arrivals, and Gate Verification checklists (vehicle, supplier identity, invoice/challan/E-way bill verification, forwarding to warehouse).
- **Warehouse Receipt & Quality:** Partial/full Goods Receipts (`GRN`), Quality Inspections (`passed`, `partially_passed`, `failed`), Material Discrepancies (`quantity_shortage`, `quantity_excess`, `damaged_material`, `quality_failure`, etc.), and one-time idempotent inventory posting.
- **Inventory & Ledger Control:** Warehouse-location stock tracking (`WarehouseLocation` zone/rack/shelf/bin), immutable `StockTransaction` ledger, manual adjustments (`adjustment_in` / `adjustment_out`), atomic location transfers, and low-stock / overstock detection.
- **Production Planning & Readiness:** Stock Reservations/Allocations (`reserve`, `release`, `consume`), Production Requirements, Production Readiness Calculation Engine (`Ready`, `Partially Ready`, `Not Ready`), and Material Shortage tracking linked to PO follow-ups.
- **Analytics, Reporting & Governance:** 6 role-scoped Dashboards, 7 Operational Analytics views (`procurement`, `suppliers`, `gate`, `warehouse`, `inventory`, `production`, `shortages`), 12 exportable Reports (`CSV`, `Excel .xlsx`, `PDF`), Global Search across 10 collections, in-app Notifications, append-only Audit Logs, User Administration, and Application Settings.

---

## Complete Business Workflow

```mermaid
flowchart LR
    PO["1. Purchase Order (Approved)"] --> DSP["2. Supplier Dispatch (In-Transit)"]
    DSP --> GA["3. Vehicle Gate Arrival"]
    GA --> GV["4. Gate Verification (Docs & Vehicle Check)"]
    GV --> GRN["5. Goods Receipt (Count & Inspect)"]
    GRN --> QI["6. Quality Inspection (Accepted vs Rejected/Damaged)"]
    QI -->|Accepted Qty Only| INV["7. Available Inventory & Stock Ledger"]
    QI -.->|Short/Damaged/Rejected| DISC["Material Discrepancy"]
    INV --> RES["8. Stock Reservation & Allocation"]
    RES --> PR["9. Production Readiness Engine"]
    PR -.->|Insufficient Available Stock| SHG["Material Shortage Action Tracking"]
```

---

## User Roles & Permissions

Authorization is configured centrally in [server/config/roles.js](server/config/roles.js) and [server/config/permissions.js](server/config/permissions.js) and enforced on every protected API endpoint:

| Role (`USER_ROLES`) | Department Focus | Core Operational Capabilities |
| --- | --- | --- |
| `admin` | System & Plant Administration | Full system access: User lifecycle management, global Settings, Audit Logs, and all operational modules. |
| `purchase_manager` | Procurement | Manage Suppliers & Materials, create/submit Purchase Orders, manage Supplier Dispatches, view shortages & procurement reports. |
| `gate_staff` | Security Gate | View expected dispatches, register Vehicle Gate Arrivals, perform Gate Verification & forward to warehouse (cannot post stock). |
| `warehouse_staff` | Warehouse Operations | Create/verify Goods Receipts, record Quality Inspections & Discrepancies, post accepted stock, manage inventory locations & adjustments. |
| `production_manager` | Production Planning | Create/manage Production Requirements, reserve/release/consume stock allocations, run Readiness calculations, manage Material Shortages. |
| `plant_manager` | Plant Leadership | Approve/reject Purchase Orders (dual control) & Production Requirements, oversee analytics, readiness, audit logs, and all dashboards. |

---

## Technology Stack

- **Frontend:** React 19, Vite 6, React Router 7, Tailwind CSS 3, Axios, Lucide React, Zod
- **Backend:** Node.js (`>= 20.0.0`), Express 4 (ES Modules), Mongoose 8, `jsonwebtoken` (`HS256` HttpOnly cookie `samanvay_token`), `bcrypt`, `helmet`, `cors`, `express-rate-limit`, `morgan`, `exceljs`, `pdfkit`, `zod`
- **Database:** MongoDB / MongoDB Atlas (Replica Set for ACID multi-document transactions)
- **Testing & Quality:** Vitest, Supertest, React Testing Library, Playwright (Google Chrome, Microsoft Edge, Mozilla Firefox), ESLint

---

## System Architecture

```mermaid
flowchart TB
    Browser["Browser (React 19 SPA on Vercel)"] -->|"HTTPS JSON + HttpOnly Cookie (withCredentials)"| Express["Express 4 API (Render Node Service)"]
    Express --> MW["Helmet · CORS Allowlist · Rate Limiter · Sanitizer · Auth & RBAC · Zod"]
    MW --> Services["Transactional Domain Services & Analytics Aggregations"]
    Services --> Mongoose["Mongoose 8 ODM (.lean() Read Queries & Indexed Models)"]
    Mongoose -->|"Replica Set Sessions (ACID)"| Atlas["MongoDB Atlas / Local Replica Set"]
```

- **Code Splitting & Caching:** Vite builds route-level lazy chunks (`React.lazy` + `Suspense`) and separate vendor bundles (`react-vendor`, `icons-vendor`, `network-vendor`), reducing initial entry JavaScript by 64.2% raw (`275.51 kB` entry / `83.72 kB` gzip).
- **Read Optimization & Indexing:** Read paths bypass document hydration via `applyLean` ([server/utils/dbHelpers.js](server/utils/dbHelpers.js)), backed by compound/sort indexes across POs, Dispatches, Gate Arrivals, GRNs, Inventory, Stock Transactions, and Shortages.

---

## Database Overview

Samanvay persists **20 Mongoose schemas** in [server/models/](server/models):

| Domain | Collections / Models |
| --- | --- |
| **Identity & Config** | `User`, `Setting`, `AuditLog` (append-only) |
| **Master Data** | `Supplier`, `Material`, `WarehouseLocation` |
| **Procurement & Logistics** | `PurchaseOrder`, `PurchaseOrderEvent`, `SupplierDispatch`, `GateArrival`, `GateVerification` |
| **Warehouse & Quality** | `GoodsReceipt`, `QualityInspection`, `MaterialDiscrepancy` |
| **Inventory & Ledger** | `Inventory`, `StockTransaction` (immutable), `StockReservation` |
| **Production & Alerts** | `ProductionRequirement`, `MaterialShortage`, `Notification` |

See [docs/DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) for schema conventions and [docs/PERFORMANCE_OPTIMIZATION.md](docs/PERFORMANCE_OPTIMIZATION.md) for verified `IXSCAN` index plans.

---

## Screenshots

All screenshots below are genuine captures of the running Samanvay application rendered against MongoDB via Playwright Chrome (`1440×900`):

### Login Screen
![Samanvay Login](docs/screenshots/login.png)

### Admin Dashboard
![Samanvay Platform Overview Dashboard](docs/screenshots/dashboard.png)

### Purchase Orders
![Purchase Orders Management](docs/screenshots/purchase-orders.png)

### Goods Receipts
![Goods Receipts Verification](docs/screenshots/goods-receipts.png)

### Inventory & Warehouse Summary
![Inventory Stock Balances](docs/screenshots/inventory.png)

### Production Readiness Engine
![Production Readiness Calculation](docs/screenshots/production-readiness.png)

### Operational Analytics & Reports
![Operational Analytics Charts](docs/screenshots/reports.png)

---

## Installation & Setup

### Prerequisites
- **Node.js:** `>= 20.0.0`
- **npm:** `>= 10.0.0`
- **MongoDB:** v7+ Replica Set (MongoDB Atlas or local `rs0` replica set for multi-document ACID transactions)

### Local Setup (PowerShell / Bash)

1. **Clone the repository**
   ```bash
   git clone https://github.com/PiyushJain0844/Samanvay.git
   cd Samanvay
   ```

2. **Install backend, frontend, and optional E2E dependencies**
   ```bash
   npm --prefix server install
   npm --prefix client install
   npm --prefix e2e install   # optional, for Playwright browser tests
   ```

3. **Create local `.env` files from templates**
   ```powershell
   Copy-Item server\.env.example server\.env
   Copy-Item client\.env.example client\.env
   ```
   Update `server/.env` with your MongoDB URI and a random 32+ character `JWT_SECRET`. Never commit `.env` files.

---

## Environment Variables

### Backend (`server/.env.example`)
| Variable | Local Default | Production (`Render`) Requirement |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` |
| `PORT` | `5000` | Injected automatically by Render |
| `CLIENT_URL` | `http://localhost:5173` | **Required.** Exact Vercel origin(s), e.g. `https://<app>.vercel.app` |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/samanvay?replicaSet=rs0` | **Required.** MongoDB Atlas `mongodb+srv://...` connection string |
| `JWT_SECRET` | Placeholder (replace locally) | **Required (`>= 32` chars).** Auto-generated or manually supplied |
| `JWT_EXPIRES_IN` | `15m` | `15m` |
| `BCRYPT_SALT_ROUNDS` | `12` | `12` |
| `TRUST_PROXY` | `0` | `1` (defaulted automatically in `production`) |
| `COOKIE_SECURE` | `false` | `true` (enforced in `production`) |
| `COOKIE_SAME_SITE` | `strict` | `none` (defaulted automatically in `production` for cross-site cookies) |
| `MONGODB_AUTO_INDEX` | `true` (`development`/`test`) | `false` (`true` on initial boot to create indexes) |

### Frontend (`client/.env.example`)
| Variable | Local Default | Production (`Vercel`) Requirement |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/api/v1` (via Vite dev proxy) | **Required.** Deployed Render API URL, e.g. `https://<api>.onrender.com/api/v1` |
| `VITE_APP_NAME` | `Samanvay` | `Samanvay` |

---

## Running & Testing Commands

### Run Locally
- **Backend API (`:5000`):** `npm --prefix server run dev` (production: `npm --prefix server start`)
- **Frontend SPA (`:5173`):** `npm --prefix client run dev`
- **Production Frontend Build & Preview (`:4173`):** `npm --prefix client run build` then `npm --prefix client run preview`
- **Verify Health Check:** `GET http://localhost:5000/api/health` (or `/api/v1/health`)

### Automated Tests & Linting
| Suite | Command | Coverage Summary |
| --- | --- | --- |
| **Backend Lint** | `npm --prefix server run lint` | ESLint across all backend Express, model, and service modules |
| **Backend Unit & API Integration** | `npm --prefix server test` | 36 Vitest + Supertest suites (`209` tests including 4 real-MongoDB integration suites) |
| **Backend Integration Only** | `npm --prefix server run test:integration` | Sequential real-MongoDB integration suites (`vitest.integration.config.js`) |
| **Frontend Lint** | `npm --prefix client run lint` | ESLint across `client/src` |
| **Frontend Unit & UI** | `npm --prefix client test` | 30 Vitest + React Testing Library suites (`119` tests) |
| **End-to-End (Chrome)** | `npm --prefix e2e test` | Full-stack Playwright workflows |
| **Cross-Browser & Responsive E2E** | `npm --prefix e2e run test:browsers` | `18` Playwright executions across Google Chrome, Microsoft Edge, and Mozilla Firefox (`320px`–`1920px`) |

---

## Deployment Architecture & Live URL Status

Samanvay is configured for decoupled cloud hosting:
- **Database:** MongoDB Atlas (Replica Set)
- **Backend:** Render Web Service (`server/` root via [render.yaml](render.yaml))
- **Frontend:** Vercel (`client/` root via [client/vercel.json](client/vercel.json) with React Router SPA fallback rewrites)

| Component | Repository Readiness | Live Hosting Status | Live URL |
| --- | --- | --- | --- |
| **Frontend (Vercel)** | Configured (`client/vercel.json`, `vite build` verified) | Pending Vercel account deployment & live API URL | *Not yet deployed* |
| **Backend (Render)** | Configured (`render.yaml`, `NODE_ENV=production` verified) | Pending Render account authorization & Atlas URI | *Not yet deployed* |
| **Database (MongoDB Atlas)** | Ready (`MONGODB_URI` validation & URI redaction) | Pending Atlas cluster creation & IP allowlist | *Not yet connected* |

Follow [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) to complete account-authorized deployment.

---

## Repository Structure

```text
Samanvay/
├── client/                  # React 19 + Vite + Tailwind CSS SPA
│   ├── public/
│   ├── src/
│   │   ├── components/      # Reusable UI system, charts, notifications & global search
│   │   ├── context/         # AuthContext & SidebarContext
│   │   ├── hooks/           # Custom React hooks
│   │   ├── layouts/         # MainLayout, AuthLayout, Sidebar, Topbar, PageContainer
│   │   ├── pages/           # Lazy-loaded module & detail pages
│   │   ├── routes/          # AppRoutes, ProtectedRoutes, PublicRoutes, guards
│   │   ├── services/        # Axios API client & domain service modules
│   │   ├── styles/          # Tailwind base styles & focus rules
│   │   ├── tests/           # Vitest + React Testing Library test suites
│   │   └── utils/           # Navigation registry, roles & formatting helpers
│   ├── .env.example
│   ├── vercel.json          # Vercel SPA rewrite & asset cache rules
│   └── vite.config.js
├── server/                  # Node.js + Express + Mongoose API (ES Modules)
│   ├── config/              # Zod env validator, MongoDB connection, role/permission maps
│   ├── controllers/         # HTTP request/response handlers
│   ├── middleware/          # Auth, RBAC, sanitization, rate limiters & error handling
│   ├── models/              # 20 Mongoose schemas & performance indexes
│   ├── routes/              # Modular Express routes (/api & /api/v1)
│   ├── services/            # Transactional business logic, analytics, search & exports
│   ├── tests/               # Unit, security, RBAC & real-MongoDB integration suites
│   ├── utils/               # AppError, apiResponse, dbHelpers (applyLean, withTransaction), jwt
│   ├── validators/          # Zod input schemas
│   ├── .env.example
│   ├── app.js
│   └── server.js
├── e2e/                     # Playwright E2E, responsive (320px-1920px) & multi-browser suites
├── docs/                    # Architecture, requirements, testing, security & screenshots
├── render.yaml              # Render Web Service deployment blueprint
├── .env.example
├── .gitignore
└── README.md
```

---

## Documentation Index

- [Project Overview](docs/PROJECT_OVERVIEW.md)
- [Functional Requirements & Business Rules](docs/REQUIREMENTS.md)
- [System Architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Database Design](docs/DATABASE_DESIGN.md)
- [User Roles & Permissions](docs/USER_ROLES_AND_PERMISSIONS.md)
- [Business Workflows](docs/BUSINESS_WORKFLOW.md)
- [API Design](docs/API_DESIGN.md)
- [Security Architecture](docs/SECURITY.md)
- [API Testing](docs/API_TESTING.md)
- [Frontend Testing](docs/FRONTEND_TESTING.md)
- [End-to-End Testing](docs/E2E_TESTING.md)
- [Responsive & Browser Testing](docs/RESPONSIVE_AND_BROWSER_TESTING.md)
- [Performance Optimization](docs/PERFORMANCE_OPTIMIZATION.md)
- [Production Deployment Guide](docs/DEPLOYMENT_GUIDE.md)
- [Demonstration & Evaluation Guide](docs/DEMO_GUIDE.md)
- [CI Pipeline](docs/CI_PIPELINE.md)
- [Final QA Report](docs/FINAL_QA_REPORT.md)
- [Project Release Report](docs/PROJECT_RELEASE_REPORT.md)

---

## Future Improvements

1. **Full-Text Search Scaling:** Upgrade unanchored `$regex` keyword queries in [searchService.js](server/services/searchService.js) and list filters to MongoDB Atlas Search or normalized `$text` indexes for tens of thousands of records.
2. **Database-Level Low/Overstock Pagination:** Push derived threshold joins (`lowStockOnly` / `overstockOnly`) in `listInventory` into MongoDB `$lookup` + `$match` pipelines for exact server-side pagination totals.
3. **Safari / WebKit E2E CI:** Add macOS WebKit runners in CI to complement verified Windows Chrome, Edge, and Firefox test coverage.
4. **Edge Compression & External Notification Channels:** Enable Brotli/gzip compression at CDN/reverse-proxy edge and optional webhook/email notification adapters alongside existing in-app alerts.

---

## Author & Project Information

- **Author:** Piyush Jain
- **Repository:** [github.com/PiyushJain0844/Samanvay](https://github.com/PiyushJain0844/Samanvay)
- **Project Classification:** Industrial Operations Management Platform (MERN Stack)
