# MinRV Tenancy, Cognito, and Audit Architecture

This document describes how multi-tenancy, authentication, isolation, onboarding, and audit logging work in the MinRV codebase as implemented today (not aspirational design).

---

## 1. How is a tenant represented?

**Primary model: PostgreSQL row, not Cognito.**

| Mechanism | Used? | Details |
|-----------|--------|---------|
| **`tenants` table (UUID)** | **Yes** | `tenant_id` PK; `industry` is **UNIQUE**; optional `company_name`. |
| **`user_tenants` table** | **Yes** | Maps `email` → `tenant_id` + `role` + profile fields. |
| **Cognito group = tenant** | **No** | Cognito groups map to **RBAC roles** (`Analyst`, `ProjectManager`, `TenantAdmin`, etc.), not to tenants. |
| **`tenant_id` JWT claim** | **No** | No `custom:tenant_id` (or similar) in tokens. Tenant is loaded from DB at login and stored client-side. |
| **Separate user pool per tenant** | **No** | One pool: `COGNITO_USER_POOL_ID` / `COGNITO_CLIENT_ID` in env. |
| **Separate AWS account per tenant** | **No** | Single Cognito pool, single S3 usage pattern, one backend deployment. |

### Schema (from `Backend/db/initDB.js`)

```sql
CREATE TABLE tenants (
    tenant_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    industry TEXT NOT NULL UNIQUE,
    company_name TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE user_tenants (
    id SERIAL PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    tenant_id UUID REFERENCES tenants(tenant_id),
    role TEXT,
    full_name TEXT,
    ...
);
```

### Important nuance

New tenants are keyed by **`industry` string**, not `company_name`. Two companies registering with the same industry string **share one `tenant_id`**.

Cognito custom attributes on signup: `custom:CompanyName`, `custom:Industry`, `custom:Role`, `custom:FullName`. Tenant binding is still via `user_tenants`, not the JWT.

### Auth provider

- **Production login:** AWS Cognito (email/password).
- **Legacy (disabled):** Microsoft/Azure SSO code exists (`microsoftSSORoutes.js`) but is **not mounted** in `server.js`.

---

## 2. How is tenant isolation enforced?

### Application layer — partial, inconsistent

- Most domain tables carry `tenant_id`; queries often filter with `WHERE tenant_id = $1`.
- Controllers resolve tenant via a helper pattern: `req.tenantId` → `req.body?.tenantId` → `req.query?.tenantId` → `'default'`.
- **Client supplies `tenantId`** in URLs/body (`getTenantId()` from `localStorage`); backend does **not** consistently require that it matches `req.tenantId` from auth.
- Some checks exist (e.g. project update tenant mismatch in `projectService.js`).
- **No dedicated role/tenant authorization middleware** on most routes; `req.roles` is set but rarely enforced server-side.

### Database layer — shared DB, shared schema

| Approach | Present? |
|----------|----------|
| Row-level security (RLS) | **No** |
| Separate schemas per tenant | **No** |
| Separate databases per tenant | **No** |
| Single PostgreSQL (Supabase) + `tenant_id` columns | **Yes** |

**Isolation is soft:** convention + application queries, not database-enforced boundaries. A caller with a valid JWT could potentially pass another `tenantId` on many endpoints.

---

## 3. How are Cognito JWT claims propagated?

**There is no API Gateway in this repo.**

### Request path

```
Browser (localStorage jwttoken)
  → Next.js apiClient (Authorization: Bearer + x-api-key)
  → Express authMiddleware (jwt.decode, no Cognito JWKS verify)
  → PostgreSQL lookup user_tenants by email
  → Controllers (often still use body/query tenantId from client)
```

### Sequence

```mermaid
sequenceDiagram
  participant Browser
  participant Next as Next.js apiClient
  participant Express as Express Backend
  participant PG as PostgreSQL

  Browser->>Next: localStorage jwttoken (Cognito IdToken)
  Next->>Express: Authorization Bearer + x-api-key
  Express->>Express: jwt.decode
  Express->>PG: SELECT tenant_id, role FROM user_tenants WHERE email = ?
  Express->>Express: req.email, req.roles, req.tenantId, req.userId
  Note over Express,PG: Controllers often still use body/query tenantId
```

