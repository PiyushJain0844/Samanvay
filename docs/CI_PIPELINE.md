# Samanvay – Continuous Integration (CI) Pipeline

Samanvay uses GitHub Actions ([.github/workflows/ci.yml](../.github/workflows/ci.yml)) to validate backend APIs, frontend components, production builds, and end-to-end browser workflows automatically on pushes and pull requests to `main`.

---

## 1. Triggers, Runtime & Permissions

- **Triggers:**
  - `push` to `main`
  - `pull_request` targeting `main`
- **Runner & Node Version:** `ubuntu-latest` with Node.js `22` (matches `engines: >= 20.0.0` in [server/package.json](../server/package.json) and [client/package.json](../client/package.json)) and npm lockfile caching.
- **Security & Concurrency:**
  - Top-level `permissions: contents: read` (least-privilege read-only checkout).
  - `concurrency.cancel-in-progress: true` grouped per ref so newer commits supersede stale runs.
  - Zero production credentials or `MONGODB_URI` secrets are used; isolated `mongo:7` service containers run ephemeral test databases (`samanvay_ci_test`, `samanvay_ci_int_test`, `samanvay_ci_e2e_test`), and CI `JWT_SECRET` values are generated dynamically per run via `openssl rand -hex 32`.

---

## 2. Pipeline Jobs & Commands

| Job | Dependencies | Database / Services | Exact Commands Executed |
| --- | --- | --- | --- |
| **`backend`** | None | `mongo:7` (`:27017`) | `npm ci`, `npm run lint`, `npm test`, `npm run test:integration`, and `validateEnv` production config verification inside `server/` |
| **`frontend`** | None | None | `npm ci`, `npm run lint`, `npm test`, `npm run build` inside `client/`, uploading `client/dist` as artifact `samanvay-client-dist` |
| **`e2e`** | `backend`, `frontend` | `mongo:7` (`:27017`) | `npm --prefix server ci`, `npm --prefix client ci`, `npm --prefix e2e ci`, `npx playwright install --with-deps chromium`, `npx playwright test --project=chromium` inside `e2e/` |

---

## 3. E2E & Cross-Browser Limitations in CI

- **Chromium in CI (`e2e` job):** CI installs and runs Playwright **Chromium** (`--project=chromium`) across all 4 specs (`01` auth/RBAC/users/settings, `02` full material workflow, `03` inventory/reservations/reports/search/audit, and `04` 35-route / 7-viewport responsive sweep).
- **Branded Edge & Cross-Browser Matrix:** Branded Microsoft Edge (`channel: 'msedge'`) is not preinstalled in standard `ubuntu-latest` CI containers without external vendor apt repositories, and running all 3 engines sequentially in every CI trigger multiplies runtime (~12–13 min). Full Chrome + Edge + Firefox multi-browser verification is executed via `npm --prefix e2e run test:browsers` as documented in [RESPONSIVE_AND_BROWSER_TESTING.md](RESPONSIVE_AND_BROWSER_TESTING.md).
- **Standalone `mongo:7` Service vs Replica Set:** CI attaches a standard `mongo:7` container via `MONGODB_TEST_URI` and `MONGODB_E2E_URI`; `executeSafely` in [inventoryService.js](../server/services/inventoryService.js) uses multi-document transactions when running against replica sets (`rs0` / Atlas) and falls back cleanly to atomic conditional updates + unique idempotency indexes in standalone CI containers.

---

## 4. Troubleshooting CI Failures

| Symptom | Likely Cause | Resolution |
| --- | --- | --- |
| `MongoServerSelectionError` in `backend` or `e2e` | `mongo:7` service container still warming up or URI DB name missing `test` | Confirm `--health-cmd` passes and `MONGODB_TEST_URI` / `MONGODB_E2E_URI` DB names contain `test` (`setupTestDb.js` / `e2eRuntime.mjs` safety guard) |
| `backend` `validateEnv` production step fails | Missing or shortened `JWT_SECRET` | Ensure `openssl rand -hex 32` step runs before the production env check |
| `e2e` fails with browser launch error | Missing OS libraries or Playwright browser binary | Verify `npx playwright install --with-deps chromium` ran inside `e2e/` |
| E2E `playwright-report` inspection | Transient UI failure or timeout | Download the `playwright-report` workflow artifact attached automatically on failure |
