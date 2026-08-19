# Puro.earth in MinRV — UI Flows & Registry Integration Plan

**Version:** 1.0  
**Date:** 2026-07-20  
**Audience:** Product, design, frontend, backend  
**Status:** Research + implementation plan (no code in this doc)

**Official Puro references**
- [dMRV Connect overview](https://docs.api.puro.earth/dmrv/overview)
- [Workflows overview](https://docs.api.puro.earth/dmrv/guides/workflows-overview)
- [Authentication](https://docs.api.puro.earth/dmrv/concepts/authentication)
- [Environments](https://docs.api.puro.earth/dmrv/environments)
- [Frameworks & models by methodology](https://docs.api.puro.earth/dmrv/frameworks)
- [Glossary](https://docs.api.puro.earth/dmrv/concepts/glossary)
- OpenAPI: [docs.api.puro.earth/dmrv/openapi](https://docs.api.puro.earth/dmrv/openapi) · base URL `https://api.portal.puro.earth`

**Related MinRV docs**
- Partner onboarding: [`docs/puro-dmrv-connect-partner-onboarding.md`](./puro-dmrv-connect-partner-onboarding.md)
- Backend runbook: [`infrastructure/docs/puro-earth-registry-integration.md`](../infrastructure/docs/puro-earth-registry-integration.md)
- Product redesign: [`docs/dmrv-certify-product-redesign.md`](./dmrv-certify-product-redesign.md)

---

## 1. Executive summary

Puro **dMRV Connect** is not “GHG entries + statements” like Isometric Certify. It is an **audit-package pipeline** centered on:

**Facility → Monitoring period → Frameworks / Documents / Models → Evidence + field values → Audit package**

MinRV already has a **registry-first shell**:

```
TopBar registry select → Adapter.listProjects → /r/{registry}/p/{projectId}/…
                                                      ↓
                                              RegistryManifest (nav + labels)
```

Isometric is live. Puro/Verra are stubs (`enabled: false`, `comingSoon: true`).

**Goal of this plan:** enable Puro as a first-class registry in that same shell — with UI that speaks Puro’s language, flows that match dMRV Connect’s setup → submit sequence, and a reusable pattern for any future registry (Verra, etc.).

**Critical product constraints from Puro**
| Constraint | Implication for MinRV UI |
|---|---|
| Beta API; docs evolving | Feature-flag Puro; show “Beta” chip in Settings |
| Production only — **UAT not available** | Explicit “Submit to production” confirm; disable writes until flag + approved facility |
| Partner auth is 2-step (`pcs_…` → redeem `poa_…`) | Settings UX must support Partner Client Secret + Supplier authorization code |
| Workspace key is **Facility**, not Certify `prj_…` | Top-bar “project” for Puro = Facility; deeper work happens on **Monitoring period** |
| Submit unit is **Audit package** (frameworks + models) | Submissions surface ≠ GHG statement submit |

---

## 2. Puro domain model (what the UI must understand)

From the [glossary](https://docs.api.puro.earth/dmrv/concepts/glossary) and guides:

```mermaid
flowchart TB
  Supplier[Supplier org] --> Facility[Facility]
  Partner[MinRV as Partner] --> Facility
  Facility --> MP[Monitoring period]
  MP --> FI[Framework instances]
  MP --> DI[Document instances]
  MP --> Model[Models e.g. LCA and CORC Report]
  DI --> EF[Expected fields]
  DI --> ER[Evidence requests STANDARD or BATCH]
  ER --> Ev[Evidence files]
  ER --> EFV[Expected field values]
  Model --> EF
  Facility --> AP[Audit package]
  FI --> AP
  Model --> AP
```

| Puro term | Meaning | MinRV UX mapping |
|---|---|---|
| **Supplier** | Account holder with registered facility | Tenant’s customer / org (not MinRV itself) |
| **Partner** | dMRV platform acting for Supplier | **MinRV** |
| **Facility** | Physical/operational site | Top-bar “project” / portfolio row |
| **Monitoring period** | Dated audit window on a facility | Primary workspace context under Facility (period switcher) |
| **Framework / Framework instance** | Compliance requirement set on a period | Setup checklist + submission subjects |
| **Document / Document instance** | Evidence requirement on a period | **Evidence** surface |
| **Evidence request** | Collection task (STANDARD / BATCH) | Evidence rows + status chips |
| **Expected field / value** | Typed inputs feeding models | Quantification / monitoring data forms |
| **Model** | LCA & CORC calculations | **Quantification** surface |
| **Batch** | Carbon-stored unit for batch evidence | Batch strip inside monitoring period |
| **Audit package** | Final bundle for Puro + VVB | **Submissions** |

### Canonical end-to-end API sequence (Partner)

Documented across [getting access](https://docs.api.puro.earth/dmrv/guides/getting-access/prerequisites), [monitoring periods](https://docs.api.puro.earth/dmrv/guides/setting-up-monitoring-periods/creating-monitoring-periods), [documents](https://docs.api.puro.earth/dmrv/guides/setting-up-monitoring-periods/configuring-documents), [submitting data](https://docs.api.puro.earth/dmrv/guides/submitting-data/prerequisites):

1. Obtain **Partner Client Secret** (`pcs_…`) from Puro  
2. Supplier grants Partner access in MyPuro → **authorization code** (3-day expiry)  
3. `POST /v0/partners/auth/access-tokens` with `pcs_…` + code → **Partner Access Token** (`poa_…`)  
4. `GET /v0/facilities` — list facilities Supplier shared  
5. `POST /v0/monitoring-periods` — create period on facility  
6. `POST /v0/monitoring-periods/{id}/framework-instances` — apply Facility / Output / Preliminary Assessment frameworks ([methodology table](https://docs.api.puro.earth/dmrv/frameworks))  
7. `POST /v0/document-instances` — instantiate documents on the period  
8. `POST /v0/expected-fields` — define numeric/text/date/boolean/aggregate inputs  
9. `POST /v0/monitoring-periods/{id}/models` — attach **LCA & CORC Report** template  
10. `POST /v0/evidence-requests` — STANDARD or BATCH collection tasks  
11. Optionally `POST /v0/monitoring-periods/{id}/batches` for batch-scoped evidence  
12. Upload evidence: `POST /v0/evidence-requests/{id}/evidence` (multipart)  
13. Post values: `POST /v0/evidence-requests/{id}/values`  
14. Mark requests `READY_FOR_REVIEW` / `SKIPPED` (with reason)  
15. `POST /v0/facilities/{id}/audit-packages` with subjects `FRAMEWORK_INSTANCE` + `MODEL`  
16. Poll / portal: audit status `IN_PROGRESS` | `APPROVED` | `REJECTED`; later audit reports  

**Lifecycle pattern for a new facility** ([workflows overview](https://docs.api.puro.earth/dmrv/guides/workflows-overview)):

1. Preliminary Assessment period (methodology-specific PA framework)  
2. Combined Facility + Output audit (reuse PA documents where mapped)  
3. Duplicate prior monitoring period **or** recreate customizations programmatically  

---

## 3. How this differs from Isometric (UI consequences)

| Concern | Isometric (today) | Puro (target) |
|---|---|---|
| Top-bar object | Certify **project** (`prj_…`) | **Facility** (UUID) |
| Core reporting object | GHG **entry** (`rmv_…`) | **Monitoring period** |
| Quantification | LCA tab + component blueprints | Puro **Model** (LCA & CORC Report) + expected fields |
| Evidence | MinRV docs + Certify sources | Document instances → evidence requests → files/values |
| Statement | GHG statement | Not primary; audit package replaces “submit statement” |
| Submit | GHG statement submit / data upload | **Audit package** on facility |
| Credits | Isometric Registry API / Ledger | Later: [Registry Connect](https://docs.api.puro.earth/registry/overview) (out of dMRV phase 1) |
| Sandbox | Yes | **No UAT** — production beta only |

Do **not** force Puro into Isometric GHG-entry UX. Reuse the shell; swap surfaces via **manifest**.

---

## 4. UI perspective — screens & flows

### 4.1 Information architecture (registry-first)

Keep:

- `/projects` — portfolio for **selected registry** (adapter list)  
- `/r/[registry]/p/[projectId]/…` — workspace  
- TopBar: registry → project (facility)  
- Sidebar: `manifest.nav`  

For Puro, treat URL `projectId` as **facilityId**. Add period as query or nested segment:

**Recommended (phase 1):**  
`/r/puro/p/{facilityId}/…?period={monitoringPeriodId}`

**Phase 2 (cleaner):**  
`/r/puro/p/{facilityId}/periods/{periodId}/…`

Period switcher lives in TopBar (next to facility) or Overview hero — same pattern as a “reporting period” control.

### 4.2 Proposed Puro manifest (update stub)

Current stub hides emissions/statements. Target nav aligned to Puro workflows:

| Nav key | Label | Job |
|---|---|---|
| `overview` | Overview | Facility + period health, blockers, next action |
| `setup` | Period setup | Frameworks, models, document instances (wizard) |
| `monitoring` | Monitoring | Batches + expected field values (operational data) |
| `quantification` | Quantification | Model / LCA & CORC view (read + sync status) |
| `evidence` | Evidence | Document instances, evidence requests, uploads |
| `preflight` | Pre-flight | MinRV DQA + Puro consistency checklist before package |
| `submissions` | Submissions | Audit packages, auditor status, resubmit |

Terminology in manifest (already partially stubbed):

- entry → “Monitoring record” / prefer **Monitoring period** in copy  
- quantification → “Quantification” (not “LCA” alone — say “LCA & CORC model”)  
- finding → “Review comment” / “Finding”  
- supports: `documentSync: true`, `sandbox: false`, `webhooks: false` (until Puro offers them)

### 4.3 Flow A — Connect Puro (Settings)

**Entry:** Settings → Registries → **Puro.earth** card (today Isometric-only).

```mermaid
sequenceDiagram
  participant Admin
  participant MinRV as MinRV Settings
  participant API as MinRV /api/puro
  participant Puro as Puro dMRV Connect
  participant Supplier as Supplier MyPuro

  Admin->>MinRV: Enter Partner Client Secret pcs_…
  MinRV->>API: POST /credentials/save
  API->>Puro: POST /v0/partners/auth/access-tokens empty body
  Note over API,Puro: Valid pcs → 400; invalid → 401
  Supplier->>Admin: Shares authorization code
  Admin->>MinRV: Paste auth code + Redeem
  MinRV->>API: POST /partners/redeem
  API->>Puro: POST /v0/partners/auth/access-tokens + code
  Puro-->>API: poa_… access token
  API-->>MinRV: Connected + facility count
  Admin->>MinRV: Refresh facilities
```

**UI states**
1. Disconnected — form for `pcs_…`, help link to Puro docs  
2. Partner secret saved — “Waiting for Supplier authorization code” with instructions  
3. Redeemed — green Connected; list facilities; last sync time  
4. Error — token revoked / no facilities (“Ask Supplier to grant facility access”)  

**Never** expose `pcs_…` or `poa_…` to browser storage beyond what’s already encrypted server-side for the tenant.

### 4.4 Flow B — Open a Facility (portfolio + TopBar)

1. TopBar registry = Puro.earth (enable when adapter ships)  
2. Project dropdown = `GET /v0/facilities` via adapter  
3. Selecting facility → `/r/puro/p/{facilityId}/overview`  
4. If no monitoring period: Overview CTA **Create monitoring period**  

Empty states:
- No facilities → “Supplier has not shared facilities with MinRV”  
- Facilities but no periods → setup CTA  

### 4.5 Flow C — Period setup wizard (critical Puro-specific UX)

One composition, one job per step — matches Puro’s setup guides:

| Step | User action | Backend |
|---|---|---|
| 1. Period | Dates + description | `POST /v0/monitoring-periods` or duplicate |
| 2. Frameworks | Pick PA / Facility / Output per methodology | `POST …/framework-instances` |
| 3. Documents | Instantiate required documents | `POST /v0/document-instances` |
| 4. Expected fields | Create/review fields (or pull from templates) | `POST /v0/expected-fields` |
| 5. Model | Attach LCA & CORC Report template | `POST …/models` |
| 6. Evidence plan | Create STANDARD/BATCH evidence requests | `POST /v0/evidence-requests` |
| 7. Batches (optional) | Create batch units | `POST …/batches` |

**Duplicate path:** “Copy previous period” → `POST /v0/monitoring-periods/{id}/duplicate` with new dates — preferred for recurring ops ([creating monitoring periods](https://docs.api.puro.earth/dmrv/guides/setting-up-monitoring-periods/creating-monitoring-periods)).

Show methodology → required frameworks matrix from [Frameworks](https://docs.api.puro.earth/dmrv/frameworks) as a static/config table in MinRV (versioned).

### 4.6 Flow D — Evidence & document submission

**Evidence** surface = Kanban or checklist of **Evidence requests**:

| Status | Chip | User action |
|---|---|---|
| PENDING | Neutral | Upload / enter values |
| READY_FOR_REVIEW | Orange | Mark when complete |
| APPROVED | Green | Read-only |
| SKIPPED | Grey | Require `reasonSkipped` |

**Upload UI** ([uploading evidence](https://docs.api.puro.earth/dmrv/guides/submitting-data/uploading-evidence-values)):
- Multipart file upload to evidence request  
- Optional evidence template selector  
- Show `validationErrors` from API inline  
- Enforce naming guidance in helper text (facility + purpose + period)  

**Field values:** form generated from Expected Fields (NUMERIC / TEXT / DATE / BOOLEAN); for BATCH requests, values keyed by `batchItemId`.

**Mapping from MinRV:** DQA-validated measurements and calculation outputs → Expected Field Values; MinRV file store → Evidence files (server-side proxy, never browser→Puro).

### 4.7 Flow E — Pre-flight (MinRV differentiator)

Combine:
1. MinRV DataSentinel / DQ gates (existing preflight)  
2. Puro consistency checklist from [audit package guide](https://docs.api.puro.earth/dmrv/guides/submitting-data/submitting-audit-packages):
   - Cross-document consistency  
   - File naming  
   - Confidential info stripped for public docs  
   - Completeness: all requests READY or SKIPPED with reason; all required field values present  

Block Submissions CTA until preflight passes (soft vs hard gates — match Isometric pattern).

### 4.8 Flow F — Submit audit package

**Submissions** surface:

1. Select subjects: framework instance(s) + model(s) for current period  
2. Human confirm: “This writes to **Puro production** (MyPuro)”  
3. `POST /v0/facilities/{facilityId}/audit-packages`  
4. Show package id, auditor org(s), status  
5. Poll package / audits; deep-link guidance to MyPuro for comments  
6. On REJECTED: remediation checklist → update evidence/values → new package if required  
7. Snapshot warning: after auditor approve/fail, framework/model becomes immutable  

### 4.9 First-viewport / design rules (shell)

- Brand-led TopBar; Puro is a registry option, not a separate product chrome  
- Overview first viewport: facility name, active period, one CTA (Continue setup / Open evidence / Submit)  
- Avoid Isometric-only chips (GHG statement, Certify sandbox) when `registry === 'puro'`  
- Use manifest terminology everywhere (sidebar, empty states, toasts)

---

## 5. Generic pattern — integrating any new registry

Use Puro as the second instance of a **repeatable registry plugin**. Do not fork the AppShell.

### 5.1 Contract every registry must implement

**Frontend `RegistryAdapter`** (extend beyond today’s `listProjects` / `getProject`):

```ts
interface RegistryAdapter {
  id: RegistryId;
  listProjects(): Promise<RegistryProject[]>;      // Facility / Project / Account
  getProject?(id: string): Promise<RegistryProject | null>;

  // Phase 2+ optional capabilities
  listPeriods?(projectId: string): Promise<RegistryPeriod[]>;
  getManifest(): RegistryManifest;                 // or from manifests.ts
  connectStatus?(): Promise<ConnectionStatus>;
}
```

**Frontend `RegistryManifest`**
- `enabled`, `comingSoon`, `label`  
- `terminology`, `lifecycleStages`, `nav[]`, `supports`  
- Optional: `workspaceKey: 'project' | 'facility'`, `periodRequired: boolean`

**Backend pattern (mirror Isometric)**

```
/api/{registry}/*
  authMiddleware
  → resolveAndApplyCredentials(tenant, env)
  → {registry}ApiClient (HTTP)
  → {registry}Service (orchestration + mapping)
  → PostgreSQL credentials + id maps + audit_logs
```

**Rules**
1. Browser never holds registry secrets  
2. URL always includes registry segment (`/r/{registry}/…`) so IDs never collide  
3. Sidebar/nav/copy come only from the manifest  
4. Shared MinRV capabilities (DQA, ledger, auth) stay registry-agnostic  
5. Registry-specific write ops behind feature flags  

### 5.2 Enablement checklist for a new registry

| # | Work item | Owner |
|---|---|---|
| 1 | Partner/commercial access + OpenAPI freeze notes | Product |
| 2 | Domain glossary → MinRV terminology table | Product + Design |
| 3 | `RegistryManifest` + stub adapter | Frontend |
| 4 | Credentials schema + Settings card | Full stack |
| 5 | ApiClient + `/api/{registry}` routes | Backend |
| 6 | Adapter.listProjects live | Frontend |
| 7 | Workspace pages per nav (reuse shell gates) | Frontend |
| 8 | Mapping config MinRV → registry payloads | Backend |
| 9 | Preflight + submit + status poll | Full stack |
| 10 | Production safety flags + audit logging | Backend + Ops |
| 11 | Flip `enabled: true`, remove Coming soon | Product |

### 5.3 Isometric vs Puro vs Verra (plugin matrix)

| Capability | Isometric | Puro | Verra (future) |
|---|---|---|---|
| Auth | Client secret + org JWT | Partner `pcs_` + redeemed `poa_` | TBD |
| List “projects” | Certify projects | Facilities | Projects / VCS |
| Period object | Implicit via GHG entries | First-class monitoring period | Monitoring report |
| Evidence | Sources + MinRV docs | Document instances + evidence requests | Evidence packs |
| Calc model | Component blueprints | LCA & CORC models | Methodology modules |
| Submit | GHG statement / uploads | Audit package | Verification request |
| Credits API | Registry API (separate) | Registry Connect (phase 2) | TBD |

---

## 6. Implementation plan (phased)

### Phase 0 — Access & contract (1–2 weeks)
- Partner Client Secret from Puro; pilot Supplier + facility  
- Confirm methodology codes vs MinRV `puro.yml`  
- Freeze OpenAPI snapshot in repo (`docs/puro/openapi-snapshot.yaml`)  
- Decide GSC vs Biochar first pilot  

### Phase 1 — Connect + list facilities (2–3 weeks)
- `puroApiClient.js`, `puroRoutes.js`, credentials table  
- Settings Puro card: save `pcs_`, redeem code, status  
- `puroAdapter.listProjects()` → facilities  
- Enable TopBar Puro (still limited workspace)  
- Feature flag `ENABLE_PURO_INTEGRATION`  

### Phase 2 — Period setup (3–4 weeks)
- Monitoring period CRUD + duplicate  
- Framework / document / model / expected-field / evidence-request orchestration  
- Period setup wizard UI under `/r/puro/.../setup`  
- Update `PURO_MANIFEST` nav; `enabled: true` for pilot tenants  

### Phase 3 — Data & document submission (3–4 weeks)
- Evidence upload proxy + validation error UI  
- Expected field value sync from MinRV measurements / calc  
- Batches UI for BATCH requests  
- Evidence request status machine  

### Phase 4 — Preflight + audit package (2–3 weeks)
- Consistency checklist + MinRV DQ gate  
- Audit package create + status poll + findings UX  
- Production write confirm + `PURO_ALLOW_PRODUCTION_WRITES`  

### Phase 5 — Harden & Registry Connect (later)
- Export jobs, audit reports  
- Webhooks if Puro adds them  
- CORC lifecycle via Registry Connect (ledger parity)  

---

## 7. Backend API surface (MinRV façade)

All under `/api/puro`, auth + tenant credentials + audit log:

| Method | Path | Purpose |
|---|---|---|
| POST | `/credentials/partner-secret` | Store `pcs_…` |
| POST | `/credentials/redeem` | Exchange Supplier auth code → store `poa_…` |
| GET | `/status` | Connection health |
| GET | `/facilities` | List facilities |
| GET/POST | `/monitoring-periods` | List/create |
| POST | `/monitoring-periods/:id/duplicate` | Duplicate setup |
| GET | `/frameworks` | Catalog |
| POST | `/monitoring-periods/:id/framework-instances` | Apply framework |
| GET/POST | `/document-instances` | Document instances |
| GET/POST | `/expected-fields` | Field schema |
| POST | `/monitoring-periods/:id/models` | Attach model |
| GET/POST | `/evidence-requests` | Collection tasks |
| POST | `/evidence-requests/:id/evidence` | File upload proxy |
| POST | `/evidence-requests/:id/values` | Field values |
| PATCH | `/evidence-requests/:id` | Status READY/SKIPPED |
| POST | `/monitoring-periods/:id/batches` | Batches |
| POST | `/facilities/:id/audit-packages` | Submit package |
| GET | `/audit-packages/:id` | Status |

Frontend: `Frontend/src/app/services/api/puroAPI.ts` + extend `adapters/puro.ts`.

---

## 8. Data mapping (MinRV → Puro)

| MinRV source | Puro target |
|---|---|
| Tenant + Partner credentials | `pcs_` / `poa_` encrypted |
| Site / project metadata | Facility (list only; create facility is Supplier/portal concern) |
| Reporting period | Monitoring period |
| Methodology selection | Framework choice + model template |
| `documentService` uploads | Evidence files on evidence requests |
| Measurements / DQA outputs | Expected field values |
| `puro.yml` / calculation engine | Model field inputs / validation helpers |
| Preflight run | Soft/hard gate before audit package |
| Submission record | Audit package id + poll state |
| Ledger (later) | Registry Connect CORCs |

Store durable maps: `(tenant_id, puro_facility_id)`, `(tenant_id, monitoring_period_id)`, `(local_doc_id, evidence_id)`, etc.

---

## 9. Risks & mitigations

| Risk | Mitigation |
|---|---|
| No UAT — production writes | Flagged writes, pilot facility only, human confirm |
| Auth code single-show / 3-day expiry | Clear Settings UX; re-request flow |
| Supplier revokes access | Immediate 401 handling; reconnect CTA |
| Model/doc customization complexity | Prefer **duplicate period**; phase 2 full customizer |
| Confusing users with Isometric GHG UX | Manifest-driven nav + empty states; hide GHG statement routes for Puro |
| OpenAPI drift (beta) | Snapshot OpenAPI; contract tests; partner channel |
| Batch LCA edge cases | Follow Puro batch fraction rules; domain review |

---

## 10. Success criteria

**UI**
- [ ] User connects Puro Partner secret and redeems Supplier code in Settings  
- [ ] TopBar lists Facilities; opening one lands on `/r/puro/p/{facilityId}/overview`  
- [ ] User can create/duplicate a monitoring period and complete setup wizard  
- [ ] User uploads evidence + field values and sees request statuses  
- [ ] Preflight blocks incomplete packages  
- [ ] User submits audit package and sees auditor/status in Submissions  

**Platform**
- [ ] No browser-held Puro tokens  
- [ ] All Puro calls tenant-scoped and audited  
- [ ] Manifest/adapter pattern unchanged for Verra next  
- [ ] Isometric flows unaffected when registry = isometric  

---

## 11. Recommended next actions

1. Product: pick pilot methodology + Supplier facility; confirm Partner secret path with Puro  
2. Design: wireframes for Settings connect, period setup wizard, Evidence request list, Audit package submit  
3. Eng: Phase 1 backend credentials + facilities adapter (unblocks TopBar)  
4. Eng: Snapshot OpenAPI; add contract tests for auth redeem + list facilities  
5. Keep existing onboarding/runbook docs for commercial + low-level backend steps; treat **this doc** as the UI/flow source of truth for registry-first Puro

---

## Appendix A — Quick link index (Puro guides)

| Topic | URL |
|---|---|
| Overview | https://docs.api.puro.earth/dmrv/overview |
| Workflows | https://docs.api.puro.earth/dmrv/guides/workflows-overview |
| Access prerequisites | https://docs.api.puro.earth/dmrv/guides/getting-access/prerequisites |
| Redeem tokens | https://docs.api.puro.earth/dmrv/guides/getting-access/redeeming-access-tokens |
| Fetch facilities | https://docs.api.puro.earth/dmrv/guides/getting-access/fetching-facilities |
| Create monitoring periods | https://docs.api.puro.earth/dmrv/guides/setting-up-monitoring-periods/creating-monitoring-periods |
| Apply frameworks | https://docs.api.puro.earth/dmrv/guides/setting-up-monitoring-periods/applying-frameworks |
| Configure documents | https://docs.api.puro.earth/dmrv/guides/setting-up-monitoring-periods/configuring-documents |
| Expected fields | https://docs.api.puro.earth/dmrv/guides/setting-up-monitoring-periods/creating-expected-fields |
| Models | https://docs.api.puro.earth/dmrv/guides/setting-up-monitoring-periods/creating-models |
| Evidence requests | https://docs.api.puro.earth/dmrv/guides/submitting-data/creating-evidence-requests |
| Upload evidence/values | https://docs.api.puro.earth/dmrv/guides/submitting-data/uploading-evidence-values |
| Batches | https://docs.api.puro.earth/dmrv/guides/submitting-data/working-with-batches |
| Audit packages | https://docs.api.puro.earth/dmrv/guides/submitting-data/submitting-audit-packages |
| Frameworks by methodology | https://docs.api.puro.earth/dmrv/frameworks |
| Environments | https://docs.api.puro.earth/dmrv/environments |

## Appendix B — MinRV files to touch first

| Area | Path |
|---|---|
| Manifest stub | `Frontend/src/app/shell/registry/manifests.ts` |
| Adapter stub | `Frontend/src/app/shell/registry/adapters/stubs.ts` → `adapters/puro.ts` |
| Registry context | `Frontend/src/app/shell/registry/RegistryContext.tsx` |
| Settings | `Frontend/src/app/settings/registries/page.tsx` |
| Workspace routes | `Frontend/src/app/r/[registry]/p/[projectId]/…` |
| New API façade | `Frontend/src/app/services/api/puroAPI.ts` |
| Backend (new) | `Backend/service/puroApiClient.js`, `puroService.js`, `routes/puroRoutes.js` |
| Methodology seed | `Backend/schemas/puro.yml` |