### Step-by-step

1. **Login** — `POST /api/login` → Cognito `InitiateAuth` → IdToken; backend loads `tenant_id` from `user_tenants` and returns `{ tokens, tenantId, roles, userId, email }`.
2. **Frontend** — Stores `localStorage.auth` and `localStorage.jwttoken`; `apiClient` sends `Authorization: Bearer <IdToken>` and static `x-api-key`.
3. **Backend** — `authMiddleware` decodes JWT and sets:
   - `req.roles` ← `cognito:groups`
   - `req.userId` ← `sub` (or Azure `oid` for legacy tokens)
   - `req.email` ← email claim
   - `req.tenantId` ← **DB lookup** by email (not from JWT)
4. **Database** — Tenant is **not** read from the JWT; services use `req.tenantId` and/or explicit `tenantId` from params/body.

Token refresh: `POST /api/refresh-token` → new IdToken; still no `tenant_id` in token.

### Key files

| File | Purpose |
|------|---------|
| `Frontend/src/app/services/schema.ts` | `apiClient`, Bearer token, refresh |
| `Frontend/src/app/utils/localStorage.ts` | `getTenantId()` from `auth` blob |
| `Backend/middleware/authMiddleware.js` | JWT decode + DB enrichment |
| `Backend/service/userService.js` | Cognito login, register, groups |

---

## 4. How is onboarding automated?

Triggered by **`POST /api/register`** → `userService.registerUser()`.

| Step | Automated? | What happens |
|------|------------|----------------|
| **Create tenant** | Partial | `SELECT` by `industry`; if missing, `INSERT INTO tenants`. |
| **Create Cognito user** | Yes | `SignUpCommand` with custom attributes. |
| **Create `user_tenants` row** | Yes | `email`, `tenant_id`, `role`, `full_name`. |
| **Create Cognito group** | **No** | Groups must already exist in the pool. |
| **Add to Cognito group** | On confirm only | `AdminAddUserToGroupCommand` with `GroupName: role` after email OTP. |
| **Seed projects/data** | **No** | No default projects, permissions, or templates. |
| **Default roles** | Hardcoded | UI sends `role: "User"` (not in documented role enum). |

### Registration flow (code)

1. Resolve or create `tenants` row by unique `industry`.
2. Cognito `SignUpCommand`.
3. `INSERT INTO user_tenants`.
4. On `POST /api/confirm` with OTP → add user to Cognito group named after `user_tenants.role`.

**Not automated:** per-tenant Cognito groups, IAM, Isometric credentials, RBAC policy tables, or admin approval workflows.

---

## 5. How are tenant admins managed?

**Mostly by convention, not a dedicated admin subsystem.**

### Documented roles

| Role | Description |
|------|-------------|
| `Analyst` | Data analysis and validation |
| `ProjectManager` | Project management |
| `SuperAdmin` | Full platform access |
| `TenantAdmin` | Tenant-level administration |
| `Viewer` | Read-only access |

Defined in `doc/ARCHITECTURE.md` and `Frontend/src/context/AuthContext.tsx` (`AuthRoles` enum).

### Actual assignment

- `user_tenants.role` (database)
- Cognito group on email confirm (`GroupName` = role string)

### Gaps

- Registration hardcodes `role: "User"` in `Frontend/src/app/register/page.tsx` — not `TenantAdmin` or enum values.
- **`GET /api/users` and `PUT /api/users/:username` have no `authMiddleware`** — user listing and Cognito attribute updates are unauthenticated at the route level.
- No API to promote users to `TenantAdmin`, invite users, or scope admin actions to `tenant_id`.
- Frontend `ProtectedRoute` often uses `allowedRoles={roles}` (the user’s own roles), so it does not enforce a fixed admin role list.

**Tenant admin** = whoever has `TenantAdmin` in Cognito groups + `user_tenants.role`, set manually (DB/Cognito console or API), not through a first-class admin UI in the repo.

---

## 6. How are audit logs linked to Cognito users?

Two audit writers exist.

