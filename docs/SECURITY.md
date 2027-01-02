# Samanvay – Security Architecture & Controls

## 1. Overview
Samanvay enforces defense-in-depth security across authentication, authorization, HTTP transport, input sanitization, MongoDB persistence, and operational auditability. Every security rule is verified by automated tests in [security.test.js](../server/tests/security.test.js), [auth.test.js](../server/tests/auth.test.js), and [rbac.test.js](../server/tests/rbac.test.js).

---

## 2. Authentication & Session Security
- **Password Hashing:** Passwords are hashed using `bcrypt` with configurable cost factor `BCRYPT_SALT_ROUNDS` (default `12`) and verified strictly server-side. `passwordHash` and lockout fields are stripped by explicit serialization in [userSerializer.js](../server/utils/userSerializer.js).
- **Signed JWT (`HS256`):** [jwt.js](../server/utils/jwt.js) issues and verifies tokens strictly with `algorithm: 'HS256'`, `issuer: 'samanvay-api'`, and `audience: 'samanvay-client'`, rejecting unsigned `alg: none` or tampered tokens.
- **HttpOnly Cookie Storage:** Authenticated sessions use an `httpOnly` cookie (`samanvay_token`) with `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=none` in production for cross-site HTTPS hosting (Render <-> Vercel), and `sameSite: 'strict'` in development/test. Tokens are never stored in browser `localStorage` or `sessionStorage`.
- **Session Revocation (`tokenVersion`) & Active User Check:** Every protected API call in [authMiddleware.js](../server/middleware/authMiddleware.js) verifies the user exists in MongoDB, `isActive === true`, and `user.tokenVersion === token.tv`, invalidating prior sessions on password rotation or deactivation.
- **Brute-Force Protection:** Repeated failed logins lock accounts after 5 failed attempts (`failedLoginAttempts` / `lockUntil`), paired with IP rate limiting on auth routes in [rateLimiters.js](../server/middleware/rateLimiters.js).

---

## 3. Authorization & Role-Based Access Control (RBAC)
- Backend middleware ([rbacMiddleware.js](../server/middleware/rbacMiddleware.js)) enforces both role allowlists (`requireRoles`) and granular `module:action` permission checks (`requirePermission`) defined centrally in [permissions.js](../server/config/permissions.js).
- Frontend route guards hide unauthorized navigation items for UX clarity, while **all authorization decisions are enforced authoritatively by the Express backend**.
- Users cannot escalate their own role or deactivate the last active `admin` account; Purchase Order approval enforces dual-control separation of duties so creators cannot approve their own orders.

---

## 4. API & Input Hardening
- **Security Headers ([app.js](../server/app.js)):** `helmet` sets strict CSP (`default-src 'none'`, `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`, and removes `X-Powered-By`.
- **CORS Allowlist:** CORS accepts only explicitly configured origins in `CLIENT_URL` (`ALLOWED_ORIGINS`), rejecting unauthorized origins with `403 CORS_FORBIDDEN`.
- **Rate Limiting ([rateLimiters.js](../server/middleware/rateLimiters.js)):** Enforces `loginRateLimiter` (`10` req / `15 min`), `authSensitiveRateLimiter` (`20` req / `15 min`), and `apiRateLimiter` (`300` req / `15 min`), returning `429 RATE_LIMITED` JSON without stack leaks.
- **NoSQL Injection & Prototype Pollution Defense ([sanitizeRequest.js](../server/middleware/sanitizeRequest.js)):** Recursively strips keys starting with `$`, keys containing `.`, prototype keys (`__proto__`, `constructor`, `prototype`), null bytes (`\0`), and duplicate scalar query arrays (HTTP Parameter Pollution).
- **Schema Validation & Mass-Assignment Prevention:** Zod request validation and Mongoose `strict: true` schemas prevent unvalidated or unexpected fields from persisting.
- **Safe Error Hygiene ([errorHandler.js](../server/middleware/errorHandler.js)):** Production logs emit structured JSON summaries without stack traces; client HTTP responses never leak stack traces or internal DB details. MongoDB URIs are redacted from logs via `redactMongoUri` in [db.js](../server/config/db.js).

---

## 5. Data Integrity & Auditability
- **Immutability:** [AuditLog.js](../server/models/AuditLog.js) and [StockTransaction.js](../server/models/StockTransaction.js) block `updateOne`, `updateMany`, `findOneAndUpdate`, `replaceOne`, `deleteOne`, `findOneAndDelete`, and `deleteMany` via Mongoose pre-hooks.
- **Production Boot Fail-Fast ([env.js](../server/config/env.js)):** When `NODE_ENV=production`, startup aborts if `CLIENT_URL`, `MONGODB_URI`, or `JWT_SECRET` (`>= 32` chars, non-placeholder) is missing.
