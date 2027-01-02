# Samanvay – Industrial Material Tracking & Production Readiness Platform

**Connecting Materials. Coordinating Production.**

Samanvay is a full-stack MERN (MongoDB, Express.js, React.js, Node.js) manufacturing operations platform connecting procurement, suppliers, security gate staff, warehouse personnel, and production teams with real-time material visibility and availability-based production readiness.

## Core Material Workflow

`Purchase Order -> Supplier Dispatch -> Vehicle Gate Arrival -> Gate Verification -> Goods Receipt -> Quality Inspection -> Accepted Inventory -> Stock Reservation & Allocation -> Production Readiness & Shortage Tracking`

## Technology Stack

- **Frontend:** React 19, Vite, React Router 7, Tailwind CSS, Axios, Lucide React, Zod
- **Backend:** Node.js (`>= 20`), Express.js, Mongoose, JWT (HttpOnly cookies), bcrypt, Helmet, express-rate-limit, ExcelJS, PDFKit, Zod
- **Database:** MongoDB / MongoDB Atlas (Replica Set for ACID multi-document inventory transactions)
- **Testing & QA:** Vitest, Supertest, React Testing Library, Playwright (Chrome, Edge, Firefox), ESLint

## Key Platform Features

- **Role-Based Access Control (RBAC):** 6 operational roles (`admin`, `purchase_manager`, `gate_staff`, `warehouse_staff`, `production_manager`, `plant_manager`) with role-specific dashboards and backend-enforced permissions.
- **Procurement & Logistics Traceability:** Supplier & Material masters, multi-line Purchase Orders with dual-control approval workflows, Supplier Dispatches, Vehicle Gate Arrivals, and Gate Verification checklists.
- **Warehouse & Inventory Integrity:** Goods Receipt Notes (GRN), Quality Inspections, Material Discrepancies, immutable Stock Transaction Ledger, warehouse zone/rack/shelf/bin locations, manual stock adjustments, and atomic cross-location transfers.
- **Production Readiness & Shortages:** Stock Reservations/Allocations, Production Requirements, zero-double-counting Production Readiness engine strictly excluding unposted POs/dispatches/gate arrivals/rejected stock, and Material Shortage resolution tracking.
- **Governance & Insights:** Operational Analytics across 7 modules, CSV/Excel/PDF Report Exports, in-app Notifications, append-only Audit Logs, Application Settings, and permission-aware Global Search.

## Deployment Architecture & Live Status

- **Frontend Hosting:** Vercel (`client/` root, configured via [client/vercel.json](client/vercel.json))
- **Backend Hosting:** Render (`server/` root, configured via [render.yaml](render.yaml))
- **Database:** MongoDB Atlas (managed replica-set cluster)
- **Source Repository:** `https://github.com/PiyushJain0844/Samanvay`

| Service | Status | Live URL |
| --- | --- | --- |
| Frontend (Vercel) | Pending Vercel account deployment & live Render API URL | *Not yet deployed* |
| Backend API (Render) | Pending Render account & Atlas URI configuration | *Not yet deployed* |
| Database (MongoDB Atlas) | Pending Atlas cluster provisioning & Network Access rules | *Not yet connected* |

See [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) for step-by-step MongoDB Atlas, Render, and Vercel setup instructions.

## Repository Structure

```text
Samanvay/
├── client/                  # React + Vite + Tailwind CSS frontend (JS / JSX)
│   ├── public/              # Static public assets
│   ├── src/                 # Components, contexts, hooks, layouts, pages, routes, services, tests
│   ├── .env.example         # Frontend environment template
│   └── vercel.json          # Vercel SPA rewrite & asset caching rules
├── server/                  # Node.js + Express + Mongoose backend (JS ESM)
│   ├── config/              # Env validation & database connection
│   ├── controllers/         # HTTP request/response handlers
│   ├── middleware/          # Auth, RBAC, sanitization, rate-limit & error middleware
│   ├── models/              # Mongoose schemas & indexes
│   ├── routes/              # Express API routes (/api & /api/v1)
│   ├── services/            # Transactional business logic & analytics
│   ├── tests/               # Unit & real-MongoDB integration suites
│   ├── utils/               # Shared helpers & JWT/cookie config
│   ├── validators/          # Zod schemas
│   ├── .env.example         # Backend environment template
│   ├── app.js               # Express app factory
│   └── server.js            # HTTP server bootstrap & graceful shutdown
├── e2e/                     # Playwright cross-browser & responsive E2E suites
├── docs/                    # Architecture, testing, performance & deployment docs
├── render.yaml              # Render Web Service deployment blueprint
├── .env.example             # Root environment reference
├── .gitignore               # Git ignore rules
└── README.md
```

