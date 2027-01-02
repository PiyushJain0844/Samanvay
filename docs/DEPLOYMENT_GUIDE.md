# Samanvay – Production Deployment Guide

This guide covers deploying **Samanvay** across its intended production stack:
- **Database:** MongoDB Atlas
- **Backend API:** Render (Web Service, `server/`)
- **Frontend SPA:** Vercel (Static Vite Build, `client/`)
- **Source Code:** GitHub repository (`PiyushJain0844/Samanvay`)

---

## 1. Repository Scripts & Commands Reference

Run commands inside their respective subpackages (`server/`, `client/`, `e2e/`):

| Package | Action | Command |
| --- | --- | --- |
| Backend (`server/`) | Install dependencies | `npm --prefix server install` |
| Backend (`server/`) | Start development server (`--watch`) | `npm --prefix server run dev` |
| Backend (`server/`) | Start production API server | `npm --prefix server start` (`node server.js`) |
| Backend (`server/`) | Run ESLint | `npm --prefix server run lint` |
| Backend (`server/`) | Run unit & route suites | `npm --prefix server test` |
| Backend (`server/`) | Run real-MongoDB integration suites | `npm --prefix server run test:integration` |
| Frontend (`client/`) | Install dependencies | `npm --prefix client install` |
| Frontend (`client/`) | Start local Vite dev server (`:5173`) | `npm --prefix client run dev` |
| Frontend (`client/`) | Build production bundle (`client/dist`) | `npm --prefix client run build` |
| Frontend (`client/`) | Preview production build (`:4173`) | `npm --prefix client run preview` |
| Frontend (`client/`) | Run ESLint | `npm --prefix client run lint` |
| Frontend (`client/`) | Run Vitest + RTL tests | `npm --prefix client test` |
| E2E (`e2e/`) | Run Chrome Playwright tests | `npm --prefix e2e test` |
| E2E (`e2e/`) | Run Chrome, Edge & Firefox matrix | `npm --prefix e2e run test:browsers` |

---

## 2. Step 1: MongoDB Atlas Setup

Samanvay uses multi-document ACID transactions for inventory postings, stock transfers, reservations, and goods receipts. MongoDB Atlas replica-set clusters support multi-document transactions natively (`M0` Free Tier or higher).

1. **Create Cluster:** Sign in to MongoDB Atlas and provision a cluster (AWS/Azure/GCP region close to your Render service).
2. **Create Database User:** Under **Database Access**, create a dedicated least-privilege application user (`readWrite` on the `samanvay` database). Generate a strong random password.
3. **Configure Network Access:**
   - Under **Network Access**, add the outbound IP addresses of your Render Web Service (available in the Render dashboard under **Connect -> Outbound IP Addresses**), or allow `0.0.0.0/0` temporarily only if your hosting tier uses dynamic IPs alongside strong credentials and TLS.
4. **Copy Connection String:** Choose **Connect -> Drivers -> Node.js** and copy the SRV URI:
   ```text
   mongodb+srv://<username>:<password>@<cluster-host>.mongodb.net/samanvay?retryWrites=true&w=majority
   ```
5. **Initial Index Provisioning:**
   - In production (`NODE_ENV=production`), `MONGODB_AUTO_INDEX` defaults to `false` to prevent runtime index rebuild load.
   - Set `MONGODB_AUTO_INDEX=true` on your very first Render boot so Mongoose creates all unique and query indexes (`uniq_users_email`, `uniq_po_number`, `idx_inventory_code_location`, etc.), then set `MONGODB_AUTO_INDEX=false` afterward.

---

## 3. Step 2: Render Backend Deployment (`server/`)

The repository includes [render.yaml](../render.yaml) at the root, or you can configure the service manually in the Render Dashboard.

