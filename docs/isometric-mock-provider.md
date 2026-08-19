# Isometric Mock Provider — Architecture & Implementation Guide

**Version 1.0 | MinRV Backend + Frontend | Contract-first | Drop-in Registry replacement**

This document defines how MinRV implements a **production-grade Isometric Mock Provider** that behaves like the real Isometric Registry API. It extends the existing credit-management plan ([isometric-credit-management-implementation-plan.md](./isometric-credit-management-implementation-plan.md)) and is grounded in the current codebase.

---

## Table of Contents

1. [Purpose & Success Criteria](#1-purpose--success-criteria)
2. [Relationship to Existing MinRV Architecture](#2-relationship-to-existing-minrv-architecture)
3. [Current Development Phase](#3-current-development-phase)
4. [Contract-First Design](#4-contract-first-design)
5. [Provider Architecture](#5-provider-architecture)
6. [Directory Layout](#6-directory-layout)
7. [Registry API Surface](#7-registry-api-surface)
8. [Mock Data Model & Lifecycle](#8-mock-data-model--lifecycle)
9. [State Persistence & Scenarios](#9-state-persistence--scenarios)
10. [Exact API Behavior](#10-exact-api-behavior)
11. [Integration with Backend Layers](#11-integration-with-backend-layers)
12. [Frontend Impact](#12-frontend-impact)
13. [Testing Strategy](#13-testing-strategy)
14. [Developer Endpoints](#14-developer-endpoints)
15. [Future Provider Switching](#15-future-provider-switching)
16. [Implementation Phases](#16-implementation-phases)
17. [Open Questions & TODOs](#17-open-questions--todos)

---

## 1. Purpose & Success Criteria

### Why this exists

MinRV needs a **deterministic, sandbox-independent** Isometric Registry environment for:

- Local development without sandbox credentials
- End-to-end and integration testing in CI/CD
- Demo and QA environments
- Ledger UI development before real sandbox credits are available

The mock is **not** a stub that returns random JSON. It is a **contract-faithful simulation** of Isometric Registry behavior: pagination, filtering, validation, error shapes, credit batch splitting, and stateful mutations.

### Success criteria

| # | Criterion |
|---|-----------|
| 1 | Frontend cannot distinguish mock from real when calling MinRV Backend routes |
| 2 | Contract tests pass against both `MockIsometricProvider` and `RealIsometricProvider` |
| 3 | Switching providers requires changing **one registration line** (future: one env var) |
| 4 | All documented Isometric business rules are enforced in the mock |
| 5 | Credit lifecycle (active → split → retired) mirrors real Registry behavior |
| 6 | Pagination, filtering, validation, and error responses match real API structure |
| 7 | Mock is suitable for months of primary development and QA use |

### Non-goals (this phase)

- Replacing the **Certify API** (`/mrv/v0/*`) mock in full — only Registry-critical paths and read-only Certify removals where DMRV depends on them
- Automatic runtime provider resolution via `ISOMETRIC_PROVIDER` (designed for, not implemented yet)
- Mocking Stripe Connect checkout against real Stripe (mock returns synthetic checkout URLs)

---

## 2. Relationship to Existing MinRV Architecture

### Current data flow (real API today)

```
Frontend (Next.js)
  ledgerAPI.ts / isometricAPI.ts
    → JWT → Express Backend
      /api/ledger/:registry/*     → ledgerController → isometricLedgerAdapter
      /api/isometric/registry/*   → isometricController → isometricApiClient (HTTP)
        → https://api.sandbox.isometric.com/registry/v0/*
```

### Target data flow (provider abstraction)

```
Frontend (unchanged)
  → Express Backend routes (unchanged URLs)
    → isometricLedgerAdapter / isometricController
      → IsometricProvider (interface)
           ├── MockIsometricProvider   ← hard-coded for current phase
           └── RealIsometricProvider   ← wraps isometricApiClient.js
```

### Existing code to build on

| Layer | File | Role today |
|-------|------|------------|
| HTTP client | `Backend/service/isometricApiClient.js` | Direct fetch to Isometric; Relay pagination helper; Certify + Registry |
| Ledger adapter | `Backend/service/ledger/isometricLedgerAdapter.js` | Maps tenant creds → Registry calls; used by `/api/ledger/isometric/*` |
| Router | `Backend/service/ledger/registryLedgerRouter.js` | Registry adapter registry (`isometric` only today) |
| Routes | `Backend/routes/ledgerRoutes.js`, `isometricRoutes.js` | Express endpoints |
| Validation | `Backend/middleware/creditValidation.js` | MinRV-side POST validation (`ctb_*`, purposes, kg) |
| Frontend types | `Frontend/src/app/services/api/isometricTypes.ts` | Partial Registry TypeScript types |
| Normalized UI types | `Frontend/src/app/ledger/types/normalizedCredit.ts` | Registry-agnostic ledger shapes |
| Credit units | `Frontend/src/app/utils/creditUnits.ts` | kg ↔ tCO₂e display |

### API split: Registry vs Certify

Isometric exposes two API families. The mock provider scope is primarily **Registry**, with optional Certify reads where DMRV needs them.

| API | Base path | Used for |
|-----|-----------|----------|
| **Registry** | `/registry/v0` | Projects, issuances, credit batches, balance, deliveries, transfers, retirements, orders |
| **Certify** | `/mrv/v0` | Removals, sources, datapoints, GHG statements (MRV submission) |

The `IsometricProvider` interface in §5 includes `getRemovals()` because DMRV and issuance flows reference removal entities. Registry credit lifecycle (issuance → batch → retirement) stays on Registry paths.

---

## 3. Current Development Phase

**Constraint:** For the current phase, MinRV uses `MockIsometricProvider` exclusively. Do **not** implement:

- `ISOMETRIC_PROVIDER` env resolution
- Feature flags or runtime provider factories
- Conditional imports based on environment

**Do** hard-code registration at the composition root:

```typescript
// Backend/service/isometric/isometricProviderRegistry.ts (composition root)
import { MockIsometricProvider } from './provider/mockIsometricProvider.js';

export const isometricProvider = new MockIsometricProvider({
  seed: 42,
  scenario: 'C',
});
```

All business logic depends only on `IsometricProvider`. Nothing outside the composition root may import `MockIsometricProvider` or `RealIsometricProvider` directly.

### Dependency inversion rules

| Allowed | Forbidden |
|---------|-----------|
| `ledgerController` → `isometricLedgerAdapter` → `isometricProvider.getCreditBatches()` | `ledgerController` → `MockIsometricProvider` |
| `isometricController` → `isometricProvider` | `isometricController` → `isometricApiClient` (after migration) |
| `RealIsometricProvider` wraps `isometricApiClient.js` internally | Frontend importing provider types except shared contract |

---

## 4. Contract-First Design

### Principle

**TypeScript interfaces + Zod schemas are the single source of truth.** Implementation, mock data generation, and contract tests all derive from these schemas. Never invent fields; only use fields documented by [Isometric API Reference](https://docs.isometric.com/api-reference/introduction).

When documentation is ambiguous:

1. Add a `// TODO(isometric-doc): …` comment in the schema file
2. Preserve response compatibility (prefer optional fields over required guesses)
3. Do not guess enum values or nested object shapes

### Shared contract package (recommended)

Add a repo-root package consumed by Backend tests and Frontend type-checking:

```
packages/isometric-registry/
  package.json
  src/
    index.ts
    types/
      common.ts           # IsometricCreditQuantity, PageInfo, OrganisationRef
      project.ts
      issuance.ts
      creditBatch.ts
      retirement.ts
      delivery.ts
      transfer.ts
      order.ts
      removal.ts          # Certify read shape (if exposed)
      errors.ts
    schemas/
      common.schema.ts
      project.schema.ts
      …                     # Zod mirrors of every type
    provider/
      isometricProvider.ts  # Interface only
```

**Alternative (minimal churn):** Place contracts under `Backend/service/isometric/contract/` as TypeScript, compile to `dist/` for Backend JS imports. Frontend continues to import from `isometricTypes.ts` until types are re-exported from the shared package.

### Consolidate existing Frontend types

`Frontend/src/app/services/api/isometricTypes.ts` and duplicate shapes in `isometricAPI.ts` should converge on the shared contract. Known drift to fix during implementation:

| Location | Issue |
|----------|-------|
| `isometricAPI.ts` | Batch status lowercase (`active`) vs Registry uppercase (`ACTIVE`) |
| `isometricTypes.ts` | `supplier_balances` typed as `unknown[]` — needs schema from docs |
| `isometricAPI.ts` | `IsometricProject.crediting_periods` typed as `any[]` |

Use `normalizeIsometricBatchStatus()` (already in `isometricTypes.ts`) at adapter boundaries.

### Zod usage pattern

```typescript
// packages/isometric-registry/src/schemas/creditBatch.schema.ts
import { z } from 'zod';
import { IsometricCreditQuantitySchema } from './common.schema.js';

export const IsometricCreditBatchStatusSchema = z.enum([
  'ACTIVE', 'SPLIT', 'RETIRED', 'DELIVERED',
]);

export const IsometricCreditBatchSchema = z.object({
  id: z.string(),
  serial_number: z.string().optional(),
  status: IsometricCreditBatchStatusSchema,
  size: IsometricCreditQuantitySchema,
  issued_at: z.string().datetime().optional(),
  retired_at: z.string().datetime().optional(),
  delivered_at: z.string().datetime().optional(),
  sequestered_on: z.string().optional(),
  country_of_issue: z.string().optional(),
  supplier_id: z.string().optional(),
  project_id: z.string().optional(),
  owner: IsometricOrganisationRefSchema.optional(),
  left_child_id: z.string().optional(),
  right_child_id: z.string().optional(),
});

export const IsometricPaginatedCreditBatchSchema = z.object({
  nodes: z.array(IsometricCreditBatchSchema),
  total_count: z.number().optional(),
  page_info: IsometricPageInfoSchema.optional(),
});
```

Every provider method validates **outbound** responses with `.parse()` in development/CI (configurable strict mode).

### Snapshot validation

For each endpoint, store JSON snapshots under:

```
Backend/tests/isometric/snapshots/
  get-credit-batches.page1.json
  get-credit-batches.empty.json
  create-retirement.partial-split.json
  errors.credit-batch-not-found.json
```

Snapshots must validate against Zod schemas — no extra fields (`z.strict()` where Isometric responses are closed objects).

---

## 5. Provider Architecture

### Interface

The provider exposes Registry operations MinRV uses today, plus Certify removal reads. Method signatures accept Isometric-style query params and return **raw Isometric response shapes** (not MinRV `{ success, data }` envelope — that stays in controllers).

```typescript
export interface IsometricProviderOptions {
  accessToken?: string;
  clientSecret?: string;
}

export interface IsometricListParams {
  first?: number;
  after?: string;
  last?: number;
  before?: string;
  // TODO(isometric-doc): document filter params per endpoint
  [key: string]: string | number | undefined;
}

export interface IsometricProvider {
  /** Connection / org context */
  testConnection(options?: IsometricProviderOptions): Promise<ConnectionTestResult>;
  getCurrentSupplier(options?: IsometricProviderOptions): Promise<IsometricSupplier>;

  /** Registry — read */
  getProjects(params?: IsometricListParams, options?: IsometricProviderOptions): Promise<IsometricPaginatedResponse<IsometricProject>>;
  getProject(projectId: string, options?: IsometricProviderOptions): Promise<IsometricProject>;
  getIssuances(params?: IsometricListParams, options?: IsometricProviderOptions): Promise<IsometricPaginatedResponse<IsometricIssuance>>;
  getIssuance(issuanceId: string, options?: IsometricProviderOptions): Promise<IsometricIssuance>;
  getIssuanceCreditBatches(issuanceId: string, options?: IsometricProviderOptions): Promise<IsometricPaginatedResponse<IsometricCreditBatch>>;
  getCreditBatch(batchId: string, options?: IsometricProviderOptions): Promise<IsometricCreditBatch>;
  getOrganisationCreditBalance(orgId: string, options?: IsometricProviderOptions): Promise<IsometricCreditBalance>;
  getOrganisationCreditBatches(orgId: string, params?: IsometricListParams, options?: IsometricProviderOptions): Promise<IsometricPaginatedResponse<IsometricCreditBatch>>;
  getDeliveries(params?: IsometricListParams, options?: IsometricProviderOptions): Promise<IsometricPaginatedResponse<IsometricDelivery>>;
  getRetirements(params?: IsometricListParams, options?: IsometricProviderOptions): Promise<IsometricPaginatedResponse<IsometricRetirement>>;
  getRetirementCreditBatches(retirementId: string, options?: IsometricProviderOptions): Promise<IsometricPaginatedResponse<IsometricCreditBatch>>;
  getOrders(orgId: string, params?: IsometricListParams, options?: IsometricProviderOptions): Promise<IsometricPaginatedResponse<IsometricOrder>>;
  getTransferees(params?: IsometricListParams, options?: IsometricProviderOptions): Promise<IsometricPaginatedResponse<IsometricTransferee>>;
  getBeneficiaries(params?: IsometricListParams, options?: IsometricProviderOptions): Promise<IsometricPaginatedResponse<IsometricBeneficiary>>;
  getTransfers(params?: IsometricListParams, options?: IsometricProviderOptions): Promise<IsometricPaginatedResponse<IsometricTransfer>>;

  /** Certify — read (DMRV) */
  getRemovals(params?: IsometricListParams, options?: IsometricProviderOptions): Promise<IsometricPaginatedResponse<IsometricRemoval>>;

  /** Registry — write */
  createDelivery(body: CreateIsometricDeliveryPayload, options?: IsometricProviderOptions): Promise<IsometricDelivery>;
  createTransfer(body: CreateIsometricTransferPayload, options?: IsometricProviderOptions): Promise<IsometricTransfer>;
  createRetirement(body: CreateIsometricRetirementPayload, options?: IsometricProviderOptions): Promise<IsometricRetirement>;
  createStripeCheckout(body: CreateIsometricCheckoutPayload, options?: IsometricProviderOptions): Promise<IsometricStripeCheckoutResult>;
}
```

### RealIsometricProvider

Thin adapter over existing `isometricApiClient.js`:

```typescript
export class RealIsometricProvider implements IsometricProvider {
  constructor(private client = isometricApiClient) {}

  async getCreditBatches(orgId: string, params = {}, options = {}) {
    return this.client.getOrganisationCreditBatches(orgId, params, options);
  }
  // … delegate every method 1:1
}
```

Preserves retry logic, dual-header auth, and timeout behavior already in `isometricApiClient.js`.

### MockIsometricProvider

Stateful in-memory implementation:

```typescript
export class MockIsometricProvider implements IsometricProvider {
  constructor(private config: MockProviderConfig) {
    this.repository = new InMemoryIsometricRepository(config);
  }

  async createRetirement(body, _options) {
    return this.repository.createRetirement(body); // mutates batches + balance
  }
}
```

Internal modules:

| Module | Responsibility |
|--------|----------------|
| `InMemoryIsometricRepository` | CRUD + indexes (by org, project, status) |
| `MockDataSeeder` | Deterministic generation (`faker.seed(42)`) |
| `RelayPaginationEngine` | Cursor encode/decode for `first`/`after`/`last`/`before` |
| `IsometricValidationEngine` | Mirrors Registry 422/404 rules |
| `CreditBatchSplitService` | Partial retirement → SPLIT + child batches |
| `JsonFilePersistence` (optional) | Load/save repository snapshot to disk |

---

## 6. Directory Layout

Proposed Backend structure (new files in **bold**):

```
Backend/
  service/
    isometricApiClient.js              # kept; used only by RealIsometricProvider
    **isometric/**
      **isometricProviderRegistry.js**   # export const isometricProvider = new Mock…
      **contract/**                      # or packages/isometric-registry
      **provider/**
        **isometricProvider.ts**
        **mockIsometricProvider.ts**
        **realIsometricProvider.ts**
      **repository/**
        **inMemoryRepository.ts**
        **jsonPersistence.ts**
      **mock/**
        **scenarios.ts**                 # A, B, C, D
        **seeder.ts**
        **relayPagination.ts**
        **creditBatchSplit.ts**
        **validation.ts**
    ledger/
      isometricLedgerAdapter.js        # refactor → call isometricProvider
      registryLedgerRouter.js          # unchanged
  routes/
    **mockRoutes.js**                    # GET /mock/health (dev only)
  tests/
    **isometric/**
      **contract/**
        **describeProvider.ts**
        **creditBatchLifecycle.test.ts**
        **pagination.test.ts**
      **snapshots/**
```

Frontend changes are **minimal** — see §12.

---

## 7. Registry API Surface

### Endpoints mapped from `isometricApiClient.js`

These are the Registry methods the mock must implement (matching existing client):

| Provider method | HTTP | Isometric path | MinRV route(s) |
|-----------------|------|----------------|----------------|
| `testConnection` | GET | `/registry/v0/organisation` | `POST /isometric/connect` |
| `getCurrentSupplier` | GET | `/registry/v0/supplier` | connect flow |
| `getProjects` | GET | `/registry/v0/projects` | `/isometric/registry/projects` |
| `getProject` | GET | `/registry/v0/projects/{id}` | `/isometric/registry/projects/:id` |
| `getIssuances` | GET | `/registry/v0/issuances` | `/isometric/registry/issuances` |
| `getIssuance` | GET | `/registry/v0/issuances/{id}` | `/isometric/registry/issuances/:id` |
| `getIssuanceCreditBatches` | GET | `/registry/v0/issuances/{id}/credit_batches` | issuance detail |
| `getOrganisationCreditBalance` | GET | `/registry/v0/organisations/{id}/credit_balance` | `/ledger/isometric/balance` |
| `getOrganisationCreditBatches` | GET | `/registry/v0/organisations/{id}/credit_batches` | `/ledger/isometric/batches` |
| `getCreditBatch` | GET | `/registry/v0/credit_batches/{id}` | `/ledger/isometric/credit-batches/:id` |
| `getDeliveries` | GET | `/registry/v0/deliveries` | `/ledger/isometric/deliveries` |
| `createDelivery` | POST | `/registry/v0/deliveries` | `POST /ledger/isometric/deliveries` |
| `getRetirements` | GET | `/registry/v0/retirements` | `/ledger/isometric/retirements` |
| `createRetirement` | POST | `/registry/v0/retirements` | `POST /ledger/isometric/retirements` |
| `getRetirementCreditBatches` | GET | `/registry/v0/retirements/{id}/credit_batches` | ledger route |
| `createTransfer` | POST | `/registry/v0/transfers` | `POST /ledger/isometric/transfers` |
| `getTransfers` | GET | `/registry/v0/transfers` | `/ledger/isometric/transfers` |
| `getTransferees` | GET | `/registry/v0/transferees` | `/ledger/isometric/transferees` |
| `getBeneficiaries` | GET | `/registry/v0/beneficiaries` | `/ledger/isometric/beneficiaries` |
| `getOrganisationOrders` | GET | `/registry/v0/organisations/{id}/orders` | `/ledger/isometric/orders` |
| `getStripeConfig` | GET | `/registry/v0/stripe/config` | `/ledger/isometric/stripe/config` |
| `createStripeCheckout` | POST | `/registry/v0/stripe/checkout` | `/ledger/isometric/stripe/checkout` |
| `getRemovals` | GET | `/mrv/v0/removals` | `/isometric/certify/removals` (Certify) |

Relay pagination query params forwarded by `sanitizeRelayQuery()` in `ledgerContext.js`: `first`, `after`, `last`, `before`.

---

## 8. Mock Data Model & Lifecycle

### Entity graph (no orphans)

Every generated entity must participate in a valid chain:

```
Organisation
  └── Supplier
        └── Project (prj_*)
              └── Removal (Certify, rml_*)     [optional DMRV link]
              └── Issuance (iss_*)
                    └── CreditBatch (ctb_*, ACTIVE)
                          └── Retirement (rtm_*) → may SPLIT batch
```

**Rules:**

- Every `CreditBatch` references an existing `Issuance`, `Project`, and `Supplier`
- Every `Retirement` references existing batches via `credit_batch_quantities`
- `createRetirement` decreases active balance; retired kg appear in `retired_credits_total`
- Deleted or invalid IDs return Isometric-shaped errors, not empty arrays

### ID conventions

Use realistic prefixes matching Isometric conventions (as enforced in `creditValidation.js`):

| Entity | Prefix | Example |
|--------|--------|---------|
| Credit batch | `ctb_` | `ctb_01HQXYZ…` |
| Order | `ord_` | `ord_01HQ…` |
| Project | `prj_` | `prj_01HQ…` |
| Issuance | `iss_` | `iss_01HQ…` |
| Organisation | `org_` | `org_01HQ…` |
| Supplier | `sup_` | `sup_01HQ…` |
| Retirement | `rtm_` | `rtm_01HQ…` |

Generate with deterministic UUIDs (seeded faker + nanoid/uuid v4 from seed).

### Credit batch lifecycle

Supported statuses (Registry uppercase):

| Status | Meaning |
|--------|---------|
| `ACTIVE` | Available for delivery, transfer, retirement |
| `SPLIT` | Partially consumed; replaced by child batches |
| `RETIRED` | Fully or partially retired |
| `DELIVERED` | Assigned to a delivery |

**Partial retirement example** (must match real Registry):

```
Initial:  ctb_parent  ACTIVE  1000 kg

POST /retirements { credit_batch_quantities: [{ credit_batch_id: ctb_parent, credit_quantity_kg: 300 }] }

Result:
  ctb_parent   SPLIT   1000 kg (unchanged size; status SPLIT)
  ctb_child_a  ACTIVE   700 kg  (left_child_id on parent)
  ctb_child_b  RETIRED  300 kg  (right_child_id on parent)
```

Implement in `CreditBatchSplitService` shared by mock; contract tests assert parent/child linkage fields (`left_child_id`, `right_child_id`).

### Credit quantities

Isometric uses integer **kilograms** in transaction payloads (`credit_quantity_kg`) and `IsometricCreditQuantity` objects (`credits`, `credit_kgs`) on entities. Mock seeder must keep `credit_kgs === credits * 1000` consistent (align with `Frontend/src/app/utils/creditUnits.ts`).

---

## 9. State Persistence & Scenarios

### In-memory repository

`InMemoryIsometricRepository` holds Maps keyed by entity ID plus secondary indexes:

- `batchesByOrg`, `batchesByProject`, `batchesByStatus`
- `issuancesByProject`
- `retirementsByOrg`

Mutations (`createRetirement`, `createTransfer`, `createDelivery`) update indexes synchronously so subsequent GETs reflect new state **within the same Node process**.

### Optional JSON persistence

For local dev continuity across restarts:

```bash
ISOMETRIC_MOCK_PERSIST_PATH=./.data/isometric-mock-state.json
```

On startup: load if file exists; on mutation: debounced write. Disabled by default in CI.

### Seeded scenarios

Configure at composition root:

```typescript
new MockIsometricProvider({ seed: 42, scenario: 'C' })
```

| Scenario | Key | Projects | Issuances | Active credit batches | Retirements | Purpose |
|----------|-----|----------|-----------|----------------------|-------------|---------|
| **A** | `empty` | 0 | 0 | 0 | 0 | Empty states, connection guard |
| **B** | `minimal` | 1 | 1 | 1 (1000 kg) | 0 | Single happy-path wizard |
| **C** | `multi` | 5 | 15 | 40 | 10 | Default dev/QA |
| **D** | `enterprise` | 25+ | 200+ | 500+ (10k+ kg total) | 100+ | Pagination, performance |

Scenario **`C`** is the recommended default for local development.

### Deterministic generation

```typescript
import { faker } from '@faker-js/faker';
faker.seed(config.seed ?? 42);
```

Same seed + scenario → identical IDs and quantities across machines (required for snapshot tests).

---

## 10. Exact API Behavior

### Pagination (Relay-style)

Match `_fetchAllPages` behavior in `isometricApiClient.js` and responses consumed by Ledger UI:

```json
{
  "nodes": [ … ],
  "total_count": 125,
  "page_info": {
    "has_previous_page": false,
    "has_next_page": true,
    "start_cursor": "cursor_0",
    "end_cursor": "cursor_49"
  }
}
```

Mock `RelayPaginationEngine` must:

- Honor `first` (default documented by Isometric — TODO: confirm default page size)
- Stable cursor ordering (typically `issued_at` desc or `id` asc — TODO: confirm per endpoint)
- Return empty `nodes` with valid `page_info` when no data

### Error responses

Throw errors compatible with existing controller handling (`error.status`, `error.body`):

```javascript
// isometricController pattern
res.status(error.status || 500).json({
  success: false,
  message: error.message,
  detail: error.body,
});
```

Mock must produce the same **Isometric body** the real API returns:

```json
{
  "error": {
    "message": "Credit batch not found"
  }
}
```

Map to HTTP status codes observed from sandbox (404 for missing batch, 422 for validation, 403 for auth).

### Validation alignment

Two layers — both must agree:

1. **MinRV** — `creditValidation.js` (Express-validator before provider call)
2. **Provider** — Mock validates remaining Registry rules (batch exists, sufficient kg, batch ACTIVE, same supplier)

Mock should fail on the same conditions as sandbox when known; document gaps with TODOs.

### Connection / credentials in mock mode

During the mock-only phase, `isometricLedgerAdapter.ensureOrganisation()` should succeed when provider is mock **without** real DB credentials, while preserving the same response envelope:

```javascript
// Adapter behavior with mock provider
const org = await isometricProvider.testConnection();
// returns seeded organisation from mock repository
```

Optional: accept any non-empty `accessToken` in mock mode to exercise DMRV connection UI without real secrets.

---

## 11. Integration with Backend Layers

### Step 1 — Composition root

Create `Backend/service/isometric/isometricProviderRegistry.js`:

```javascript
import { MockIsometricProvider } from './provider/mockIsometricProvider.js';

export const isometricProvider = new MockIsometricProvider({
  seed: 42,
  scenario: 'C',
});
```

### Step 2 — Refactor `isometricLedgerAdapter.js`

Replace direct `isometricClient.*` calls with `isometricProvider.*`:

```javascript
import { isometricProvider } from '../isometric/isometricProviderRegistry.js';

export async function getCreditBatches(tenantId, environment, query = {}) {
  const org = await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getOrganisationCreditBatches(org.id, sanitizeRelayQuery(query));
  return { registry: REGISTRY, organisation: org, data };
}
```

Credential injection for writes (`owner_organisation_id`, `supplier_id`) remains in the adapter — same as today.

### Step 3 — Refactor `isometricController.js`

Registry read/write handlers should use `isometricProvider` instead of `isometricClient` for Registry paths. Certify submission (`isometricCertifyService`) can remain on HTTP client until a Certify mock is scoped.

### Step 4 — Keep `isometricApiClient.js` unchanged initially

`RealIsometricProvider` wraps it. Migration to provider is adapter/controller only.

### Step 5 — Issuance poller behavior

`issuancePoller.js` calls `isometricClient.getIssuances()`. With mock provider:

- Either point poller at `isometricProvider.getIssuances()`
- Or disable poller when mock is active (`ENABLE_ISSUANCE_POLLER=false`) since mock state is already in-memory

Recommendation: refactor poller to use `isometricProvider` so mirror tables stay populated in hybrid testing.

### MinRV response envelope (unchanged)

Controllers continue wrapping provider responses:

```json
{ "success": true, "data": { "nodes": [ … ], "page_info": { … } } }
```

Frontend `apiClient` and `ledgerAPI.ts` require no change if envelope is preserved.

---

## 12. Frontend Impact

### No provider awareness in UI

Frontend **never** selects mock vs real. It calls:

- `Frontend/src/app/services/api/ledgerAPI.ts` → `/api/ledger/isometric/*`
- `Frontend/src/app/services/api/isometricAPI.ts` → `/api/isometric/*`

### Types

Import shared contract types into `isometricTypes.ts` (re-export) so Ledger components and wizards stay typed:

- `CreditBatches`, `RetireCreditsWizard`, `BatchSelector` → `NormalizedCreditBatch` (UI) built from provider data in adapter layer (future: normalize in `isometricLedgerAdapter`)

### Connection guard

`CreditRegistry.tsx` and `LedgerShell.tsx` connection checks should succeed against mock Backend without real Isometric credentials once adapter mock connection path is implemented.

### Testing

Frontend E2E tests run against Backend with `MockIsometricProvider` registered — no Frontend env flags.

---

## 13. Testing Strategy

### Contract test harness

```typescript
// Backend/tests/isometric/contract/describeProvider.ts
export function describeProvider(name: string, factory: () => IsometricProvider) {
  describe(name, () => {
    let provider: IsometricProvider;

    beforeEach(() => {
      provider = factory();
    });

    it('returns paginated credit batches matching schema', async () => {
      const org = await provider.testConnection();
      const page = await provider.getOrganisationCreditBatches(org.organisation.id, { first: 10 });
      expect(IsometricPaginatedCreditBatchSchema.parse(page)).toBeDefined();
    });

    it('splits batch on partial retirement', async () => { … });
  });
}

describeProvider('MockIsometricProvider', () => new MockIsometricProvider({ seed: 42, scenario: 'B' }));

describeProvider('RealIsometricProvider', () => {
  if (!process.env.ISOMETRIC_RUN_LIVE_CONTRACT_TESTS) return () => new RealIsometricProvider();
  return new RealIsometricProvider();
});
```

### Test matrix

| Suite | Mock | Real (CI optional) |
|-------|------|---------------------|
| Schema validation on all GET responses | ✅ | ✅ |
| Relay pagination | ✅ | ✅ |
| Full retirement → balance update | ✅ | ✅ |
| Partial retirement → SPLIT + children | ✅ | ✅ |
| 404 batch not found | ✅ | ✅ |
| 422 insufficient credits | ✅ | ✅ |
| Snapshot match | ✅ | ✅ when sandbox data stable |

### Tooling additions

Add to `Backend/package.json`:

```json
{
  "scripts": {
    "test:isometric": "node --experimental-vm-modules node_modules/vitest/vitest.mjs run tests/isometric",
    "test:isometric:live": "ISOMETRIC_RUN_LIVE_CONTRACT_TESTS=1 npm run test:isometric"
  },
  "devDependencies": {
    "vitest": "^3.x",
    "zod": "^3.x",
    "@faker-js/faker": "^9.x"
  }
}
```

---

## 14. Developer Endpoints

### `GET /api/mock/health`

Dev/QA only (gate with `NODE_ENV !== 'production'` or explicit `ENABLE_MOCK_HEALTH=true`):

```json
{
  "provider": "mock",
  "seed": 42,
  "scenario": "C",
  "projects": 10,
  "issuances": 50,
  "creditBatches": 100,
  "retirements": 25,
  "activeCreditKgs": 1250000
}
```

Register in `Backend/routes/mockRoutes.js`, mount in `server.js` as `/api/mock`.

Use for:

- CI smoke checks
- Local debugging (“did the seeder run?”)
- Demo environment verification

---

## 15. Future Provider Switching

Designed now, implemented later:

```bash
# .env (future)
ISOMETRIC_PROVIDER=mock   # or real
ISOMETRIC_MOCK_SCENARIO=C
ISOMETRIC_MOCK_SEED=42
```

Future composition root:

```javascript
function createIsometricProvider() {
  if (process.env.ISOMETRIC_PROVIDER === 'real') {
    return new RealIsometricProvider(isometricApiClient);
  }
  return new MockIsometricProvider({
    seed: Number(process.env.ISOMETRIC_MOCK_SEED ?? 42),
    scenario: process.env.ISOMETRIC_MOCK_SCENARIO ?? 'C',
  });
}

export const isometricProvider = createIsometricProvider();
```

Single swap point — no changes to Frontend, routes, services, DB models, or UI components.

---

## 16. Implementation Phases

### Phase 1 — Contract package (3–4 days)

- [ ] Audit Isometric docs for every Registry endpoint MinRV calls
- [ ] Create TypeScript interfaces + Zod schemas
- [ ] Reconcile `isometricTypes.ts` / `isometricAPI.ts` drift
- [ ] Add snapshot fixtures from sandbox (where credentials available) or manual capture

### Phase 2 — Mock provider core (5–7 days)

- [ ] `InMemoryIsometricRepository`
- [ ] Scenarios A–D seeder (`faker.seed`)
- [ ] Relay pagination engine
- [ ] `CreditBatchSplitService`
- [ ] `MockIsometricProvider` implementing full interface
- [ ] `GET /api/mock/health`

### Phase 3 — Backend integration (2–3 days)

- [ ] `isometricProviderRegistry.js` with hard-coded mock
- [ ] Refactor `isometricLedgerAdapter.js` → provider
- [ ] Refactor Registry handlers in `isometricController.js`
- [ ] Mock-friendly `ensureOrganisation` / connection test

### Phase 4 — Contract tests (2–3 days)

- [ ] `describeProvider` harness
- [ ] Snapshot validation
- [ ] CI runs mock tests on every PR
- [ ] Optional nightly live tests against sandbox

### Phase 5 — Real provider wrapper (1 day)

- [ ] `RealIsometricProvider` delegating to `isometricApiClient.js`
- [ ] Verify contract tests pass when live flag enabled

### Phase 6 — Future switch (when sandbox ready)

- [ ] Env-based factory in composition root only
- [ ] Documentation update in `Backend/.env.example`

---

## 17. Open Questions & TODOs

Track these during contract extraction from Isometric docs:

| ID | Topic | Action |
|----|-------|--------|
| T1 | Default page size when `first` omitted | Capture from sandbox; until then use `50` |
| T2 | Sort order for batch list cursors | Confirm with live API |
| T3 | Exact 422 body for insufficient `credit_quantity_kg` | Snapshot from sandbox |
| T4 | `supplier_balances` / `project_balances` shape in credit balance | Schema from docs |
| T5 | Filter query params per endpoint (`status`, `project_id`, etc.) | Document per endpoint |
| T6 | Certify `getRemovals` response fields for mock | Needed for DMRV parity |
| T7 | Stripe mock: return fake URL vs 404 when disabled | Match `getStripeConfig` 404 behavior |

---

## Related documents

- [Isometric Credit Management — MinRV Implementation Plan](./isometric-credit-management-implementation-plan.md) — Ledger UI, routes, multi-registry adapters
- [Isometric API Client](../Backend/service/isometricApiClient.js) — Current HTTP implementation
- [Isometric Ledger Adapter](../Backend/service/ledger/isometricLedgerAdapter.js) — Primary integration point for refactor
- [Isometric API Reference](https://docs.isometric.com/api-reference/introduction) — External contract source

---

*MinRV • Isometric Registry API v0 • Mock Provider Architecture • June 2026*
