# Isometric Credit Management — MinRV Implementation Plan

**Version 1.1 | Extends existing MinRV Backend + Frontend | Multi-registry aware | Based on [isometric_credit_management_guide.md](../isometric_credit_management_guide.md)**

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Current State Analysis](#2-current-state-analysis)
3. [Architecture Decision Record](#3-architecture-decision-record)
4. [Gap Analysis](#4-gap-analysis)
5. [Target Architecture](#5-target-architecture)
   - [5.1 Dual Workspace Navigation (DMRV ↔ Ledger)](#51-dual-workspace-navigation-dmrv--ledger)
   - [5.2 Multi-Registry Credit Model](#52-multi-registry-credit-model)
6. [Implementation Phases](#6-implementation-phases)
7. [Backend Specification](#7-backend-specification)
8. [Frontend Specification](#8-frontend-specification)
9. [Database & Sync Strategy](#9-database--sync-strategy)
10. [Security & Authorization](#10-security--authorization)
11. [API Mapping Reference](#11-api-mapping-reference)
12. [UI/UX Guidelines](#12-uiux-guidelines)
13. [Error Handling & Edge Cases](#13-error-handling--edge-cases)
14. [Testing Strategy](#14-testing-strategy)
15. [Environment & Deployment](#15-environment--deployment)
16. [Pre-Launch Checklist](#16-pre-launch-checklist)
17. [File Change Index](#17-file-change-index)

---

## 1. Executive Summary

MinRV already has substantial Isometric integration: Certify submission workflow, Registry API proxy, per-tenant credential storage, credit batch mirroring, and a Registry Hub UI. **This plan extends that foundation** — it does not rebuild from scratch.

**Important:** MinRV is a **multi-registry platform**. Projects and credits may originate from **Isometric**, **Puro.earth**, **Verra**, or future registries. The Ledger workspace must be designed registry-aware from day one — even though Phase 1–3 implement full credit lifecycle operations for **Isometric only**.

The integration guide (`isometric_credit_management_guide.md`) assumes a greenfield Next.js app calling Isometric directly via Server Actions and `.env.local` credentials. **MinRV must not follow that pattern.** Credentials already live in PostgreSQL (`isometric_credentials`), and all Isometric calls must continue to flow through the Express Backend.

### What we are building

| Capability | Guide requirement | MinRV approach |
|------------|-------------------|----------------|
| Credit balance dashboard | Hero stats + breakdown charts | **Ledger workspace** → `CreditOverview` on `/ledger?tab=overview` |
| Credit batch explorer | Paginated table with status filters | **Ledger workspace** → `CreditBatches` tab + unify mirror/live data |
| Deliver credits | Multi-step form → POST `/deliveries` | **Ledger workspace** → `DeliverCreditsWizard` |
| Transfer credits | Transferee search + batch selection | **Ledger workspace** → `TransferCreditsWizard` |
| Retire credits | Purpose checkboxes + beneficiary + warning | **Ledger workspace** → `RetireCreditsWizard` |
| Purchase credits (Stripe) | POST `/stripe/checkout` redirect | **Ledger workspace** → `BuyCredits` tab + backend route |
| Transaction history | Paginated retirements/transfers/deliveries | **Ledger workspace** → `CreditActivity` component |
| Workspace navigation | N/A (guide assumes single app) | **Sidebar top switch** — DMRV ↔ Ledger (`SidebarMenu.tsx`) |
| Multi-registry credits | N/A (Isometric-only guide) | **Registry selector in Ledger** + adapter pattern; aggregated overview when multiple registries connected |

### Guiding principles

1. **Do not touch DMRV** — the existing `/process` step wizard, `process/page.tsx`, and all MRV/Certify UI remain unchanged. Ledger Management is a **separate workspace** reached via the sidebar switch.
2. **Registry-aware ledger** — credits from different registries are stored, displayed, and transacted separately. Never mix batches from two registries in one delivery/transfer/retirement.
3. **Extend, don't duplicate** — reuse `isometricApiClient.js`, `isometricAPI.ts`, and existing Registry read logic; build new ledger UI under `/ledger`, not inside `IsometricRegistryHub`.
4. **Backend is the only registry API client** — never expose registry secrets or Bearer tokens to the browser.
5. **Tenant-scoped credentials** — resolve per registry via credential tables / `registryService.js` (Isometric today; Puro/Verra in later phases).
6. **Match existing patterns** — Ant Design + CSS Modules, `apiClient` envelope, modal confirmations, localStorage project context.
7. **Ship incrementally** — Isometric ledger first; add Puro/Verra adapters without rewriting Ledger UI.

---

## 2. Current State Analysis

### 2.1 Backend — What exists today

```
┌─────────────────────────────────────────────────────────────────────┐
│  Express Backend (port 4000)                                        │
│                                                                     │
│  /api/isometric/*          Raw Isometric Certify + Registry proxy   │
│  /api/parity/*             Lifecycle FSM, mirrors, transfers        │
│                                                                     │
│  isometricApiClient.js     Full HTTP client (retry, dual headers)   │
│  isometricCertifyService   Credential storage + credit sync         │
│  issuancePoller.js         Background mirror → DB                   │
└─────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
              Isometric Registry API v0 + Certify API v0
```

#### Registry endpoints already exposed

| Method | MinRV route | Isometric endpoint | Status |
|--------|-------------|-------------------|--------|
| GET | `/api/isometric/registry/credit-balance` | `/organisations/{id}/credit_balance` | ✅ Live |
| GET | `/api/isometric/registry/credit-batches` | `/organisations/{id}/credit_batches` | ✅ Live |
| GET | `/api/isometric/registry/orders` | Supplier/org orders | ✅ Live |
| GET | `/api/isometric/registry/deliveries` | `/deliveries` | ✅ Live |
| POST | `/api/isometric/registry/deliveries` | `/deliveries` | ✅ Live |
| GET | `/api/isometric/registry/retirements` | `/retirements` | ✅ Live |
| POST | `/api/isometric/registry/retirements` | `/retirements` | ✅ Live |
| POST | `/api/parity/registry/transfers` | `/transfers` | ✅ Parity only |
| POST | `/api/parity/registry/retire-from-oldest` | `/retirements/from_oldest_credits` | ✅ Parity only |
| GET | `/api/parity/credits/*` | Local mirror reads | ✅ Mirror |
| POST | `/api/isometric/registry/sync-credits` | Sync → `isometric_credit_batches` | ✅ Sync |

#### Client methods exist but routes are missing

| Isometric endpoint | Client method | Route exposed |
|--------------------|---------------|---------------|
| `GET /transferees` | ❌ Not in client | ❌ |
| `GET /beneficiaries` | ❌ Not in client | ❌ |
| `GET /transfers` | ❌ Not in client | ❌ |
| `GET /transfers/{id}/credit_batches` | ✅ `getTransferCreditBatches` | ✅ Parity only |
| `POST /stripe/checkout` | ❌ Not in client | ❌ |
| `GET /stripe/config` | ❌ Not in client | ❌ |
| `GET /credit_batches/{id}` | ✅ `getCreditBatch` | ❌ |
| `GET /suppliers/{id}/orders` | ✅ `getSupplierOrders` | ❌ (uses org orders) |
| `GET /deliveries/{id}/credit_batches` | ✅ | ❌ (Parity partial) |

#### Database tables (credit-relevant)

| Table | Scope | Purpose |
|-------|-------|---------|
| `isometric_credentials` | Per tenant + environment | Access token, client secret, org ID, supplier ID |
| `isometric_credit_batches` | Tenant-wide | Cached Registry batches (sync endpoint) |
| `isometric_credit_batches_mirror` | Per project | Issuance poller mirror |
| `isometric_issuances_mirror` | Per project | Issuance poller mirror |
| `project_lifecycle_state` | Per project | FSM including `issued` stage + credit totals |
| `lifecycle_event_log` | Per project | Append-only credit events |
| `audit_logs` | Global | Compliance audit trail |

**Known issue:** Two separate credit batch stores (`isometric_credit_batches` vs `isometric_credit_batches_mirror`) are not unified. UI currently merges live API + mirror data in `IssuanceLedger.tsx`.

### 2.2 Frontend — What exists today

```
Sidebar (SidebarMenu.tsx — inside <Sider>)
  ┌─────────────────────────────┐
  │ Logo                        │
  │ [ DMRV | Ledger ]  ← switch │  ← workspaceMode (AppContext), partially wired
  │ ─────────────────────────── │
  │ Menu items swap by mode:    │
  │   DMRV  → isoMenuItems / defaultMenuItems
  │   Ledger → ledgerMenuItems  │  ← menu defined; /ledger page NOT yet built
  └─────────────────────────────┘

/process (step wizard) — DMRV workspace, DO NOT MODIFY
  Step 0:  CreditRegistry          → API key verification, credential save
  Steps 1-11: Certify MRV workflow → Project setup → Submission
  Step 12: IsometricRegistryHub    → MRV verification hub (NOT ledger management)
    ├── IsometricDashboard         → Read-only Registry stats (legacy)
    ├── IssuanceLedger             → Partial transfer/retire (to be superseded by /ledger)
    └── ... (verification, lifecycle, portfolio, webhooks)

/ledger?tab=<key>                  → NOT YET IMPLEMENTED (target for Ledger Management)
/carbon-data-management            → Post-login dashboard (not in sidebar)
```

#### Sidebar workspace switch (already partially implemented)

| Piece | File | Status |
|-------|------|--------|
| `workspaceMode` / `ledgerTab` state | `AppContext.tsx` | ✅ Done — persisted to `localStorage` |
| DMRV ↔ Ledger `Segmented` toggle | `SidebarMenu.tsx` (~L526–556, inside `<Sider>`) | ✅ Done |
| Collapsed icon toggle | `SidebarMenu.tsx` (~L528–543) | ✅ Done |
| Ledger sidebar menu items | `SidebarMenu.tsx` (`ledgerMenuItems`, ~L486–494) | ✅ Done |
| Route sync on pathname | `SidebarMenu.tsx` — `/ledger` → ledger mode | ✅ Done |
| DMRV `handleMenuClick` logic | `SidebarMenu.tsx` (~L289+) | ✅ Unchanged — isolated from ledger branch |
| **`/ledger` App Router page** | `src/app/ledger/page.tsx` | ❌ **Not built** |
| Ledger UI components | `src/app/ledger/*` | ❌ **Not built** |

#### Frontend API clients

| Module | Lines | Role |
|--------|-------|------|
| `Frontend/src/app/services/schema.ts` | ~175 | Core `apiClient` with JWT refresh |
| `Frontend/src/app/services/api/isometricAPI.ts` | ~970 | 80+ Isometric proxy calls |
| `Frontend/src/app/services/api/parityAPI.ts` | ~568 | Lifecycle, mirrors, transfers |

#### UI gaps vs integration guide

| Guide feature | Current UI | Gap |
|---------------|-----------|-----|
| Credit balance hero + charts | `IsometricDashboard` overview tab | No dedicated breakdown charts by project/supplier |
| Batch explorer with cursor pagination | Batches tab in dashboard | No status filter; pagination incomplete |
| Deliver credits wizard | None | Only read-only deliveries tab |
| Transfer credits (full Registry flow) | `IssuanceLedger` basic form | No transferee search; simplified payload |
| Retire credits (full Registry flow) | `IssuanceLedger` retire-from-oldest | No purpose/beneficiary selection; no warning UX |
| Buy credits (Stripe) | None | Not implemented |
| Transaction history (unified) | Split across dashboard tabs | No single activity feed with pagination |
| Token expiry admin | None | Not implemented |

### 2.3 Architectural mismatches to resolve

| Issue | Impact | Resolution |
|-------|--------|------------|
| Guide uses Next.js Server Actions | Would bypass existing Backend proxy | Route all calls through Backend |
| Guide uses global `.env` credentials | MinRV is multi-tenant | Keep per-tenant `isometric_credentials` |
| Sidebar switch wired but `/ledger` page missing | Ledger menu clicks go nowhere | Phase 0: create `/ledger` page shell |
| `AuthContext` 1hr logout vs `apiClient` refresh | Session drops mid-transaction | Unify token lifecycle in Phase 0 |
| No RBAC on credit mutations | Any authenticated user can transact | Add role guard in Phase 1 |
| Dual batch stores | Inconsistent batch lists | Unify read layer in Phase 2 |
| Single-registry ledger assumption | Blocks Puro/Verra credits | Registry adapter + selector from Phase 0 |

### 2.4 Multi-registry baseline (existing platform)

MinRV already treats **registry** as a first-class concept in DMRV — the Ledger workspace must inherit the same model.

| Registry | DMRV / Certify | Ledger (credit ops) | Credentials storage | Reference |
|----------|----------------|---------------------|---------------------|-----------|
| **Isometric** | Full Certify + Registry API v0 | ✅ Full (balance, batches, deliver, transfer, retire, Stripe) — **Phase 1–3** | `isometric_credentials` (per tenant + environment) | This plan + integration guide |
| **Puro.earth** | dMRV workflows, methodology YAML | 🔜 TBD — separate Puro registry API (not Isometric-compatible) | Env vars + future `puro_credentials` table | [puro-earth-registry-integration.md](../infrastructure/docs/puro-earth-registry-integration.md) |
| **Verra** | Methodology YAML (`Verra-VCS.yml`) | 🔜 Future — Verra registry API differs | `registryService.js` env config | Partial — no ledger client yet |

**Existing code touchpoints:**

| Concern | Location |
|---------|----------|
| Registry list in UI | `CreditRegistry.tsx` — `FALLBACK_REGISTRIES = ["Isometric", "Puro"]` |
| Per-project registry | `projects.registry` column (migration `addRegistryAndMethodology.js`) |
| Registry verification | `registryService.js` — credential keys for `puro.earth`, `isometric`, `verra` |
| localStorage context | `selectedRegistry`, `verifiedRegistry`, `registry` via `localStorage.ts` |
| Pricing by registry | `Frontend/src/app/config/carbonCreditPricing.ts` |

**Implication for Ledger:** A tenant may hold **Isometric credits** on Project A and **Puro credits** on Project B simultaneously. The Ledger overview should either show an **aggregated portfolio** or a **registry-filtered view** — never conflate quantities or batch IDs across registries.

---

## 3. Architecture Decision Record

### ADR-1: Backend proxy (not Next.js Server Actions)

**Decision:** All Isometric Registry API calls go through Express Backend at `/api/isometric/*` and `/api/parity/*`.

**Rationale:**
- Multi-tenant credential model already in PostgreSQL
- Existing retry/rate-limit logic in `isometricApiClient.js`
- Audit logging infrastructure in place
- Webhook ingestion updates lifecycle state
- Frontend already uses `apiClient` → Backend pattern

**Rejected alternative:** Next.js Route Handlers / Server Actions with `.env.local` credentials (from integration guide).

### ADR-2: Dual workspace sidebar switch — DMRV frozen, Ledger on `/ledger`

**Decision:** Add a **DMRV ↔ Ledger** switch at the top of the sidebar (`SidebarMenu.tsx`, inside `<Sider>` at ~L510). When **DMRV** is selected, the existing menu and `/process` workflow run exactly as today — **no modifications** to DMRV UI, steps, or components. When **Ledger** is selected, the sidebar shows ledger-only menu items and navigates to `/ledger?tab=<key>` where all credit management UI is implemented.

**Rationale:**
- User requirement: keep DMRV process untouched; ledger is a separate concern
- Sidebar switch provides clear mental model (MRV vs credit operations)
- `AppContext.workspaceMode` + `ledgerTab` already wired; `ledgerMenuItems` already defined
- Avoids polluting `IsometricRegistryHub` (MRV verification hub) with transaction wizards
- Deep-linkable ledger tabs via query param (`/ledger?tab=retire`)

**Implementation anchor:** `Frontend/src/app/components/SidebarMenu.tsx` — workspace toggle at L526–556, menu swap at L496–501, ledger click handler at L290–294.

**Rejected alternatives:**
- Adding credit tabs inside `IsometricRegistryHub` (mixes MRV verification with ledger ops)
- Modifying `process/page.tsx` step plan for ledger features
- Standalone `/credits/*` routes without sidebar integration
- Next.js Server Actions calling Isometric directly (see ADR-1)

**Optional later:** Quick-switch deep link from `/carbon-data-management` → `/ledger?tab=overview`.

### ADR-3: Consolidate API surface under `/api/isometric/registry/*`

**Decision:** Move transfer endpoints from `/api/parity/registry/transfers` to `/api/isometric/registry/transfers` (keep parity routes as deprecated aliases during migration).

**Rationale:** Single namespace for all Registry operations; parity layer focuses on lifecycle/mirror orchestration.

### ADR-4: Unified credit batch read service (registry-scoped)

**Decision:** Create `creditBatchService.js` that merges live Registry API + local mirrors with clear precedence rules. **All reads and writes are scoped by `registry`** — a batch list query always includes `registry=isometric|puro|verra`.

**Precedence (per registry):**
1. Live registry API (authoritative for transactions)
2. Registry-specific mirror table (e.g. `isometric_credit_batches_mirror` for Isometric sandbox)
3. Registry-specific cache table (e.g. `isometric_credit_batches`)

**Rejected:** A single flat batch table without `registry` column — would break when Puro/Verra adapters land.

### ADR-5: Multi-registry ledger via adapter pattern

**Decision:** Introduce a **registry ledger adapter** layer on the Backend and a **registry selector** in the Ledger UI. Phase 1–3 implement `IsometricLedgerAdapter` only; Puro and Verra adapters are added in Phase 5 without changing Ledger shell components.

**Rationale:**
- MinRV DMRV already supports Isometric, Puro, and Verra methodologies
- Credit APIs, batch IDs, and transaction payloads differ per registry — cannot reuse Isometric Registry API for Puro credits
- Adapter pattern keeps `/ledger` UI registry-agnostic (normalized types)
- Prevents accidental cross-registry transactions (compliance risk)

**Adapter interface (Backend):**

```javascript
// Backend/service/ledger/registryLedgerAdapter.js (concept)
export interface RegistryLedgerAdapter {
  registry: 'isometric' | 'puro' | 'verra';
  getCreditBalance(tenantId, env): Promise<NormalizedCreditBalance>;
  getCreditBatches(tenantId, env, pagination): Promise<NormalizedBatchPage>;
  createDelivery / createTransfer / createRetirement / createCheckout — where supported
  getSupportedOperations(): ('balance'|'batches'|'deliver'|'transfer'|'retire'|'buy')[];
}
```

**Frontend:** `LedgerShell` reads `?registry=` (default: active project registry or last-selected). Wizards call `/api/ledger/:registry/...` — not hardcoded `/api/isometric/...` from components.

**Phase scope:**
| Phase | Registries with ledger write ops |
|-------|----------------------------------|
| 1–3 | Isometric only |
| 5+ | Puro.earth (after dMRV + registry API mapping) |
| Future | Verra (when registry API integrated) |

**Rejected:** Building Ledger UI directly against `isometricAPI.ts` with no registry abstraction — would require a full rewrite when Puro ledger ships.

## 4. Gap Analysis

### 4.1 Backend gaps

| ID | Gap | Priority | Phase |
|----|-----|----------|-------|
| B1 | Missing `GET /transferees`, `GET /beneficiaries` proxy | P0 | 1 |
| B2 | Missing `GET /transfers` list proxy | P0 | 1 |
| B3 | Missing Stripe checkout + config proxy | P1 | 3 |
| B4 | Transfers only on `/api/parity` | P0 | 1 |
| B5 | No request validation on credit POST bodies | P0 | 1 |
| B6 | No RBAC on credit mutations | P0 | 1 |
| B7 | No audit log on credit transactions | P1 | 2 |
| B8 | Dual batch stores not unified | P1 | 2 |
| B9 | No local mirror for deliveries/retirements/orders | P2 | 4 |
| B10 | JWT decode-only (no signature verification) | P1 | 1 |
| B11 | No registry-scoped ledger API namespace | P0 | 1 |
| B12 | No `registry` column on unified batch/transaction mirrors | P1 | 4 |
| B13 | Puro/Verra ledger adapters not implemented | P2 | 5 |

### 4.2 Frontend gaps

| ID | Gap | Priority | Phase |
|----|-----|----------|-------|
| F1 | No deliver credits wizard | P0 | 2 |
| F2 | Incomplete transfer flow (no transferees) | P0 | 2 |
| F3 | Incomplete retirement flow (no purposes/beneficiary) | P0 | 2 |
| F4 | No Stripe buy credits flow | P1 | 3 |
| F5 | No unified transaction activity feed | P1 | 2 |
| F6 | Batch pagination/filter incomplete | P1 | 2 |
| F7 | No credit quantity display helpers (kg → tCO2e) | P0 | 1 |
| F8 | `/carbon-data-management` not linked from sidebar | P3 | deferred — optional quick link from Ledger overview |
| F9 | No confirmation modals for irreversible actions | P0 | 2 |
| F10 | TypeScript types incomplete vs Registry API | P1 | 1 |
| F11 | `/ledger` route + page shell not implemented | P0 | 0 |
| F12 | Sidebar switch exists but Ledger content area empty | P0 | 2 |
| F13 | No registry selector / filter in Ledger workspace | P0 | 0 |
| F14 | Ledger components hardcoded to Isometric types | P1 | 1 |

---

## 5. Target Architecture

### 5.1 Dual Workspace Navigation (DMRV ↔ Ledger)

**Requirement:** A switch control at the **top of the sidebar** (inside `<Sider>`, directly below the logo) lets users toggle between two completely separate workspaces. The DMRV workflow must remain untouched.

```
┌─────────────────────────────────────────────────────────────────────────┐
│  SidebarMenu.tsx  (<Sider> @ ~L510)                                     │
│                                                                         │
│  ┌──────────────┐                                                       │
│  │    Minrv     │  Logo                                                 │
│  └──────────────┘                                                       │
│  ┌─────────────────────────────┐                                        │
│  │  [ DMRV  |  Ledger ]        │  ← Ant Design Segmented (expanded)     │
│  │       or  ⇄ icon            │  ← Icon toggle (collapsed sidebar)     │
│  └─────────────────────────────┘                                        │
│  ─────────────────────────────                                          │
│  workspaceMode === "dmrv":                                              │
│    Process, Registry Selection, Project Setup, Carbon Accounting, …     │
│    → router.push("/process") + setCurrent(step)   [UNCHANGED]           │
│  ─────────────────────────────                                          │
│  workspaceMode === "ledger":                                              │
│    Credit Overview, Batches, Deliver, Transfer, Retire, Activity, Buy   │
│    → router.push("/ledger?tab=<key>")                                   │
│  ─────────────────────────────                                          │
│  Profile: "DMRV Platform" | "Ledger Management"                       │
└─────────────────────────────────────────────────────────────────────────┘
         │                                    │
         ▼                                    ▼
┌─────────────────────┐          ┌──────────────────────────────────────┐
│  /process           │          │  /ledger?tab=overview|batches|…      │
│  (DMRV — FROZEN)    │          │  (Ledger Management — NEW)           │
│                     │          │                                      │
│  process/page.tsx   │          │  ledger/page.tsx                     │
│  step wizard        │          │    ├── CreditOverview                │
│  IsometricRegistry  │          │    ├── CreditBatches                 │
│  Hub stays for MRV  │          │    ├── DeliverCreditsWizard          │
│  verification only  │          │    ├── TransferCreditsWizard         │
│                     │          │    ├── RetireCreditsWizard           │
│  ❌ No ledger tabs  │          │    ├── CreditActivity                │
│     added here      │          │    └── BuyCredits                    │
└─────────────────────┘          └──────────────────────────────────────┘
```

#### Implementation rules (non-negotiable)

| Rule | Detail |
|------|--------|
| **Do not modify DMRV** | No changes to `process/page.tsx` step plan, step components, `IsometricRegistryHub` tabs, or DMRV `handleMenuClick` branch |
| **Switch location** | Top of sidebar inside `<Sider>`, between logo and menu — already at `SidebarMenu.tsx` L526–556 |
| **State ownership** | `AppContext.workspaceMode` (`"dmrv"` \| `"ledger"`) + `ledgerTab` — persisted in `localStorage` |
| **Routing** | DMRV → `/process`; Ledger → `/ledger?tab=<key>` |
| **Menu isolation** | `items` prop switches between `isoMenuItems`/`defaultMenuItems` and `ledgerMenuItems` — no shared menu keys |
| **Credential gate** | Ledger pages show connection guard if Isometric not connected (reuse check from `CreditRegistry`) |
| **Registry Hub stays MRV** | Step 12 `IsometricRegistryHub` remains verification/lifecycle/portfolio — ledger ops move to `/ledger` |

#### Sidebar ledger menu items (already defined)

```typescript
// SidebarMenu.tsx — ledgerMenuItems (~L486)
const ledgerMenuItems = [
  { key: "overview",  label: "Credit Overview" },
  { key: "batches",   label: "Credit Batches" },
  { key: "deliver",   label: "Deliver Credits" },
  { key: "transfer",  label: "Transfer Credits" },
  { key: "retire",    label: "Retire Credits" },
  { key: "activity",  label: "Activity" },
  { key: "buy",       label: "Buy Credits" },
];
```

#### Workspace switch handler (already defined)

```typescript
// SidebarMenu.tsx — handleWorkspaceModeChange (~L124)
const handleWorkspaceModeChange = (mode: "dmrv" | "ledger") => {
  setWorkspaceMode(mode);
  if (mode === "ledger") {
    router.push(`/ledger?tab=${ledgerTab || "overview"}`);
  } else {
    router.push("/process");  // restores DMRV — does not reset step index
  }
};
```

#### `/ledger` page shell (to implement)

```typescript
// Frontend/src/app/ledger/page.tsx
"use client";
export default function LedgerPage() {
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab") || "overview";
  // Render tab → component map; sync ledgerTab to AppContext
  return <LedgerShell activeTab={tab} />;
}
```

---

```
┌──────────────────────────────────────────────────────────────────────────┐
│  Frontend (Next.js 15)                                                   │
│  SidebarMenu: [ DMRV | Ledger ] switch                                   │
│  /ledger?tab=*&registry=*  + RegistrySelector (isometric|puro|verra|all) │
│  ledgerAPI.ts → /api/ledger/:registry/*                                  │
│  /process (DMRV — FROZEN)                                                │
└──────────────────────────────┬───────────────────────────────────────────┘
                               │ JWT
                               ▼
┌──────────────────────────────────────────────────────────────────────────┐
│  Backend: /api/ledger/:registry/* → registryLedgerRouter → adapters      │
│           Isometric (Phase 1–3) | Puro (Phase 5) | Verra (future)        │
└──────────────────────────────┬───────────────────────────────────────────┘
                               ▼
          Isometric Registry API | Puro API | Verra API
```

### Data flow for a credit retirement (Isometric — Phase 2)

```
User fills RetireCreditsWizard (registry=isometric)
  → POST /api/ledger/isometric/retirements
    → IsometricLedgerAdapter → isometricApiClient.createRetirement()
    → creditValidation (batches must all be registry=isometric)
    → auditLogger.log(..., { registry: 'isometric' })
  ← certificate URL → refresh balance for active registry
```

### 5.2 Multi-Registry Credit Model

Tenants may hold credits issued under **different registries** (e.g. Isometric removal credits on one project, Puro GSC credits on another). The Ledger workspace must reflect this without breaking the DMRV per-registry workflows.

#### Registry capability matrix

| Operation | Isometric | Puro.earth | Verra |
|-----------|:---------:|:----------:|:-----:|
| View balance | ✅ Phase 2 | 🔜 Phase 5 | 🔜 Future |
| List batches | ✅ Phase 2 | 🔜 Phase 5 | 🔜 Future |
| Deliver to buyer | ✅ Phase 2 | 🔜 TBD | ❌ |
| Transfer | ✅ Phase 2 | 🔜 TBD | ❌ |
| Retire | ✅ Phase 2 | 🔜 TBD | ❌ |
| Buy (Stripe) | ✅ Phase 3 | ❌ | ❌ |
| Unit convention | `credit_kgs` (kg integer) | TBD (Puro API) | TBD |

#### UI: registry context in Ledger workspace

```
/ledger?tab=overview&registry=isometric     ← single registry view
/ledger?tab=batches&registry=puro          ← Puro batches (Phase 5)
/ledger?tab=overview&registry=all         ← aggregated portfolio (optional)
```

**Registry selector placement:** Top of `LedgerShell` content area (below main app header, above tab content) — **not** in the DMRV sidebar menu.

```
┌─────────────────────────────────────────────────────────────┐
│  Ledger Management                                          │
│  Registry: [ All connected ▼ ]  Isometric · Puro · Verra   │
│            ─────────────────────────────────────────────    │
│  (tab content: overview / batches / deliver / …)            │
└─────────────────────────────────────────────────────────────┘
```

**Default registry resolution order:**
1. URL query `?registry=`
2. `AppContext.ledgerRegistry` (persisted `localStorage.ledgerRegistry`)
3. Active project's `projects.registry` / `localStorage.selectedRegistry`
4. First connected registry with credentials
5. Fallback: `isometric` if connected; else empty state prompting registry setup in DMRV Step 0

#### Normalized credit types (registry-agnostic UI)

All Ledger components consume **normalized** shapes — adapters map registry-specific API responses:

```typescript
// Frontend/src/app/ledger/types/normalizedCredit.ts
export type RegistryCode = 'isometric' | 'puro' | 'verra';

export interface NormalizedCreditQuantity {
  registry: RegistryCode;
  creditKgs: number;           // canonical storage unit where applicable
  displayTonnes: number;       // creditKgs / 1000 for Isometric
  displayLabel: string;        // e.g. "125.632 tCO₂e"
}

export interface NormalizedCreditBatch {
  registry: RegistryCode;
  id: string;                  // ctb_* (Isometric), Puro-specific ID, etc.
  status: 'ACTIVE' | 'SPLIT' | 'RETIRED' | 'DELIVERED' | string;
  creditKgs: number;
  projectId?: string;          // local MinRV project_id
  projectName?: string;
  registryProjectId?: string;  // prj_* etc.
  vintage?: string;
  methodology?: string;
}

export interface NormalizedCreditBalance {
  registry: RegistryCode;
  activeTotal: NormalizedCreditQuantity;
  retiredTotal: NormalizedCreditQuantity;
  byProject?: { projectId: string; active: NormalizedCreditQuantity }[];
}
```

#### Backend routing (registry-scoped)

```
/api/ledger/:registry/balance          → adapter.getCreditBalance()
/api/ledger/:registry/batches          → adapter.getCreditBatches()
/api/ledger/:registry/deliveries         → adapter.createDelivery()  (if supported)
/api/ledger/:registry/transfers          → …
/api/ledger/:registry/retirements        → …
/api/ledger/:registry/stripe/checkout    → … (Isometric only)
/api/ledger/summary                      → aggregate across connected registries
```

Phase 1 may implement `/api/ledger/isometric/*` as thin wrappers over existing `/api/isometric/registry/*` — the namespace matters for future Puro/Verra routes.

#### Cross-registry rules (hard constraints)

| Rule | Enforcement |
|------|-------------|
| **No mixed-registry transactions** | A delivery/transfer/retirement payload must contain batches from **one registry only** — validate in `creditValidation.js` |
| **No cross-registry balance aggregation in forms** | `BatchSelector` receives batches pre-filtered by active `registry` |
| **Separate credentials per registry** | Isometric → `isometric_credentials`; Puro → future `puro_credentials` |
| **Registry badge on every batch/transaction row** | UI shows Tag: `Isometric` / `Puro` / `Verra` |
| **Aggregated overview is read-only** | `registry=all` shows sum cards + breakdown chart — actions require picking a single registry |

#### Aggregated portfolio view (`registry=all`)

When multiple registries are connected, **Credit Overview** shows:

- Total active credits **per registry** (separate cards — do not sum unlike units without explicit conversion policy)
- Breakdown table: Registry | Active (tCO2e) | Retired | Last sync | Connection status
- Click a registry card → sets `?registry=isometric` and filters all tabs
- Registries without ledger support show "DMRV only — ledger coming soon" with link to DMRV workspace

#### Phase 5 — Puro / Verra ledger extension (future)

Not in scope for Phase 1–3, but architecture must not block it:

1. Implement `PuroLedgerAdapter` per [puro-earth-registry-integration.md](../infrastructure/docs/puro-earth-registry-integration.md)
2. Add `puro_credentials` table (mirror `isometric_credentials` shape)
3. Add `registry` column to any new unified mirror tables
4. Enable Puro in registry selector when adapter reports `getSupportedOperations().length > 0`
5. Hide unsupported wizard tabs per registry (e.g. no Stripe for Puro)

---

## 6. Implementation Phases

### Phase 0 — Foundation & Hygiene (1–2 days)

**Goal:** Fix inconsistencies before adding features.

| Task | Files | Details |
|------|-------|---------|
| 0.1 Unify token lifecycle | `AuthContext.tsx`, `schema.ts` | Remove hard 1hr logout; rely on `apiClient` refresh; logout only on refresh failure |
| 0.2 Add credit utility module | `Frontend/src/app/utils/creditUnits.ts` | `kgToTonnes()`, `tonnesToKg()`, `formatCredits()`, `parseCreditQuantity()` |
| 0.3 Expand TypeScript types | `Frontend/src/app/services/api/isometricTypes.ts` | Extract types from guide Section 4; align batch status enum to uppercase |
| 0.4 Create `/ledger` page shell | `Frontend/src/app/ledger/page.tsx`, `LedgerShell.tsx` | Read `?tab=` + `?registry=` query; render placeholder per tab |
| 0.5 Add registry selector + context | `RegistrySelector.tsx`, `AppContext.ledgerRegistry` | Dropdown: connected registries + "All"; persist selection; default from project |
| 0.6 Add normalized credit types | `Frontend/src/app/ledger/types/normalizedCredit.ts` | Registry-agnostic batch/balance shapes (see §5.2) |
| 0.7 Verify sidebar switch (no DMRV changes) | `SidebarMenu.tsx` | Confirm DMRV ↔ Ledger toggle works; **do not alter** DMRV menu |
| 0.8 Sidebar CSS for mode switch | `SideBarMenu.css` | Style `.sidebar-mode-switch`, `.sidebar-mode-segmented` |
| 0.9 Document env vars | `Backend/.env.example` | Add `ISOMETRIC_*`, `PURO_*`, `ENABLE_ISSUANCE_POLLER` |

**Acceptance criteria:**
- Token refresh works across 2+ hour session
- `/ledger?tab=overview&registry=isometric` renders shell with registry selector
- Switching registry updates URL and persists to `localStorage.ledgerRegistry`
- DMRV `/process` behavior unchanged

---

### Phase 1 — Backend Registry API Completion (3–4 days)

**Goal:** Complete Backend proxy for Isometric Registry endpoints **and** introduce registry-scoped ledger routing (`/api/ledger/:registry/*`) so Puro/Verra adapters can plug in later without URL changes.

#### 1.0 Registry ledger router (multi-registry foundation)

Create `Backend/routes/ledgerRoutes.js` + `Backend/service/ledger/isometricLedgerAdapter.js`:

```javascript
// GET /api/ledger/isometric/balance → IsometricLedgerAdapter.getCreditBalance()
// GET /api/ledger/summary → aggregate balances from all connected registries
const adapters = { isometric: isometricLedgerAdapter /* puro: … Phase 5 */ };

router.get('/:registry/balance', authMiddleware, (req, res) => {
  const adapter = adapters[req.params.registry];
  if (!adapter) return res.status(404).json({ success: false, message: 'Registry not supported' });
  // …
});
```

Keep existing `/api/isometric/registry/*` routes as-is during migration; Ledger frontend calls `/api/ledger/isometric/*` exclusively.

#### 1.1 Extend `isometricApiClient.js`

Add methods:

```javascript
// New methods to add
async getTransferees(params = {}, options = {}) {
  return this._get(`${this.registryBase}/transferees`, params, options);
}
async getBeneficiaries(params = {}, options = {}) {
  return this._get(`${this.registryBase}/beneficiaries`, params, options);
}
async getTransfers(params = {}, options = {}) {
  return this._get(`${this.registryBase}/transfers`, params, options);
}
async getStripeConfig(options = {}) {
  return this._get(`${this.registryBase}/stripe/config`, {}, options);
}
async createStripeCheckout(body, options = {}) {
  return this._post(`${this.registryBase}/stripe/checkout`, body, options);
}
```

#### 1.2 Add routes to `isometricRoutes.js`

```
GET  /registry/transferees
GET  /registry/beneficiaries
GET  /registry/transfers
GET  /registry/transfers/:transferId
GET  /registry/transfers/:transferId/credit-batches
POST /registry/transfers                          ← migrate from parity
GET  /registry/credit-batches/:batchId
GET  /registry/deliveries/:deliveryId/credit-batches
GET  /registry/retirements/:retirementId/credit-batches
GET  /registry/stripe/config
POST /registry/stripe/checkout
```

Wire handlers in `isometricController.js` following existing pattern:

```javascript
const getTransferees = async (req, res) => {
  try {
    await ensureCreds(req);
    const data = await isometricClient.getTransferees(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get transferees error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, detail: error.body });
  }
};
```

#### 1.3 Request validation middleware

Create `Backend/middleware/creditValidation.js`:

```javascript
// Validate credit_batch_quantities array
// - credit_batch_id: required string matching ctb_* pattern
// - credit_quantity_kg: required positive integer
// Validate retirement_purposes: non-empty array from allowed enum
// Validate notes: max 256 chars
// Validate order_id for deliveries: required ord_* pattern
```

Use `express-validator` (already in package.json, currently unused):

```javascript
import { body, validationResult } from 'express-validator';

export const validateRetirement = [
  body('credit_batch_quantities').isArray({ min: 1 }),
  body('credit_batch_quantities.*.credit_batch_id').isString().notEmpty(),
  body('credit_batch_quantities.*.credit_quantity_kg').isInt({ min: 1 }),
  body('retirement_purposes').isArray({ min: 1 }),
  body('notes').optional().isString().isLength({ max: 256 }),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(422).json({ success: false, errors: errors.array() });
    next();
  },
];
```

Apply to: `POST /registry/deliveries`, `/registry/transfers`, `/registry/retirements`, `/registry/stripe/checkout`.

**Multi-registry validation:** Reject payloads where `credit_batch_quantities` reference batches from a different registry than the route param (`req.params.registry`).

#### 1.4 Role-based authorization

Create `Backend/middleware/creditRoleGuard.js`:

```javascript
const CREDIT_WRITE_ROLES = ['SuperAdmin', 'TenantAdmin', 'ProjectManager'];

export default function creditRoleGuard(req, res, next) {
  const roles = req.roles || [];
  if (!roles.some(r => CREDIT_WRITE_ROLES.includes(r))) {
    return res.status(403).json({
      success: false,
      message: 'Insufficient permissions for credit transactions',
      code: 'CREDIT_FORBIDDEN',
    });
  }
  next();
}
```

Apply to all POST routes under `/registry/`.

#### 1.5 Frontend API additions

Create `Frontend/src/app/services/api/ledgerAPI.ts` (registry-scoped — preferred for all Ledger UI):

```typescript
export const getLedgerBalance = (registry: RegistryCode) =>
  apiClient(`ledger/${registry}/balance`, { method: 'GET' });

export const getLedgerSummary = () =>
  apiClient('ledger/summary', { method: 'GET' });  // all connected registries

export const getLedgerCreditBatches = (registry: RegistryCode, params?: Record<string, string>) => ...
export const createLedgerTransfer = (registry: RegistryCode, body: CreateTransferPayload) => ...
// … deliver, retire, stripe checkout
```

Extend `isometricAPI.ts` only for DMRV/Registry Hub legacy paths — new Ledger components use `ledgerAPI.ts`.

**Acceptance criteria:**
- All new endpoints return `{ success, data }` envelope
- 422 validation errors include field-level detail
- Viewer role gets 403 on POST
- Sandbox credentials work end-to-end

---

### Phase 2 — Ledger Management UI (5–7 days)

**Goal:** Build production-ready transaction wizards on the **`/ledger` route**, driven by sidebar ledger menu items. **Do not modify** `/process`, `IsometricRegistryHub`, or any DMRV step components.

#### 2.1 New component structure (under `/ledger`, not `/process`)

```
Frontend/src/app/ledger/
  page.tsx                     # Reads ?tab= and ?registry=
  LedgerShell.tsx              # RegistrySelector + tab router + connection guard
  components/
    RegistrySelector.tsx       # isometric | puro | verra | all
    RegistryBadge.tsx          # Tag on batches/transactions
  types/
    normalizedCredit.ts        # Registry-agnostic types (§5.2)
  CreditOverview.tsx           # Single-registry OR aggregated (registry=all)
  CreditBatches.tsx            # Filtered by active registry
  ...
```

**Registry-aware wizard behavior:**
- `BatchSelector` only loads batches for `activeRegistry`
- Deliver/Transfer/Retire/Buy tabs **hidden or disabled** when selected registry does not support that operation (see capability matrix §5.2)
- Puro selected (Phase 5 preview): show "Ledger operations for Puro — coming soon" empty state

#### 2.2 Wire sidebar menu → `/ledger` tabs (no Registry Hub changes)

The sidebar already defines `ledgerMenuItems` and routes clicks to `/ledger?tab=<key>`. Preserve active registry in navigation:

```typescript
router.push(`/ledger?tab=${key}&registry=${ledgerRegistry || 'isometric'}`);
```

| Sidebar key | URL | Component |
|-------------|-----|-----------|
| `overview` | `/ledger?tab=overview` | `CreditOverview` |
| `batches` | `/ledger?tab=batches` | `CreditBatches` |
| `deliver` | `/ledger?tab=deliver` | `DeliverCreditsWizard` |
| `transfer` | `/ledger?tab=transfer` | `TransferCreditsWizard` |
| `retire` | `/ledger?tab=retire` | `RetireCreditsWizard` |
| `activity` | `/ledger?tab=activity` | `CreditActivity` |
| `buy` | `/ledger?tab=buy` | `BuyCredits` (Phase 3) |

**`LedgerShell.tsx` tab map:**

```typescript
const LEDGER_TABS: Record<string, React.ComponentType> = {
  overview: CreditOverview,
  batches: CreditBatches,
  deliver: DeliverCreditsWizard,
  transfer: TransferCreditsWizard,
  retire: RetireCreditsWizard,
  activity: CreditActivity,
  buy: BuyCredits,
};
```

**Explicitly out of scope for Phase 2:**
- `IsometricRegistryHub.tsx` — no new tabs added
- `process/page.tsx` — no step plan changes
- `IsometricDashboard.tsx` — leave as-is (legacy read-only inside MRV hub)
- `IssuanceLedger.tsx` — deprecate after `/ledger` wizards ship (Phase 2.9 cleanup)

#### 2.2.1 Sidebar integration checklist

- [ ] Switch at top of `<Sider>` toggles menu without remounting sidebar
- [ ] Collapsed sidebar shows icon-only toggle with Tooltip
- [ ] Profile subtitle shows "Ledger Management" when `workspaceMode === "ledger"`
- [ ] Browser back/forward syncs workspace mode via pathname effect (~L112–122)
- [ ] DMRV menu click handler (`handleMenuClick` L289+) remains unmodified

#### 2.3 Shared `BatchSelector` component

Critical reusable component for all transaction wizards:

```typescript
interface BatchSelectorProps {
  registry: RegistryCode;                // active registry — all batches must match
  batches: NormalizedCreditBatch[];      // pre-filtered ACTIVE only, same registry
  selections: BatchSelection[];
  onChange: (selections: BatchSelection[]) => void;
  maxTotalKg?: number;
}
```

#### 2.4 Deliver Credits Wizard

**Steps:**
1. **Select Order** — fetch `getIsometricOrders()`, filter open orders, dropdown
2. **Select Batches** — `useActiveBatches()` hook, `BatchSelector`
3. **Confirm** — `TransactionConfirmModal` showing order ID, total tCO2e, batch breakdown

**Submit payload:**
```json
{
  "order_id": "ord_xxxx",
  "notes": "Delivery for Q2 2025",
  "credit_batch_quantities": [
    { "credit_batch_id": "ctb_xxxx", "credit_quantity_kg": 5000 }
  ]
}
```

**On success:** Show delivery ID + certificate URL (`CertificateLink` component).

#### 2.5 Transfer Credits Wizard

**Steps:**
1. **Select Recipient** — searchable Select from `getIsometricTransferees()`
2. **Select Batches** — `BatchSelector` (same supplier validation)
3. **Confirm** — warning: "This action is irreversible"

**Submit payload:**
```json
{
  "from_organisation_id": "<from isometric_credentials>",
  "to_organisation_id": "org_recipient_xxxx",
  "supplier_id": "<from isometric_credentials>",
  "notes": "...",
  "credit_batch_quantities": [...]
}
```

Note: `from_organisation_id` and `supplier_id` should be injected by Backend from tenant credentials, not sent from frontend.

#### 2.6 Retire Credits Wizard

**Steps:**
1. **Purpose & Beneficiary** — multi-select purposes (checkbox group), beneficiary dropdown (self + `getIsometricBeneficiaries()`)
2. **Select Batches** — `BatchSelector`
3. **Confirm** — red `Alert` banner: "Retirement is permanent and cannot be undone"

**Submit payload:**
```json
{
  "owner_organisation_id": "<backend-injected>",
  "beneficiary_organisation_id": "org_xxxx",
  "supplier_id": "<backend-injected>",
  "retirement_purposes": ["corporate_targets"],
  "notes": "Annual net-zero claim 2025",
  "credit_batch_quantities": [...]
}
```

#### 2.7 Credit Activity feed

Unified paginated table combining:
- Retirements (`getIsometricRetirements`)
- Transfers (`getIsometricTransfers`)
- Deliveries (`getIsometricDeliveries`)

Columns: Type (tag), ID, Date, Amount (tCO2e), Counterparty, Certificate link.

Use cursor pagination: track `end_cursor` from `page_info`, pass as `after` query param.

#### 2.8 Credit Overview

- `CreditBalanceHero` — active + retired totals from `getIsometricCreditBalance()`
- `CreditBreakdownChart` — toggle project/supplier breakdown
- Quick action cards → navigate to `/ledger?tab=deliver|transfer|retire` via `router.push`
- Last 5 items from `CreditActivity`

#### 2.9 Post-launch cleanup (optional, after `/ledger` stable)

- Add deprecation notice on `IssuanceLedger` inside Registry Hub pointing users to Ledger workspace
- Do **not** remove Registry Hub tabs until users confirm migration

**Acceptance criteria:**
- All ledger features accessible only via sidebar **Ledger** mode + `/ledger` route
- Switching to **DMRV** shows original menu; `/process` behavior identical to pre-implementation
- All wizards validate kg ≤ batch available before submit
- Confirmation modal on every mutation
- Certificate URLs open in new tab
- 422 errors show inline field messages
- Submit button disabled after first click (prevent double-submit)
- Batch list refreshed before each wizard opens

---

### Phase 3 — Stripe Purchase Flow (2–3 days)

**Goal:** Enable credit purchases for buyer organisations.

#### 3.1 Backend

- `GET /api/isometric/registry/stripe/config` — check if Stripe Connect is enabled (404 → show contact Isometric message)
- `POST /api/isometric/registry/stripe/checkout` — proxy with server-injected URLs:

```javascript
const successUrl = `${process.env.FRONTEND_URL}/ledger?tab=buy-success`;
const cancelUrl = `${process.env.FRONTEND_URL}/ledger?tab=buy-cancel`;
```

Backend injects `isometric_terms_and_conditions_accepted: true` only after frontend confirms both checkboxes.

#### 3.2 Frontend — `BuyCredits.tsx` (on `/ledger?tab=buy`)

- Quantity input in tonnes (convert: `tonnes * 1000 = quantity_kg`)
- Frequency selector: one_time | monthly | yearly
- Two T&C checkboxes (Isometric + supplier)
- Submit → receive `{ url }` → `window.location.href = url`
- Success/cancel handling via `/ledger?tab=buy-success` and `/ledger?tab=buy-cancel`

**Acceptance criteria:**
- 404 on stripe/config shows helpful empty state
- Test card 4242 4242 4242 4242 works in sandbox
- Success page shows confirmation message

---

### Phase 4 — Data Layer Hardening (3–4 days)

**Goal:** Unify batch data, add transaction mirrors, improve observability.

#### 4.1 Create `creditBatchService.js` (registry-scoped)

```javascript
export async function getActiveBatchesForTenant(tenantId, registry, environment, { projectId } = {}) {
  const adapter = getLedgerAdapter(registry);  // isometric | puro | verra
  // 1. Resolve registry-specific credentials
  // 2. Fetch live from registry API via adapter
  // 3. Merge registry-specific mirror if sandbox + empty live response
  // 4. Filter status === 'ACTIVE'
  // 5. Tag every batch with { registry }
  return { batches, source: 'live' | 'mirror' | 'merged', registry };
}
```

#### 4.2 Create `creditTransactionService.js`

Orchestration layer for mutations:
- Inject org/supplier IDs from credentials
- Call `isometricApiClient`
- Write to `audit_logs`
- Emit lifecycle event if project mapping exists
- Trigger credit batch re-sync

#### 4.3 Optional mirror tables (include `registry` column)

```sql
-- Prefer unified shape for cross-registry reporting (Phase 4+)
CREATE TABLE IF NOT EXISTS ledger_credit_batches_mirror (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  registry TEXT NOT NULL,          -- 'isometric' | 'puro' | 'verra'
  local_project_id UUID,
  external_batch_id TEXT NOT NULL,
  status TEXT,
  credit_kgs BIGINT,
  raw JSONB,
  synced_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(tenant_id, registry, external_batch_id)
);

-- Keep existing isometric_* tables; backfill registry='isometric' on read
```

Populate via:
- Webhook handlers (`certifyWebhookController.js` already handles these events)
- Post-mutation upsert in `creditTransactionService`

#### 4.4 Token expiry monitoring

Add to `isometric_credentials`:
```sql
ALTER TABLE isometric_credentials ADD COLUMN IF NOT EXISTS token_generated_at TIMESTAMPTZ;
```

Admin UI widget in Ledger workspace (e.g. `/ledger?tab=settings` or overview footer) showing: "Registry token expires: [date]" (generated_at + 1 year).

**Acceptance criteria:**
- Batch lists consistent between IssuanceLedger and new CreditBatches
- Audit log entries for every credit mutation
- Webhook events update activity feed within 30s (SSE)

---

### Phase 5 — Multi-Registry Ledger Extension (future)

**Goal:** Add Puro.earth (and eventually Verra) ledger adapters without changing Ledger shell UI or DMRV workflow.

| Task | Details |
|------|---------|
| 5.1 `PuroLedgerAdapter` | Implement per [puro-earth-registry-integration.md](../infrastructure/docs/puro-earth-registry-integration.md) |
| 5.2 `puro_credentials` table | Mirror `isometric_credentials` schema with Puro-specific fields |
| 5.3 Map Puro batch/balance types | → `NormalizedCreditBatch` / `NormalizedCreditBalance` |
| 5.4 Enable in `RegistrySelector` | Show Puro when credentials connected + adapter reports ops |
| 5.5 Capability-gated tabs | Hide Deliver/Stripe for registries that don't support them |
| 5.6 Aggregated `/ledger/summary` | Include Puro row when connected |

**Out of scope until Puro registry API spec confirmed:** cross-registry retirement, unified Stripe checkout, unit conversion between registries.

---

## 7. Backend Specification

### 7.1 Controller enrichment pattern

All new handlers follow this template:

```javascript
const createX = async (req, res) => {
  try {
    await ensureCreds(req);
    const tenantId = req.tenantId || 'default';
    const creds = await isometricCertifyService.getCredentials(tenantId, req.query.environment || 'sandbox');

    // Inject org/supplier IDs server-side — never trust client
    const payload = {
      ...req.body,
      owner_organisation_id: creds.organisation_id,
      supplier_id: creds.supplier_id,
    };

    const data = await isometricClient.createX(payload);
    await auditLogger.log(req, 'credit.x.created', { transactionId: data.id, tenantId });
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`createX: ${error.message}`);
    res.status(error.status || 500).json({
      success: false,
      message: error.message,
      detail: error.body,
    });
  }
};
```

### 7.2 Credential resolution flow

```
Request arrives with JWT
  → authMiddleware sets req.tenantId from user_tenants
  → ensureCreds(req) in isometricRoutes middleware:
      isometricCertifyService.resolveAndApplyCredentials(tenantId, environment)
        → reads isometric_credentials table
        → sets isometricApiClient default headers
  → handler calls isometricClient.*
```

Environment selection: `req.query.environment` or `req.body.environment` or default `'sandbox'`. Frontend passes `localStorage.isometricEnvironment`.

### 7.3 Rate limiting

Existing `isometricApiClient.js` handles 429 with exponential backoff. Additionally:
- Apply Express rate limit on credit POST routes: 10 req/min per tenant
- Log rate limit hits to audit trail

---

## 8. Frontend Specification

### 8.0 Dual workspace navigation

| Concern | DMRV workspace | Ledger workspace |
|---------|----------------|------------------|
| Sidebar switch value | `workspaceMode === "dmrv"` | `workspaceMode === "ledger"` |
| Route | `/process` | `/ledger?tab=<key>&registry=<code\|all>` |
| Menu source | `isoMenuItems` / `defaultMenuItems` | `ledgerMenuItems` |
| State in AppContext | `current` (step index) | `ledgerTab` + `ledgerRegistry` |
| Registry filter | `localStorage.selectedRegistry` (DMRV only) | `RegistrySelector` + URL `?registry=` |
| Main content | `process/page.tsx` step wizard | `ledger/page.tsx` → `LedgerShell` |
| **Modification policy** | **Frozen** — no ledger changes | **All new credit UI here** |

**Switch UX requirements:**
- Placed at top of sidebar inside `<Sider>`, below logo (`SidebarMenu.tsx` L526–556)
- Expanded: Ant Design `Segmented` with labels "DMRV" and "Ledger"
- Collapsed: single icon button with Tooltip ("Switch to Ledger" / "Switch to DMRV")
- Persist mode in `localStorage.workspaceMode` (via `AppContext`)
- Profile subtitle reflects active workspace

### 8.1 State management for credit features

| State | Storage | Rationale |
|-------|---------|-----------|
| Workspace mode | `AppContext` + `localStorage.workspaceMode` | Survives refresh |
| Active ledger tab | `AppContext.ledgerTab` + URL `?tab=` | URL is source of truth |
| Active ledger registry | `AppContext.ledgerRegistry` + URL `?registry=` | Separate from DMRV `selectedRegistry` |
| Connected registries list | Fetched from Backend `/api/ledger/connected` | Drives RegistrySelector options |
| Selected project/registry (DMRV) | localStorage | Ledger may default from this but maintains own selection |
| Credit balance (cached) | Component state + refetch on mount | Live data, no stale cache |
| Wizard form state | Component state | Ephemeral, reset on success |
| Active batches | Hook with refetch on mount | Must be fresh before transactions |

**Do not** persist credit transaction form state to localStorage.
**Do not** store ledger wizard state in `AppContext.current` (DMRV step index).

### 8.2 Hooks

```typescript
// useCreditBalance.ts — registry-aware
export function useCreditBalance(registry: RegistryCode | 'all') {
  const refresh = useCallback(async () => {
    const res = registry === 'all'
      ? await getLedgerSummary()
      : await getLedgerBalance(registry);
    // …
  }, [registry]);
  return { balance, loading, error, refresh };
}
```

### 8.3 Credit unit helpers

```typescript
// Frontend/src/app/utils/creditUnits.ts
export const KG_PER_CREDIT = 1000;

export function kgToTonnes(kg: number): number {
  return kg / KG_PER_CREDIT;
}

export function tonnesToKg(tonnes: number): number {
  return Math.round(tonnes * KG_PER_CREDIT);
}

export function formatCredits(kg: number, decimals = 3): string {
  return `${kgToTonnes(kg).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })} tCO₂e`;
}

export function parseCreditQuantity(q: { credit_kgs?: number; credits?: number }): number {
  if (q.credit_kgs != null) return q.credit_kgs;
  if (q.credits != null) return tonnesToKg(q.credits);
  return 0;
}
```

### 8.4 Connection guard

All credit components must check Isometric connection before rendering:

```typescript
const { connected, loading } = useIsometricConnection(); // wraps getIsometricConnectionStatus

if (!connected) {
  return (
    <Alert
      type="warning"
      message="Isometric not connected"
      description="Complete Registry setup in Step 0 to manage credits."
      action={<Button onClick={() => setStep(0)}>Go to Registry Setup</Button>}
    />
  );
}
```

---

## 9. Database & Sync Strategy

### 9.1 Batch data unification (per registry)

```
┌─────────────────────┐     ┌──────────────────────────┐
│ Live Registry API   │     │ registry-specific mirror │
│ (per adapter)       │     │ (isometric_*, puro_*, …) │
└─────────┬───────────┘     └────────────┬─────────────┘
          │         registry param        │
          └──────────┬───────────────────┘
                     ▼
     creditBatchService.getActiveBatches(tenantId, registry, …)
                     │
                     ▼
     NormalizedCreditBatch[]  →  BatchSelector (single registry)
```

**Rule:** Never merge Isometric and Puro batches into one array for transaction forms. Aggregated views (`registry=all`) are display-only.

**Sync triggers:**
- Manual: "Refresh" button in UI
- Automatic: Post-mutation in `creditTransactionService`
- Background: `issuancePoller.js` (existing, every `ISSUANCE_POLL_INTERVAL_MS`)
- Webhook: `issuance.created`, `delivery.created`, etc.

### 9.2 Lifecycle integration

When credits are issued (via poller or webhook):
```
issuancePoller detects new issuance
  → upsert isometric_issuances_mirror
  → upsert isometric_credit_batches_mirror
  → lifecycleService.advanceTo('issued')
  → lifecycle_event_log: { type: 'credit.issued', credits_kg: N }
  → SSE broadcast to CreditLifecycleTracker
```

Credit mutations (deliver/transfer/retire) should append to `lifecycle_event_log` when a project mapping exists for the batches involved.

---

## 10. Security & Authorization

### 10.1 Credential security

| Rule | Implementation |
|------|----------------|
| Never expose secrets to browser | Per-registry credential tables (`isometric_credentials`, future `puro_credentials`) |
| Never log tokens | Redact in Winston logger |
| Rotate before expiry | Per-registry token monitoring in Ledger overview |
| Sandbox vs production isolation | Separate rows per `(tenant_id, registry, environment)` |
| Registry isolation in mutations | Backend validates route `:registry` matches batch origin |
| Encrypt at rest | Consider pgcrypto for `access_token`, `client_secret` (future) |

### 10.2 Role matrix

| Action | SuperAdmin | TenantAdmin | ProjectManager | Analyst | Viewer |
|--------|:----------:|:-----------:|:--------------:|:-------:|:------:|
| View balance/batches | ✅ | ✅ | ✅ | ✅ | ✅ |
| Deliver credits | ✅ | ✅ | ✅ | ❌ | ❌ |
| Transfer credits | ✅ | ✅ | ✅ | ❌ | ❌ |
| Retire credits | ✅ | ✅ | ✅ | ❌ | ❌ |
| Buy credits (Stripe) | ✅ | ✅ | ❌ | ❌ | ❌ |
| Manage credentials | ✅ | ✅ | ❌ | ❌ | ❌ |

Implement via `creditRoleGuard` (Backend) and `ProtectedRoute allowedRoles` (Frontend).

### 10.3 JWT verification (recommended)

Upgrade `authMiddleware.js` to verify Cognito JWT signature via JWKS (`jwks-rsa` already in dependencies):

```javascript
import jwt from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';

const client = jwksClient({
  jwksUri: `https://cognito-idp.${region}.amazonaws.com/${poolId}/.well-known/jwks.json`,
});
```

This is independent of credit features but should ship in Phase 1.

---

### 8.5 Registry selector & connection guard

```typescript
// LedgerShell — gate by registry connection, not just Isometric
const connectedRegistries = useConnectedRegistries(); // from /api/ledger/connected

if (activeRegistry !== 'all' && !connectedRegistries.includes(activeRegistry)) {
  return (
    <Alert
      type="info"
      message={`${registryLabel(activeRegistry)} not connected`}
      description="Connect this registry in DMRV → Registry Selection (Step 0). DMRV setup is unchanged."
      action={<Button onClick={() => router.push('/process')}>Go to DMRV Setup</Button>}
    />
  );
}
```

**Do not** require users to re-enter credentials inside Ledger — reuse credentials saved during DMRV registry selection (`CreditRegistry.tsx`).

---

## 11. API Mapping Reference

### 11.1 Ledger API (preferred for `/ledger` UI)

| Operation | Backend route | Frontend (`ledgerAPI.ts`) | Registry | Phase |
|-----------|---------------|---------------------------|----------|-------|
| Aggregated summary | `GET /api/ledger/summary` | `getLedgerSummary()` | all | 1 |
| Credit balance | `GET /api/ledger/:registry/balance` | `getLedgerBalance(registry)` | per registry | 1 |
| Credit batches | `GET /api/ledger/:registry/batches` | `getLedgerCreditBatches(registry)` | per registry | 1 |
| Connected registries | `GET /api/ledger/connected` | `getConnectedRegistries()` | — | 1 |
| Create delivery | `POST /api/ledger/:registry/deliveries` | `createLedgerDelivery(registry, body)` | isometric | 1 |
| Create transfer | `POST /api/ledger/:registry/transfers` | `createLedgerTransfer(registry, body)` | isometric | 1 |
| Create retirement | `POST /api/ledger/:registry/retirements` | `createLedgerRetirement(registry, body)` | isometric | 1 |
| Stripe checkout | `POST /api/ledger/isometric/stripe/checkout` | `createLedgerCheckout(body)` | isometric only | 3 |

### 11.2 Isometric Registry API (adapter implementation detail)

Maps 1:1 inside `IsometricLedgerAdapter` — existing `/api/isometric/registry/*` routes remain for DMRV/Registry Hub legacy use.

| Isometric API | Legacy Backend route | Ledger route (new) | Phase |
|---------------|---------------------|-------------------|-------|
| `GET …/credit_balance` | `GET /isometric/registry/credit-balance` | `GET /ledger/isometric/balance` | 1 |
| `GET …/credit_batches` | `GET /isometric/registry/credit-batches` | `GET /ledger/isometric/batches` | 1 |
| `POST /deliveries` | `POST /isometric/registry/deliveries` | `POST /ledger/isometric/deliveries` | 1 |
| `POST /retirements` | `POST /isometric/registry/retirements` | `POST /ledger/isometric/retirements` | 1 |
| `POST /transfers` | `POST /isometric/registry/transfers` | `POST /ledger/isometric/transfers` | 1 |
| `GET /transferees` | `GET /isometric/registry/transferees` | `GET /ledger/isometric/transferees` | 1 |
| `GET /beneficiaries` | `GET /isometric/registry/beneficiaries` | `GET /ledger/isometric/beneficiaries` | 1 |
| `POST /stripe/checkout` | `POST /isometric/registry/stripe/checkout` | `POST /ledger/isometric/stripe/checkout` | 3 |

### 11.3 Future registry routes (Phase 5+)

| Registry | Example route | Status |
|----------|---------------|--------|
| Puro.earth | `GET /api/ledger/puro/balance` | Planned — adapter TBD |
| Verra | `GET /api/ledger/verra/batches` | Future |

---

## 12. UI/UX Guidelines

### 12.1 Visual design (match MinRV theme)

- Primary gradient: `#f97316` → `#ff9a44`
- Glassmorphism cards with subtle blur
- Font: Plus Jakarta Sans (Ant Design ConfigProvider)
- Status badge colors:
  - ACTIVE → green (`success`)
  - SPLIT → gold (`warning`)
  - RETIRED → gray (`default`)
  - DELIVERED → blue (`processing`)

### 12.2 Interaction patterns

| Pattern | Usage |
|---------|-------|
| `Modal.confirm` | All irreversible actions (transfer, retire) |
| `Steps` component | Multi-step wizards (deliver, transfer, retire) |
| `Alert type="error"` | Retirement permanent warning |
| `Spin` + skeleton | Loading states |
| `Empty` | No batches / no transactions |
| `message.success/error` | Post-action feedback |
| `Drawer` | Batch composition inspection (keep from IssuanceLedger) |

### 12.3 Accessibility

- All kg inputs: `aria-label="Credit quantity in kilograms"`
- Confirmation modals: focus trap, keyboard accessible
- Certificate links: `rel="noopener noreferrer" target="_blank"`

---

## 13. Error Handling & Edge Cases

### 13.1 HTTP status handling

| Status | UI behavior |
|--------|-------------|
| 200 | Process response, show success |
| 401/403 | "Session expired" or "Insufficient permissions" |
| 404 | Empty state with context (e.g., "Stripe not configured") |
| 422 | Field-level errors from `detail` array |
| 429 | "Rate limited — retrying..." (Backend handles retry; Frontend shows toast) |
| 500 | Generic error + retry button |

### 13.2 Concurrency

Credit operations are not optimistic. UI must:
1. Refresh batch list when wizard opens
2. Disable submit after first click
3. On 422 batch conflict: "Credits may have changed. Please refresh and try again."
4. Never hardcode batch IDs

### 13.3 Batch splitting

When partial batch used:
- Original → status `SPLIT`
- Two child batches created (`left_child_id`, `right_child_id`)
- UI should refetch and show updated tree
- `CreditBatches` table: optional "Show lineage" expand row

### 13.4 Sandbox vs production

- Environment toggle in Ledger workspace (reads `localStorage.isometricEnvironment`)
- Backend validates environment matches credential row
- Production credit mutations blocked when `ALLOW_SANDBOX_IN_PROD` guard applies

---

## 14. Testing Strategy

### 14.1 Sandbox test matrix

| Test case | Steps | Expected |
|-----------|-------|----------|
| Balance load | Connect sandbox creds → Credit Overview | Active + retired totals display |
| Batch pagination | >20 batches → Next page | Cursor pagination works |
| Full delivery | Select order → batch → confirm | Delivery ID + certificate URL |
| Partial delivery | Deliver 50% of batch | Batch splits to SPLIT + children |
| Transfer | Select transferee → batch → confirm | Transfer ID returned |
| Retirement | Select purposes → beneficiary → confirm | Certificate URL displayed |
| Double submit | Click submit twice rapidly | Only one transaction |
| Concurrent batch | Two users, same batch | One succeeds, one gets 422 |
| Stripe checkout | Buy 5 tCO2e one_time | Redirect to Stripe, success page |
| Role guard | Login as Viewer → attempt retire | 403 forbidden |
| Token refresh | Wait >1hr → perform action | Session persists via refresh |

### 14.2 Backend unit tests (recommended)

```
Backend/tests/creditValidation.test.js
Backend/tests/creditBatchService.test.js
Backend/tests/creditUnits.test.js
```

Test validation middleware, kg conversion, batch filtering logic.

### 14.3 Integration tests

Use sandbox credentials in CI (stored as GitHub secrets):
```
ISOMETRIC_CLIENT_SECRET_SANDBOX
ISOMETRIC_ACCESS_TOKEN_SANDBOX
ISOMETRIC_ORG_ID_SANDBOX
```

---

## 15. Environment & Deployment

### 15.1 Backend environment variables

```bash
# Isometric defaults (fallback when tenant has no DB credentials)
ISOMETRIC_API_BASE=https://api.sandbox.isometric.com/registry/v0
ISOMETRIC_ACCESS_TOKEN=
ISOMETRIC_CLIENT_SECRET=

# Feature flags
ENABLE_ISSUANCE_POLLER=true
ISSUANCE_POLL_INTERVAL_MS=300000
ALLOW_SANDBOX_IN_PROD=false

# Frontend URL (for Stripe redirect)
FRONTEND_URL=https://app.minrv.com
```

### 15.2 Frontend environment variables

```bash
NEXT_PUBLIC_API_URL=https://api.minrv.com/api/
# No Isometric credentials in Frontend env
```

### 15.3 Infrastructure notes

- Backend runs on ECS/EC2 (port 4000) — see `infrastructure/`
- Frontend on Amplify/CloudFront
- PostgreSQL on RDS/Aurora (Supabase-compatible)
- Ensure Backend can reach `api.sandbox.isometric.com` and `api.isometric.com`

---

## 16. Pre-Launch Checklist

### Security
- [ ] No Isometric credentials in Frontend code or env
- [ ] Credit POST routes protected by `creditRoleGuard`
- [ ] JWT signature verification enabled
- [ ] Audit logs for all credit mutations
- [ ] Token expiry date recorded and monitored

### Functionality
- [ ] Credit balance displays correctly (sandbox + production)
- [ ] Batch pagination with cursor works
- [ ] All four transaction types complete end-to-end
- [ ] Certificate URLs displayed after success
- [ ] Stripe checkout redirect works (if enabled)

### Error states
- [ ] 422 field errors display inline
- [ ] Empty states for no credits/batches/transactions
- [ ] Loading skeletons on all async views
- [ ] Network error retry buttons

### UX
- [ ] Sidebar DMRV ↔ Ledger switch works (expanded + collapsed)
- [ ] DMRV workspace unchanged after ledger implementation
- [ ] Registry selector shows only connected registries
- [ ] Credits from different registries displayed separately (registry badge on rows)
- [ ] Cross-registry batch mixing blocked in validation + UI
- [ ] `registry=all` overview is read-only; actions require single registry
- [ ] Puro/Verra show appropriate "coming soon" when ledger adapter unavailable
- [ ] Retirement warning banner visible
- [ ] Confirmation modals on irreversible actions
- [ ] Credit amounts display as tCO2e (not raw kg)
- [ ] Timestamps in user's local timezone

---

## 17. File Change Index

### New files

| File | Phase |
|------|-------|
| `Frontend/src/app/utils/creditUnits.ts` | 0 |
| `Frontend/src/app/ledger/types/normalizedCredit.ts` | 0 |
| `Frontend/src/app/ledger/components/RegistrySelector.tsx` | 0 |
| `Frontend/src/app/ledger/components/RegistryBadge.tsx` | 2 |
| `Frontend/src/app/services/api/ledgerAPI.ts` | 1 |
| `Backend/routes/ledgerRoutes.js` | 1 |
| `Backend/service/ledger/isometricLedgerAdapter.js` | 1 |
| `Backend/service/ledger/registryLedgerRouter.js` | 1 |
| `Frontend/src/app/services/api/isometricTypes.ts` | 0 |
| `Frontend/src/app/ledger/page.tsx` | 0 |
| `Frontend/src/app/ledger/LedgerShell.tsx` | 0 |
| `Frontend/src/app/ledger/ledger.module.css` | 0 |
| `Frontend/src/app/ledger/CreditOverview.tsx` | 2 |
| `Frontend/src/app/ledger/CreditBatches.tsx` | 2 |
| `Frontend/src/app/ledger/CreditActivity.tsx` | 2 |
| `Frontend/src/app/ledger/DeliverCreditsWizard.tsx` | 2 |
| `Frontend/src/app/ledger/TransferCreditsWizard.tsx` | 2 |
| `Frontend/src/app/ledger/RetireCreditsWizard.tsx` | 2 |
| `Frontend/src/app/ledger/BuyCredits.tsx` | 3 |
| `Frontend/src/app/ledger/components/BatchSelector.tsx` | 2 |
| `Frontend/src/app/ledger/components/TransactionConfirmModal.tsx` | 2 |
| `Frontend/src/app/ledger/hooks/useCreditBalance.ts` | 2 |
| `Frontend/src/app/ledger/hooks/useActiveBatches.ts` | 2 |
| `Backend/middleware/creditValidation.js` | 1 |
| `Backend/middleware/creditRoleGuard.js` | 1 |
| `Backend/service/creditBatchService.js` | 4 |
| `Backend/service/creditTransactionService.js` | 4 |
| `Backend/service/ledger/puroLedgerAdapter.js` | 5 |

### Modified files

| File | Changes | Phase |
|------|---------|-------|
| `Backend/service/isometricApiClient.js` | Add transferees, beneficiaries, transfers list, stripe | 1 |
| `Backend/routes/isometricRoutes.js` | Register new routes + validation + role guard | 1 |
| `Backend/controllers/isometricController.js` | New handler functions | 1 |
| `Frontend/src/app/services/api/isometricAPI.ts` | New API functions + types | 1 |
| `Frontend/src/app/components/SidebarMenu.tsx` | Verify switch + ledger menu (DMRV branch untouched) | 0 |
| `Frontend/src/app/styles/SideBarMenu.css` | Mode switch styles | 0 |
| `Frontend/src/context/AppContext.tsx` | Add `ledgerRegistry` if not present | 0 |
| `Frontend/src/context/AuthContext.tsx` | Token lifecycle fix | 0 |
| `Backend/controllers/certifyWebhookController.js` | Mirror upserts for transactions | 4 |
| `Backend/db/migrations/createIsometricTables.js` | Token expiry column, mirror tables | 4 |

### Explicitly NOT modified

| File | Reason |
|------|--------|
| `Frontend/src/app/process/page.tsx` | DMRV step wizard — frozen |
| `Frontend/src/app/process/Isometric/IsometricRegistryHub.tsx` | MRV verification hub — no ledger tabs |
| `Frontend/src/app/process/Isometric/IsometricDashboard.tsx` | Legacy read-only — superseded by `/ledger` |
| DMRV branch in `SidebarMenu.handleMenuClick` | Must remain unchanged |

---

## Recommended Implementation Order

```
Week 1:  Phase 0 (ledger shell + registry selector) + Phase 1 (ledger API + Isometric adapter)
Week 2:  Phase 2 (Isometric ledger UI wizards)
Week 3:  Phase 2 cont. + Phase 3 (Stripe)
Week 4:  Phase 4 (data hardening) + testing + pre-launch checklist
Later:   Phase 5 (Puro/Verra ledger adapters) — when registry APIs ready
```

Start with Phase 0 and Phase 1 in parallel. Design all Ledger components against **normalized types** and **`ledgerAPI.ts`** so Phase 5 is adapter-only on the Backend.

---

*Based on Isometric Registry API v0 • MinRV existing architecture • [Integration Guide](../isometric_credit_management_guide.md)*