### Service Settings
- **Runtime:** Node (`>= 20.0.0` per [server/package.json](../server/package.json))
- **Root Directory:** `server`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health` (returns HTTP `200` when MongoDB is connected, or `503` when degraded)

### Required Render Environment Variables
Configure these in the Render Dashboard (see [server/.env.example](../server/.env.example)):

| Variable | Value / Example | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | Enables strict startup validation, hides error stacks, forces `COOKIE_SECURE=true` |
| `CLIENT_URL` | `https://<your-vercel-app>.vercel.app` | **Required.** Comma-separated allowed CORS origins (no trailing slash) |
| `MONGODB_URI` | `mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/samanvay?retryWrites=true&w=majority` | **Required.** MongoDB Atlas connection string |
| `JWT_SECRET` | `<32+ char cryptographically random string>` | **Required.** Startup fails if < 32 chars or placeholder text |
| `JWT_EXPIRES_IN` | `15m` | Short-lived session token duration |
| `BCRYPT_SALT_ROUNDS` | `12` | Password hashing cost factor |
| `TRUST_PROXY` | `1` | Defaults to `1` in production so `express-rate-limit` reads `X-Forwarded-For` from Render |
| `COOKIE_SECURE` | `true` | Forced `true` in production (`HTTPS` only) |
| `COOKIE_SAME_SITE` | `none` | Defaults to `none` in production so cross-site Vercel -> Render HttpOnly cookies work |
| `MONGODB_AUTO_INDEX` | `false` (`true` on first deploy) | Controls automatic index synchronization at boot |

> [!NOTE]
> Render automatically injects `PORT`. [server/server.js](../server/server.js) binds to `env.PORT` cleanly without hardcoding a port.

---

## 4. Step 3: Vercel Frontend Deployment (`client/`)

The frontend includes [client/vercel.json](../client/vercel.json) with SPA fallback rewrites (`/(.*) -> /index.html`), ensuring browser refreshes and deep links on React Router routes (`/dashboard`, `/purchase-orders/:id`, `/inventory/ledger`, etc.) work cleanly without 404 errors.

### Vercel Project Settings
- **Framework Preset:** Vite
- **Root Directory:** `client`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`

### Required Vercel Environment Variables
Configure in **Vercel Project Settings -> Environment Variables** (see [client/.env.example](../client/.env.example)):

| Variable | Example Value | Notes |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `https://<your-render-api>.onrender.com/api/v1` | **Required.** Must match your deployed Render backend URL + `/api/v1` |
| `VITE_APP_NAME` | `Samanvay` | Application display title |

> [!CAUTION]
> Never store database URIs, JWT secrets, or server credentials in `VITE_*` variables. Any `VITE_*` variable is compiled into client-side JavaScript.

---

## 5. Step 4: CORS & Post-Deployment Verification

1. **Deploy Render first** and note its public HTTPS URL (for example `https://samanvay-api.onrender.com`).
2. **Verify Backend Health:**
   ```bash
   curl -i https://<your-render-api>.onrender.com/api/health
   ```
   Expected response (`200 OK`):
   ```json
   {
     "success": true,
     "message": "Samanvay API is running",
     "data": {
       "appName": "Samanvay",
       "status": "ok",
       "environment": "production",
       "database": "connected",
       "databaseReady": true
     }
   }
   ```
3. **Deploy Vercel** with `VITE_API_BASE_URL=https://<your-render-api>.onrender.com/api/v1` and note your exact Vercel origin URL (for example `https://samanvay.vercel.app`).
4. **Confirm Render `CLIENT_URL`:** Ensure `CLIENT_URL` on Render matches the exact Vercel URL (include custom domain + `.vercel.app` separated by a comma if using both). Trigger a Render redeploy if `CLIENT_URL` changed.
5. **Provision Initial Admin Account:** Create the initial `admin` user directly via MongoDB or a one-off seed script (`passwordHash` hashed with bcrypt), sign in at `https://<your-vercel-app>.vercel.app/login`, then manage operational staff users under `/users`.
6. **Verify Nested Route Refresh & Auth:** Refresh `/purchase-orders` or `/inventory` directly in the browser to confirm [client/vercel.json](../client/vercel.json) SPA rewrite rules and confirm `/api/v1/auth/me` stays authenticated across reloads.

