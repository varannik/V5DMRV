# Puro.earth dMRV Integration Runbook (MinRV)

This document is a step-by-step implementation guide for adding a production-grade Puro.earth registry integration into the current MinRV architecture, aligned with how Isometric is already integrated in `Backend` and `Frontend`.

It covers:
- architecture and integration boundaries
- backend service and API design
- frontend UX and API wiring
- data model and mapping strategy
- security, compliance, and observability
- testing, rollout, and operations

Reference docs:
- Puro.earth dMRV overview: [dMRV Connect (Beta)](https://docs.api.puro.earth/dmrv/overview)

---

## 1) Scope and Success Criteria

### 1.1 Goals

Add Puro.earth as a first-class registry integration that can:
- authenticate and verify tenant-level Puro credentials
- read/write Puro dMRV resources needed for monitoring period workflows
- map MinRV project + monitoring + methodology outputs to Puro payloads
- keep local state synchronized with remote Puro objects
- expose clean backend APIs for frontend workflow screens

### 1.2 Non-goals (phase 1)

- full feature parity with all future Puro endpoints
- bypassing MinRV backend and calling Puro directly from browser
- replacing existing registry abstraction (extend it instead)

### 1.3 Definition of done

- users can connect Puro credentials from registry selection
- selected Puro project can be linked with MinRV project
- at least one complete monitoring period submission flow works end-to-end
- sync status, errors, and audit trail are visible in MinRV

---

## 2) Current MinRV Baseline (What Already Exists)

### 2.1 Registry selection and methodologies

The existing path is:
- frontend selects registry in `Frontend/src/app/process/components/CreditRegistry.tsx`
- frontend fetches registries/methodologies via:
  - `Frontend/src/app/services/api/getAllRegistry.ts`
  - `Frontend/src/app/services/api/getMethodology.ts`
- backend serves registry/methodology via:
  - `Backend/routes/registryRoutes.js`
  - `Backend/controllers/registryController.js`
  - `Backend/service/registryService.js`

Important: Puro methodology data already exists in `Backend/schemas/puro.yml`, so the methodology catalog layer is already seeded.

### 2.2 Isometric integration pattern (to mirror)

Isometric already demonstrates the right shape:
- dedicated API client service: `Backend/service/isometricApiClient.js`
- dedicated routes/controller:
  - `Backend/routes/isometricRoutes.js`
  - `Backend/controllers/isometricController.js`
- frontend API façade: `Frontend/src/app/services/api/isometricAPI.ts`
- credential save + tenant-scoped flow orchestration

Use this pattern for Puro to keep architecture consistent.

---

## 3) Shared Flow First, Then Registry Branching

Your current product behavior should remain the primary UX contract:

1. user selects **registry**
2. user selects **methodology**
3. platform enters a **registry-specific special requirements** flow
4. platform executes a **registry-specific process** (submission, sync, status)

For Puro integration, do not create a separate top-level flow. Instead:
- keep step 1 and 2 identical to existing flow in `CreditRegistry.tsx`
- add Puro-only requirement gates after methodology selection
- route to Puro-specific processing only when `selectedRegistry` is Puro

### 3.1 Shared entry flow (must stay common)

Keep these steps common for all registries:
- load registries from backend
- load methodologies by selected registry
- save `selectedRegistry` and `selectedMethodology`
- run base credential verification gate

### 3.2 Branching model after methodology

After shared entry:
- if registry is Isometric -> existing Isometric process
- if registry is Puro -> Puro special requirements + Puro process
- if other registry -> existing behavior

This keeps UX predictable and avoids duplicating the onboarding path.

---

## 4) Target Architecture for Puro Integration

### 4.1 High-level components

1. **Puro API client service (backend)**
   - encapsulates auth, retries, timeouts, endpoint wrappers

2. **Puro controller + routes (backend)**
   - thin REST layer for frontend
   - tenant-aware credential resolution

3. **Puro service/orchestrator (backend)**
   - maps MinRV domain objects to Puro dMRV payloads
   - manages idempotency, state transitions, and sync logs

4. **Puro API service (frontend)**
   - typed methods consumed by UI pages/components

5. **Puro workflow UI (frontend)**
   - connection status
   - project link/import
   - monitoring period setup + submission status

6. **Puro special requirements engine (backend + frontend)**
   - returns requirement checklist by methodology/pathway
   - validates completion before submission

### 4.2 Design principles

- backend-only external API calls (no browser direct access)
- tenant-isolated credentials and mappings
- deterministic local-to-remote ID mapping tables
- retry only transient errors (429/5xx/network)
- auditable state transitions (who did what, when)

---

## 5) Step-by-Step Implementation Plan

## Step 0 - Confirm API Access and Environment Contracts

Before code changes:
- confirm your org has Puro dMRV API access in production beta
- confirm auth model and token lifetime from your Puro onboarding
- confirm required endpoints for your exact workflow (read + write)
- confirm rate limits and error format

Deliverable:
- short internal contract doc (auth, endpoints used, payload constraints)

---

## Step 1 - Preserve Shared Entry Flow (Registry + Methodology)

Before adding Puro-specific pages, lock shared behavior:
- keep `CreditRegistry.tsx` as the mandatory entry point
- keep API contracts in:
  - `getAllRegistry.ts`
  - `getMethodology.ts`
- ensure selecting Puro still uses the same registry/methodology pipeline

Add explicit branch state:
- `registryFlowMode = 'shared' | 'puro_special_requirements' | 'puro_process'`

This avoids hard-forking UI too early.

---

## Step 2 - Backend Environment and Secrets

Use env variables (existing naming already present in `registryService`):
- `PURO_CLIENT_ID`
- `PURO_CLIENT_SECRET`
- `PURO_API_BASE`
- `PURO_TOKEN_ENDPOINT`

Actions:
1. Move/verify secrets in your real secret store (not committed `.env`).
2. Ensure deployment environments have these vars:
   - local
   - staging
   - production
3. Add startup validation (warn/fail depending on environment).

Recommended:
- production should fail fast if Puro integration is enabled but secrets missing

---

## Step 3 - Create Dedicated Puro API Client (Backend)

Create:
- `Backend/service/puroApiClient.js`

Implement:
1. **Initialization**
   - base URL from `PURO_API_BASE`
   - auth config from env or tenant credential store

2. **Auth helper**
   - fetch access token from `PURO_TOKEN_ENDPOINT`
   - cache token with expiry buffer (for example refresh 60s before expiry)
   - support explicit credential override (tenant-scoped)

3. **HTTP helpers**
   - `_get`, `_post`, `_patch`, `_delete`
   - timeout handling
   - structured error extraction
   - retry wrapper for transient statuses

4. **Endpoint wrappers**
   - start with wrappers needed by phase 1 flow:
     - health/auth check endpoint(s)
     - project/resource listing endpoint(s)
     - monitoring period setup + submission endpoint(s)

Match style used in:
- `Backend/service/isometricApiClient.js`

---

## Step 4 - Add Puro Credential Persistence and Resolution

If not already generalized, add Puro support to tenant credential persistence:
- extend existing credentials table/service used for Isometric
- include `environment`, metadata, and updated timestamp

Minimum operations:
- save credentials (`POST /api/puro/credentials/save`)
- load/apply credentials by tenant on each request
- optional: test credentials before saving

This should mirror the middleware model in `isometricRoutes` where credentials are resolved per request.

---

## Step 5 - Add Puro Routes and Controller

Create:
- `Backend/routes/puroRoutes.js`
- `Backend/controllers/puroController.js`

Register route in:
- `Backend/server.js` as `app.use('/api/puro', puroRoutes);`

Initial endpoint set (phase 1):
1. `POST /api/puro/connect`
   - test credentials immediately
2. `GET /api/puro/status`
   - verify if tenant is connected
3. `POST /api/puro/credentials/save`
4. `GET /api/puro/projects`
5. `POST /api/puro/projects/map`
6. `POST /api/puro/monitoring-periods`
7. `POST /api/puro/submissions`
8. `GET /api/puro/submissions/:id`
9. `GET /api/puro/dashboard` (aggregated status for UI)
10. `GET /api/puro/requirements/:methodologyCode`
    - returns Puro special requirements for selected methodology
11. `POST /api/puro/requirements/validate`
    - validates requirement completion before submit

All routes:
- must use `authMiddleware`
- should log action audit trail
- should return consistent response shape:
  - `{ success: boolean, data?: any, message?: string, details?: any }`

---

## Step 6 - Implement Puro Special Requirements Layer

Create:
- `Backend/service/puroRequirementsService.js`

Purpose:
- each Puro methodology/pathway can have different pre-submission requirements
- requirements must be checked after methodology selection and before monitoring submission

Examples of requirement categories (configure per methodology):
- eligibility declarations
- monitoring period constraints
- evidence/document packs
- pathway-specific parameter completeness
- attestation/approval checkpoints

Output contract recommendation:
- `requiredItems[]` with `id`, `title`, `type`, `status`, `blocking`
- `missingBlockingItems[]`
- `canProceed` boolean

---

## Step 7 - Build Puro Orchestration Service

Create:
- `Backend/service/puroService.js` (or `puroDmrvService.js`)

Responsibilities:
1. map MinRV project fields to Puro project identifiers
2. map methodology inputs from `puro.yml` output layer to Puro payloads
3. construct monitoring period submission payload(s)
4. orchestrate multi-call flows with rollback-safe local state updates
5. persist external IDs and sync metadata

Data mapping strategy:
- define a central mapping config file:
  - `Backend/config/puroFieldMappings.js`
- include:
  - source path in MinRV
  - target path in Puro payload
  - transform function
  - required/optional flag
  - validation rule

Do not spread mappings across controllers.

---

## Step 8 - Extend Database for Puro Mapping and Sync State

Add migration(s), for example:
- `Backend/db/migrations/createPuroIntegrationTables.js`

Suggested tables:
1. `puro_credentials`
   - `tenant_id`, encrypted secret refs, environment, status
2. `puro_project_mappings`
   - `tenant_id`, `local_project_id`, `puro_project_id`, metadata
3. `puro_submission_runs`
   - run-level orchestration logs and status
4. `puro_sync_events`
   - append-only event log for troubleshooting
5. `puro_requirement_states`
   - per project+methodology requirement completion state

Suggested statuses:
- `pending`, `in_progress`, `partial_success`, `success`, `failed`, `retrying`

Add indexes on:
- `tenant_id`
- `local_project_id`
- `puro_project_id`
- `created_at`

---

## Step 9 - Frontend API Layer for Puro

Create:
- `Frontend/src/app/services/api/puroAPI.ts`

Include typed wrappers matching backend endpoints, similar to `isometricAPI.ts`:
- `testPuroConnection`
- `getPuroStatus`
- `savePuroCredentials`
- `getPuroProjects`
- `mapPuroProject`
- `createPuroMonitoringPeriod`
- `submitPuroData`
- `getPuroSubmissionStatus`
- `getPuroDashboard`
- `getPuroRequirements`
- `validatePuroRequirements`

Keep all calls through `apiClient` and reuse existing auth token mechanics.

---

## Step 10 - Frontend UX Integration (Shared Flow + Puro Branch)

### 10.1 Shared screen: Registry + Methodology selection

In `CreditRegistry.tsx`:
- keep same registry selector and methodology selector for all registries
- if registry is Puro, still verify credentials from this screen
- once methodology is selected, branch to Puro requirements step (not directly to submit)

### 10.2 New Puro requirements step (required)

Add dedicated pages/components (recommended):
- `Frontend/src/app/process/Puro/PuroDashboard.tsx`
- `Frontend/src/app/process/Puro/PuroRequirements.tsx`
- `Frontend/src/app/process/Puro/PuroSubmission.tsx`
- `Frontend/src/app/process/Puro/PuroMonitoringPeriod.tsx`

`PuroRequirements.tsx` should:
- fetch requirements based on `selectedMethodology`
- show checklist cards with blocking/non-blocking labels
- support document upload links or task completion markers
- block “Continue to Submission” until `canProceed=true`

UI states:
- disconnected
- connected/no project mapping
- project mapped
- requirements incomplete (blocking)
- requirements complete (ready)
- monitoring period prepared
- submission running/success/fail

### 10.3 Puro process flow (after requirements pass)

After requirements are complete:
1. setup/select Puro monitoring period
2. generate payload from MinRV data + methodology mapping
3. submit to Puro
4. poll/webhook status
5. surface acceptance/rejection details in UI

### 10.4 Error handling UX

Add user-friendly failure states:
- credential invalid
- mapping incomplete
- requirement check failed
- remote validation failed
- timeout/retry in progress

Reuse existing modal pattern in registry flow.

---

## Step 11 - Mapping and Validation Gates

Before submitting to Puro:
1. validate required fields present
2. validate units and date formats
3. validate methodology compatibility (Puro pathway constraints)
4. run deterministic payload schema validation (local)

Recommended implementation:
- `Backend/validators/puroSubmissionValidator.js`
- explicit list of blocking vs warning validation rules

Return validation output in machine-readable format for frontend rendering.

---

## Step 12 - Webhooks (Optional but Recommended)

If Puro provides webhook callbacks in your onboarding scope:
- add `puroWebhookRoutes.js` with signature verification
- store callback events in `puro_sync_events`
- update submission status asynchronously from webhook events

If webhooks are unavailable:
- implement controlled polling endpoint for submission status

---

## Step 13 - Security and Compliance Controls

Mandatory controls:
1. never log raw secrets/tokens
2. redact auth headers and secret fields in errors
3. encrypt credential storage at rest
4. enforce tenant ownership checks on all Puro resources
5. add per-route rate limits for external submission endpoints

Also:
- keep CSP/CORS consistent with existing backend policy in `server.js`
- include `x-request-id` correlation IDs for tracing remote failures

---

## Step 14 - Observability and Operations

Add structured logs:
- action name
- tenant ID
- local project ID
- external Puro resource ID
- duration
- outcome status
- retry count

Add metrics (if you have telemetry stack):
- connection success rate
- submission success/failure rate
- average submission duration
- external API error rate by status code

Add runbook alerts:
- repeated auth failures
- sustained 429/5xx from Puro
- stuck submissions beyond SLA
- requirement gate bypass attempts (if any)

---

## Step 15 - Testing Strategy

### 13.1 Unit tests

Test:
- token cache + refresh behavior
- mapping transformations
- validation rules
- error normalization

### 13.2 Integration tests

Mock Puro API with representative responses:
- success path
- validation 4xx
- auth failures
- transient 429/5xx retry

### 13.3 End-to-end tests

From UI:
1. select Puro registry
2. select Puro methodology
3. verify credentials
4. complete Puro special requirements
5. map project
6. prepare monitoring period
7. submit data
8. observe status transition to terminal state

### 13.4 Regression tests

Ensure existing Isometric and generic registry flows still pass.

---

## Step 16 - Incremental Rollout Plan

Use 3 phases:

### Phase A - Internal/Beta Tenant
- enable feature flag: `ENABLE_PURO_INTEGRATION=true`
- one tenant, low submission volume
- monitor logs + mapping correctness

### Phase B - Staging Rollout
- multi-tenant staging validation
- load and reliability tests
- operational drills for failures

### Phase C - Production Rollout
- controlled tenant onboarding batches
- dashboard monitoring + on-call playbook
- rollback switch to disable submission endpoints while preserving read-only status

---

## 17) Suggested File-Level Change Plan

Backend (new):
- `Backend/service/puroApiClient.js`
- `Backend/service/puroService.js`
- `Backend/service/puroRequirementsService.js`
- `Backend/controllers/puroController.js`
- `Backend/routes/puroRoutes.js`
- `Backend/config/puroFieldMappings.js`
- `Backend/validators/puroSubmissionValidator.js`
- `Backend/db/migrations/createPuroIntegrationTables.js`

Backend (update):
- `Backend/server.js` (register routes)
- `Backend/service/registryService.js` (ensure credential verification mode aligns with Puro auth reality)

Frontend (new):
- `Frontend/src/app/services/api/puroAPI.ts`
- `Frontend/src/app/process/Puro/PuroDashboard.tsx`
- `Frontend/src/app/process/Puro/PuroRequirements.tsx`
- `Frontend/src/app/process/Puro/PuroSubmission.tsx`
- `Frontend/src/app/process/Puro/PuroMonitoringPeriod.tsx`

Frontend (update):
- `Frontend/src/app/process/components/CreditRegistry.tsx` (Puro credential UX + verification path)
- routing/menu files as needed for new Puro screens

---

## 18) API Contract Template (Recommended)

Use this response contract for all new Puro backend endpoints:

- success:
  - `{ "success": true, "data": { ... } }`
- failure:
  - `{ "success": false, "message": "human readable", "details": { ...optional machine detail... } }`

Status code rules:
- `400` validation/input issue
- `401` auth issue (local or remote)
- `403` tenant/resource access denied
- `404` missing mapping/resource
- `422` remote semantic validation failed
- `429` throttled
- `5xx` internal/transient errors

---

## 19) Data Mapping Checklist (Use Before Go-Live)

- [ ] each required Puro field has explicit MinRV source
- [ ] unit normalization done and tested
- [ ] timezone/date formatting normalized (ISO 8601)
- [ ] null/empty handling defined
- [ ] numeric precision rules defined
- [ ] deterministic idempotency key strategy defined
- [ ] replay behavior tested for duplicate submissions

---

## 20) Operational Playbooks

### 18.1 Credential failure spike
- check secret expiry/rotation
- re-run connection test endpoint
- confirm tenant credential record integrity

### 18.2 High 429 rate
- enable backoff tuning
- reduce polling frequency
- queue submissions and retry with jitter

### 18.3 Partial submission state
- inspect `puro_submission_runs` and `puro_sync_events`
- retry safely using idempotency key
- surface actionable message in UI

### 20.4 Requirements blocked state
- inspect `puro_requirement_states` for missing blocking items
- re-run `validatePuroRequirements`
- show user exact blockers by requirement ID/title

---

## 21) Execution Order (Practical Build Sequence)

1. preserve shared registry+methodology entry flow
2. backend client + token/auth + basic connect/status
3. credential persistence + tenant resolution middleware
4. add Puro requirements endpoints + service
5. project list/map endpoints
6. monitoring period/submission orchestration
7. frontend API layer
8. add `PuroRequirements` UI branch after methodology selection
9. finish Puro process screens + status UX
10. validation gates + observability
11. full test suite and staged rollout

---

## 22) Notes for Your Current Repo

- You already have Puro methodology coverage in `Backend/schemas/puro.yml`; reuse this as the canonical methodology and parameter reference.
- Keep Puro integration isolated under `/api/puro` (similar to `/api/isometric`) to avoid overloading generic registry endpoints.
- Reuse existing auth middleware, tenant resolution, audit logging conventions, and API response style already used by Isometric paths.
- Keep the first UX step universal: registry + methodology selection always happens first, then branch to Puro special requirements and Puro-specific process.

