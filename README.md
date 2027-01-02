# Samanvay – Industrial Material Tracking & Production Readiness Platform

Samanvay is a MERN stack (MongoDB, Express.js, React.js, Node.js) manufacturing operations platform connecting procurement, supplier dispatch, security gate entry, warehouse verification, inventory control, and production readiness.

> **Current Status:** Repository & MERN project structure initialized (Prompt 02). Business modules will be implemented incrementally starting from Prompt 03.

## Core Material Workflow

`Purchase Order -> Supplier Dispatch -> Vehicle Gate Arrival -> Warehouse Verification -> Goods Receipt -> Accepted Inventory -> Production Readiness`

## Repository Structure

```text
Samanvay/
├── client/                  # React + Vite + Tailwind CSS frontend (JS / JSX)
│   ├── public/              # Static public assets
│   └── src/
│       ├── assets/          # Bundled images, logos, icons
│       ├── components/      # Reusable UI components
│       ├── context/         # React Context providers
│       ├── hooks/           # Custom React hooks
│       ├── layouts/         # Page shell / navigation layouts
│       ├── pages/           # Route-level view components
│       ├── routes/          # React Router configuration
│       ├── services/        # Axios API client & service wrappers
│       ├── styles/          # Tailwind & global stylesheets
│       ├── tests/           # Vitest + React Testing Library tests
│       └── utils/           # Shared frontend helpers
├── server/                  # Node.js + Express + Mongoose backend (JS ESM)
│   ├── config/              # Env validation & database connection
│   ├── controllers/         # HTTP request/response handlers
│   ├── middleware/          # Auth, RBAC, error handling & request middleware
│   ├── models/              # Mongoose schemas & models
│   ├── routes/              # Express route definitions
│   ├── services/            # Business logic & transactional services
│   ├── tests/               # Vitest + Supertest backend tests
│   ├── utils/               # Shared backend helpers
│   ├── validators/          # Zod validation schemas
│   ├── app.js               # Express app configuration
│   └── server.js            # HTTP server bootstrap & shutdown
├── docs/                    # Architecture, requirements & API specs
├── .env.example             # Placeholder environment variables
├── .gitignore               # Git ignore rules
└── README.md
```

## Prerequisites (Windows Development)

- **Node.js:** `>= 20.0.0` (LTS v20/v22 or v24 recommended; verified on `v24.14.0`)
- **npm:** `>= 10.0.0` (verified on `11.9.0`)
- **MongoDB:** v7+ Replica Set (MongoDB Atlas or local single-node replica set `rs0` for ACID multi-document transactions)
- **Git:** Latest Git for Windows

## Local Setup (PowerShell)

1. **Clone the repository**
   ```powershell
   git clone https://github.com/PiyushJain0844/Samanvay.git
   cd Samanvay
   ```

2. **Configure environment files**
   ```powershell
   Copy-Item server\.env.example server\.env
   Copy-Item client\.env.example client\.env
   ```
   Update `server\.env` with your MongoDB URI and strong random JWT secrets. Never commit `.env` files.

3. **Install dependencies independently**
   ```powershell
   cd server
   npm install
   cd ..\client
   npm install
   cd ..
   ```

4. **Start backend and frontend in separate terminals**

   Terminal 1 (Backend – `http://localhost:5000`):
   ```powershell
   cd server
   npm run dev
   ```

   Terminal 2 (Frontend – `http://localhost:5173`):
   ```powershell
   cd client
   npm run dev
   ```

5. **Verify health endpoint**
   Open `http://localhost:5000/api/v1/health` in your browser or run:
   ```powershell
   Invoke-RestMethod http://localhost:5000/api/v1/health
   ```

## Available Scripts

### Backend (`server/`)
| Script | Purpose |
| --- | --- |
| `npm run dev` | Start server with Node.js built-in `--watch` mode |
| `npm start` | Start server in standard mode |
| `npm run lint` | Run ESLint checks across backend JS files |
| `npm test` | Run Vitest + Supertest test suite |
| `npm run test:watch` | Run Vitest in watch mode |

### Frontend (`client/`)
| Script | Purpose |
| --- | --- |
| `npm run dev` | Start Vite development server (`localhost:5173`) |
| `npm run build` | Build production bundle into `client/dist/` |
| `npm run preview` | Preview built production bundle locally |
| `npm run lint` | Run ESLint checks across `client/src` |
| `npm test` | Run Vitest + React Testing Library test suite |
| `npm run test:watch` | Run Vitest in watch mode |

## Architecture & Operations Documentation

- [Project Overview](docs/PROJECT_OVERVIEW.md)
- [Requirements & Business Rules](docs/REQUIREMENTS.md)
- [System Architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Database Design](docs/DATABASE_DESIGN.md)
- [User Roles & Permissions](docs/USER_ROLES_AND_PERMISSIONS.md)
- [Business Workflows](docs/BUSINESS_WORKFLOW.md)
- [API Design](docs/API_DESIGN.md)
- [Performance Optimization](docs/PERFORMANCE_OPTIMIZATION.md)
- [Responsive & Browser Testing](docs/RESPONSIVE_AND_BROWSER_TESTING.md)
- [Production Deployment Guide](docs/DEPLOYMENT_GUIDE.md)