---

## 6. Troubleshooting

| Symptom | Likely Cause | Resolution |
| --- | --- | --- |
| Login returns `200`, next API call returns `401` across Vercel -> Render | Cross-site cookie blocked (`SameSite=strict` or HTTP) | Verify `COOKIE_SAME_SITE=none`, `COOKIE_SECURE=true`, and both Vercel and Render use `https://` |
| API requests fail with `403 CORS_FORBIDDEN` | `CLIENT_URL` on Render does not match browser `Origin` | Set exact origin (including `https://`, no trailing `/`) in `CLIENT_URL` on Render |
| Refreshing `/inventory` or `/purchase-orders/:id` returns Vercel `404` | Vercel Root Directory not set to `client` or missing `vercel.json` | Ensure Vercel Root Directory is `client` so [client/vercel.json](../client/vercel.json) is active |
| Backend exits at startup or `/api/health` returns `503` | Invalid `MONGODB_URI` or Atlas Network Access blocking Render IPs | Whitelist Render outbound IPs in Atlas Network Access and confirm credentials/cluster host |
| Rate limiter errors (`ERR_ERL_UNEXPECTED_X_FORWARDED_FOR`) | Reverse proxy header ignored | Ensure `NODE_ENV=production` or `TRUST_PROXY=1` on Render |

---

## 7. Backend Deployment Status & Verification Checklist

### Current Deployment Status (Repository-Verified)
- **GitHub Source Repository:** Connected (`https://github.com/PiyushJain0844/Samanvay.git`), up to date on `main`.
- **Render Web Service Status:** **Not yet deployed** (Render account authorization / CLI credentials are not available in this workspace; Blueprint ready at [render.yaml](../render.yaml) targeting `rootDir: server`, `buildCommand: npm ci --omit=dev`, `startCommand: npm start`, `healthCheckPath: /api/health`).
- **MongoDB Atlas Status:** **Not yet connected** (no production `MONGODB_URI` or Atlas cluster credentials exist in this workspace; backend reads `MONGODB_URI` securely via [env.js](../server/config/env.js) and redacts URIs in logs via [db.js](../server/config/db.js)).
- **Backend Live URL:** Pending Render deployment (`https://<your-render-service>.onrender.com`).

### Post-Deploy Verification Commands (Run Once Render & Atlas Are Live)
Replace `<RENDER_API_URL>` with your live Render URL and `<VERCEL_ORIGIN>` with your frontend origin:

1. **Health & MongoDB Atlas Connectivity (`200 OK`, `database: "connected"`):**
   ```bash
   curl -s https://<RENDER_API_URL>/api/health
   ```
2. **Authentication & RBAC Enforcement (`401 AUTH_REQUIRED`):**
   ```bash
   curl -i https://<RENDER_API_URL>/api/v1/users
   ```
3. **CORS Origin Allowlist Enforcement (`403 CORS_FORBIDDEN`, no stack trace):**
   ```bash
   curl -i -H "Origin: https://unauthorized.example.com" https://<RENDER_API_URL>/api/health
   ```
4. **Allowed Origin & Login Flow:**
   ```bash
   curl -i -c cookies.txt -X POST https://<RENDER_API_URL>/api/v1/auth/login \
     -H "Origin: https://<VERCEL_ORIGIN>" \
     -H "Content-Type: application/json" \
     -d '{"email":"<ADMIN_EMAIL>","password":"<ADMIN_PASSWORD>"}'
   curl -i -b cookies.txt -H "Origin: https://<VERCEL_ORIGIN>" https://<RENDER_API_URL>/api/v1/auth/me
   ```