## Prerequisites (Local Development)

- **Node.js:** `>= 20.0.0` (LTS v20/v22 or v24 recommended)
- **npm:** `>= 10.0.0`
- **MongoDB:** v7+ Replica Set (MongoDB Atlas or local single-node replica set `rs0` for ACID transactions)
- **Git:** Git for Windows / macOS / Linux

## Local Setup & Environment Variables

1. **Clone and copy templates**
   ```powershell
   git clone https://github.com/PiyushJain0844/Samanvay.git
   cd Samanvay
   Copy-Item server\.env.example server\.env
   Copy-Item client\.env.example client\.env
   ```
   Update `server/.env` with your `MONGODB_URI`, `CLIENT_URL`, and a strong 32+ character `JWT_SECRET`. Never commit `.env` files.

   Key production variables (`Render` & `Vercel`):
   - **Backend (Render):** `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL=https://<your-vercel-app>.vercel.app`, `TRUST_PROXY=1`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none`.
   - **Frontend (Vercel):** `VITE_API_BASE_URL=https://<your-render-api>.onrender.com/api/v1`, `VITE_APP_NAME=Samanvay`.

2. **Install dependencies**
   ```powershell
   npm --prefix server install
   npm --prefix client install
   ```

3. **Run development servers**
   - Backend (`http://localhost:5000`): `npm --prefix server run dev`
   - Frontend (`http://localhost:5173`): `npm --prefix client run dev`

4. **Verify health endpoint**
   ```powershell
   Invoke-RestMethod http://localhost:5000/api/v1/health
   ```

## Scripts & Testing Commands

### Backend (`server/`)
| Script | Purpose |
| --- | --- |
| `npm --prefix server run dev` | Start development API server (`node --watch`) |
| `npm --prefix server start` | Start production API server (`node server.js`) |
| `npm --prefix server run lint` | Run ESLint checks across backend files |
| `npm --prefix server test` | Run backend unit & integration Vitest suite |
| `npm --prefix server run test:integration` | Run real-MongoDB integration tests sequentially |

### Frontend (`client/`)
| Script | Purpose |
| --- | --- |
| `npm --prefix client run dev` | Start Vite dev server (`localhost:5173`) |
| `npm --prefix client run build` | Build production bundle into `client/dist/` |
| `npm --prefix client run preview` | Preview built bundle locally (`localhost:4173`) |
| `npm --prefix client run lint` | Run ESLint checks across `client/src` |
| `npm --prefix client test` | Run frontend Vitest + React Testing Library suite |

### End-to-End (`e2e/`)
| Script | Purpose |
| --- | --- |
| `npm --prefix e2e test` | Run Playwright E2E suite on Google Chrome |
| `npm --prefix e2e run test:browsers` | Run Playwright E2E & responsive matrix across Chrome, Edge & Firefox |

## Architecture & Operations Documentation

- [Project Overview](docs/PROJECT_OVERVIEW.md)
- [Requirements & Business Rules](docs/REQUIREMENTS.md)
- [System Architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Database Design](docs/DATABASE_DESIGN.md)
- [User Roles & Permissions](docs/USER_ROLES_AND_PERMISSIONS.md)
- [Business Workflows](docs/BUSINESS_WORKFLOW.md)
- [API Design](docs/API_DESIGN.md)
- [API Testing](docs/API_TESTING.md)
- [Frontend Testing](docs/FRONTEND_TESTING.md)
- [E2E Testing](docs/E2E_TESTING.md)
- [Performance Optimization](docs/PERFORMANCE_OPTIMIZATION.md)
- [Responsive & Browser Testing](docs/RESPONSIVE_AND_BROWSER_TESTING.md)
- [Production Deployment Guide](docs/DEPLOYMENT_GUIDE.md)