### 6.1 `Backend/utils/auditLogger.js` (compliance, etc.)

Uses:

```javascript
const finalUserId = userId || (req && req.user ? req.user.email || req.user.sub : 'system');
```

`authMiddleware` sets **`req.email` / `req.userId`**, not `req.user` → often falls back to **`'system'`** unless `userId` is passed explicitly.

### 6.2 `isometricController.js` inline `logAudit`

Uses:

```javascript
const userId = req.user?.sub || req.user?.userId || req.user?.email || 'unknown';
```

Same mismatch: **`req.user` is not populated** by middleware → often **`'unknown'`**.

### What should link to Cognito

| Identifier | Source after auth |
|------------|-------------------|
| Cognito `sub` | `req.userId` |
| Email | `req.email` (join key to `user_tenants`) |

### `audit_logs` table schema

Columns include: `user_id`, `tenant_id`, `action`, `entity_type`, `entity_id`, `old_value`/`new_value` or `details`, `ip_address`, `user_agent`, `created_at`.

- Isometric path sets `tenant_id` via `resolveTenantId(req)`.
- Generic `logAudit` does not always set `tenant_id`.

### Separate: lifecycle audit

`lifecycle_event_log` (via `lifecycleService.js`) tracks project lifecycle stages — separate from `audit_logs` and not tied to Cognito user IDs in the same way.

---

## 7. Architecture diagram

```mermaid
flowchart TB
  subgraph identity [Identity - single Cognito pool]
    CG[Cognito User Pool]
    CG -->|cognito:groups| Roles[RBAC roles only]
    CG -->|sub, email claims| JWT[JWT IdToken]
  end

  subgraph tenancy [Tenancy - PostgreSQL]
    T[tenants.tenant_id UUID]
    UT[user_tenants email → tenant_id + role]
    T --> UT
    P[projects.measurements.* tenant_id FK]
    T --> P
  end

  JWT -->|Bearer| API[Express authMiddleware]
  API -->|lookup by email| UT
  API -->|req.tenantId| API
  Browser -->|localStorage tenantId in URLs| API

  subgraph gaps [Known weak spots]
    G1[No tenant_id in JWT]
    G2[Client can pass arbitrary tenantId]
    G3[No RLS]
    G4[/api/users unauthenticated]
    G5[audit user_id often system/unknown]
  end
```

---

## 8. Quick reference

| Question | Answer |
|----------|--------|
| Tenant representation? | **Postgres `tenants` + `user_tenants`**, keyed by unique `industry`; not Cognito groups or JWT tenant claim. |
| Cognito group = tenant? | **No** — groups = **roles**. |
| Isolation? | **App-layer `tenant_id` filters**; **no RLS**; **one DB/schema**. |
| JWT propagation? | **Browser → Express directly** (no API Gateway); tenant from **DB**, not token. |
| Onboarding? | **Register → tenant row + Cognito signup + `user_tenants`**; group on confirm; **no seeding**. |
| Tenant admins? | **Role strings** in DB/Cognito; **no robust admin API/UI**; `/api/users` unprotected. |
| Audit ↔ Cognito? | **Intended** `sub`/email in `audit_logs.user_id`; **often `'system'`/`'unknown'`** due to `req.user` vs `req.email`/`req.userId` mismatch. |
| Sign-in provider? | **AWS Cognito** (Azure/Microsoft SSO disabled). |

---

## 9. Related documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — system overview, auth flow summary, roles table
- [AGENTS.md](../AGENTS.md) — project guidelines (Cognito auth, SSO removed)

---

## 10. Suggested hardening (not implemented)

For future work, consider:

1. Add `custom:tenant_id` to Cognito or enforce `req.tenantId ===` resolved param/body tenant on every mutating route.
2. Mount `authMiddleware` on `/api/users` and scope list/update by tenant + role.
3. Fix audit loggers to use `req.email` / `req.userId` instead of `req.user`.
4. Key tenants by `company_name` or explicit org ID, not shared `industry` string.
5. Enable PostgreSQL RLS on tenant-scoped tables using session variable set in middleware.
6. Verify Cognito JWTs against JWKS instead of decode-only.
