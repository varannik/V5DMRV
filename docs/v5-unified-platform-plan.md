# MinRV Platform V5 — Unified Digital MRV + Data Quality

**Status:** Draft for review and modification (not implementation)
**Owner:** (fill in)
**Date:** 2026-08-19
**Revision:** R2 — owner constraints: registry-specific dashboard tabs, dual manual/agent control, three-lane data check (rules / ML anomaly / documents) per the MRV pipeline diagram.
**Supersedes as the *platform* target:** this document is the intended base for the next generation. Product UX still follows [`dmrv-certify-product-redesign.md`](./dmrv-certify-product-redesign.md) **except** where this file overrides it (registry-specific workspaces, agent command plane, four-step quality pipeline). AWS controls still follow [`infrastructure/docs/minrv-target-aws-architecture.md`](../infrastructure/docs/minrv-target-aws-architecture.md). DQA engine invariants still follow [`dq-microservice-migration/`](../dq-microservice-migration/).

---

## How to use this document

This is a **working architecture and delivery plan**, not a ticket. Walk it top to bottom. Every `DECISION` block is a proposed default you should keep, change, or reject before any V5 code starts.

| You | Do this |
|-----|---------|
| Product | Confirm thesis, **registry tab packs**, agent vs manual mode, three-lane quality UX |
| Platform / backend | Confirm service boundaries, command catalog, tenancy, event contracts |
| Infra / security | Confirm AWS account model, isolation tiers, SLOs, residency, agent guardrails |
| Delivery | Confirm the five versions, what is in/out of each, cutover vs greenfield |

**Grounding:** this plan is derived from the existing docs and code in this repo (see §1). It does not invent a greenfield product; it **unifies and productionizes** what MinRV and DQA already do.

---

## Decision register (edit these first)

| ID | Topic | Proposed default | Your decision |
|----|--------|------------------|---------------|
| D1 | Product shape | One SaaS: **MRV + Data Quality + Ledger**, not two products glued by BFF | Keep / Change: ___ |
| D2 | DQA placement | DQA is an **internal platform domain** (microservices), not an external vendor MinRV calls | Keep / Change: ___ |
| D3 | DQA UX | **Approach C** — managed quality by default; Advanced DQ opt-in. Pipeline is **three check lanes** (rules, ML AD, documents), not one blended score | Keep / Change: ___ |
| D4 | Compute | **ECS Fargate** for APIs and workers; SageMaker later for heavy ML; not EKS in V5.1–V5.3 | Keep / Change: ___ |
| D5 | Tenancy | Shared Aurora + **RLS**; dedicated DB as **enterprise tier** | Keep / Change: ___ |
| D6 | Tenant key | Canonical **organization** (UUID), not unique `industry` | Keep / Change: ___ |
| D7 | Registry strategy | Universal **app shell** + per-registry **workspace pack** (different dashboard tabs). Adapters for API. Isometric + Puro in-house; commercial adds Gold Standard, DND, Verra, others | Keep / Change: ___ |
| D8 | LLM | **Amazon Bedrock** only (no Azure OpenAI in V5). Used for agent tools, document V&V, and explanations | Keep / Change: ___ |
| D9 | Time-series | Raw files on S3; hot metadata + readings in Aurora (partitioned); analytics via Athena/Parquet. Timestream only if query SLAs fail | Keep / Change: ___ |
| D10 | Data from live V3 | **Migrate** tenants/projects/documents/registry mappings; do not treat V5 as throwaway greenfield | Keep / Change: ___ |
| D11 | Frontend | One Next.js app; **universal chrome**; **tabs change with the selected registry**. Delete `/process` after parity | Keep / Change: ___ |
| D12 | Service granularity | **~12 bounded services** (adds agent-orchestrator + document-vv), not a 30-service mesh and not a new monolith | Keep / Change: ___ |
| D13 | Public API | Versioned HTTPS API (`/api/v1`) behind API Gateway + WAF; browser never holds registry or DQ engine secrets | Keep / Change: ___ |
| D14 | Region | Primary `eu-west-1`; DR `eu-central-1` from V5.5 | Keep / Change: ___ |
| D15 | Dual control | **Every capability is a typed command.** User chooses **Manual UI** or **Agent commands**. Same RBAC, same gates, same audit | Keep / Change: ___ |
| D16 | Quality pipeline | Four steps from the owner diagram: **(1) DQA rules detect+correct (2) AD HU/ST/ML detect+correct (3) registry methodology validation (4) document V&V AI**. Submit only after all pass | Keep / Change: ___ |
| D17 | In-house vs commercial | **In-house:** single-tenant, Isometric + Puro, used to train models. **Commercial (AWS / Lauren Group):** multi-tenant SaaS, Isometric, Puro, Gold Standard, DND, others | Keep / Change: ___ |

---

## 1. What exists today (synthesis)

MinRV is already three deployable apps, not one monolith. The problem is that they are **not one platform**.

```text
Browser
  → Next.js (wizard /process + newer /v3 + /ledger)
      → Express BFF (100+ routes, mixed domains)
          → Cognito (auth only; tenant lives in Postgres)
          → Supabase Postgres (shared schema, no RLS)
          → S3 (sensor CSVs)
          → Isometric / Puro / Verra (uneven depth)
          → DataSentinel Platform API (28 rules / 8 dimensions)   ← often unconfigured
          → FastAPI "DQA new" (heuristic + statistical + LSTM)    ← sidecar
          → localDqEngine (in-process fallback)
          → Azure OpenAI (chat + recommendations)
```

### 1.1 Strengths to keep

| Asset | Why it is the V5 foundation |
|-------|-----------------------------|
| `/v3` Certify workspace | URL-driven, tabbed, already the right product shape |
| `/api/isometric` + `/api/parity` | Full certify lifecycle, VVB, sandbox, GHG reports |
| Ledger split from submission | Correct domain cut (`registry-submission-vs-ledger.md`) |
| Registry shell `/r/{registry}/p/…` | Start of multi-registry UX |
| DataSentinel architecture | Platform API + private SQS engines is the right DQ pattern |
| Raw-data pipeline | Upload → map → DQA → aggregate → apply, with provenance + submit gate |
| V2/V4 CloudFormation | VPC, Cognito, Aurora, ECS, KMS, OIDC pipeline already exist |
| Product redesign | Canonical nouns, capability manifest, Certify-as-core thesis |

### 1.2 Structural problems V5 must close

| Problem | Evidence | V5 consequence |
|---------|----------|----------------|
| Two overlapping MRV UIs | `/process` 12–13 step wizard vs `/v3` tabs | One workspace; delete wizard after parity |
| Two DQA stacks + a third fallback | FastAPI ML, DataSentinel, `localDqEngine` | One quality plane, multiple engines, one contract |
| Soft multi-tenancy | Tenant often client-supplied; no RLS; tenants keyed by `industry` | JWT `tenant_id` + RLS + organization model |
| JWT not verified | `jwt.decode` only | JWKS verify; Pre Token Generation claims |
| Express is a domain dump | 50+ services, ~80 Isometric routes, DQA proxy, ledger, LCA | Split by bounded context |
| Registry depth is uneven | Isometric deep; Puro stubbed; Verra mostly schema | Adapter contract first, then adapters |
| DQA is a guest | Client credentials, project mapping, secrets in MinRV BFF | Same identity, same org/project IDs, internal events |
| Live vs target infra mismatch | PM2 + Supabase + Azure OpenAI vs ECS + Aurora + Bedrock | Re-platform, do not lift-and-shift |
| Audit attribution broken | `req.user` vs `req.userId` → `system`/`unknown` | Mandatory audit envelope |

### 1.3 Source docs this plan inherits

| Doc | What we take from it |
|-----|----------------------|
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Current three-tier layout, domain map, E2E MRV flow |
| [`TENANCY_AND_AUTH.md`](./TENANCY_AND_AUTH.md) | Real tenancy gaps; what must be fixed |
| [`dmrv-certify-product-redesign.md`](./dmrv-certify-product-redesign.md) | Product IA, personas, adapter/manifest, delete `/process` |
| [`dqa-integration-approaches-decision.md`](./dqa-integration-approaches-decision.md) | Approach C (hybrid DQ UX) |
| [`minrv-dqa-integration.md`](./minrv-dqa-integration.md) | Pre-flight + raw-batch flows, gates, provenance |
| [`monitoring-raw-data-dqa-plan.md`](./monitoring-raw-data-dqa-plan.md) | As-built ingest/DQA/apply pipeline |
| [`registry-submission-vs-ledger.md`](./registry-submission-vs-ledger.md) | Submission vs ledger never share orchestration |
| [`puro-registry-ui-integration-plan.md`](./puro-registry-ui-integration-plan.md) | Puro is facility + monitoring period + audit package |
| [`MinRV_SRS_Gap_Analysis.md`](./MinRV_SRS_Gap_Analysis.md) | Rebuild vs lift, migration, NFRs |
| [`infrastructure/docs/minrv-target-aws-architecture.md`](../infrastructure/docs/minrv-target-aws-architecture.md) | Identity, RLS, Aurora, ECS, compliance |
| [`dq-microservice-migration/`](../dq-microservice-migration/) | Platform API is the only public DQ surface; engines private |

---

## 2. V5 thesis

> **MinRV V5 is one multi-tenant SaaS platform for carbon removal: ingest MRV data, run three ordered data checks (rules, ML anomaly, documents), validate against the chosen registry’s methodology, submit through a registry-specific dashboard, and manage issued credits — controllable by Manual UI or agentic commands — on AWS, as independently scalable services that share identity, tenancy, audit, and a command catalog.**

That means:

1. **DQA is not a sidecar and not a separate product.** It is the quality domain of the same platform.
2. **Control is dual.** Every function is a typed command. The user works in **Manual UI** or **Agent commands**; both hit the same APIs, RBAC, and gates.
3. **The dashboard is universal in chrome, different in tabs.** Choosing a registry loads that registry’s workspace pack (Isometric tabs ≠ Puro tabs ≠ Gold Standard tabs).
4. **Data check is three lanes, then registry, then documents.** Rules DQA → ML anomaly (HU/ST/ML) → registry methodology validation → document V&V. Submit only on first-pass readiness.
5. **Scale is designed in.** Async jobs for DQ, AD, V&V, and agents; RLS; per-tenant quotas; autoscaling workers.
6. **Production-grade is non-optional.** Verified auth, server-side tenancy, immutable audit, WAF, secrets rotation, SLOs, IaC, agent guardrails.

### 2.1 Product halves

```text
┌─────────────────────────────┐     ┌──────────────────────────┐     ┌─────────────────────┐
│  DATA QUALITY               │     │  MRV (pre-issuance)       │     │  LEDGER             │
│  rules → AD → registry      │────▶│  registry-specific UI     │────▶│  deliver / transfer │
│  validate → document V&V    │     │  → submit → verify        │     │  / retire           │
└─────────────────────────────┘     └──────────────────────────┘     └─────────────────────┘
         same org, same project, same commands, same audit, same event bus
         dual control: Manual UI  |  Agentic commands
```

Chrome is one product. **Tabs are not.** Engines still scale separately.

### 2.2 Three owner constraints (locked unless you change D11 / D15 / D16)

These override the earlier “one registry-agnostic tab set” idea in the V3 product redesign.

| # | Constraint | What it means in V5 |
|---|------------|---------------------|
| **1** | **Universal UI, different dashboard per registry** | One shell (org, project, quality, agent, ledger). Selecting a registry **rebuilds the project dashboard tabs** from that registry’s workspace pack. Isometric shows GHG entries / statements; Puro shows facility / monitoring period / audit package; Gold Standard / DND show their own packs. Do not fake Puro as “GHG statement”. |
| **2** | **Whole system runnable by agentic AI commands** | Anything a button can do, a command can do. User picks **Manual** or **Commands**. The agent is a planner over a versioned command catalog, not a free-chat sidekick. |
| **3** | **Data check in three scenarios** | **3.1 Defined rules** (detect + correct). **3.2 ML anomaly** HU / ST / ML (detect + correct). **3.3 Document check** (AI reads evidence; models trained on reviewer comments). Then registry methodology validation and submit. |

### 2.3 Canonical pipeline (from the owner diagram)

```text
Input: The MRV Data
  • Standardized fetched data (folders / files)
  • Injection and emission data
  • Supporting documents: PDF, Word, Excel, images
        │
        ▼
Step 1  Module 1 — DQA                         [data check 3.1]
        Error detection  ← Data error detection rules & thresholds
        Error correction ← Data error correction rules
        → Qualified data for the dMRV process
        │
        ▼
Step 2  Module 2 — Anomaly Detection           [data check 3.2]
        Detect anomaly   ← HU / ST / ML
        Correct anomaly
        → Qualified + cleaned data for the dMRV process
        │
        ▼
Step 3  Registry validation
        Registry rules & thresholds for the chosen methodology
        → Verified  |  Not verified — go back and correct data
        │
        ▼
Step 4  Module 3 — Verification & Validation   [data check 3.3]
        Extract data required for V&V from original MRV input
        AI reads documents; reviewer comments are trained and modeled
        All registry document requirements validated
        → Pass to submit to registry  |  Failed — go back and correct documents
        │
        ▼
        Submit to registry (first-GO target: clear V&V in one pass)
```

**In-house version:** single-tenant, **Puro.earth + Isometric**, used for internal testing and training models on proprietary data.

**Commercial version (AWS, Lauren Group):** multi-tenant SaaS, **Puro.earth, Isometric, DND, Gold Standard, and others**.

---

## 3. Architecture principles

### 3.1 Non-negotiable (do not weaken in review)

1. Browser talks only to the **public API** (or Next BFF that uses it). No engine URLs, no registry secrets, no DQ client credentials in the client.
2. **Tenant comes from the verified token**, never from a client-supplied `tenantId`.
3. PostgreSQL **RLS + FORCE** on every tenant-scoped table.
4. DQA / Correction / ML **workers have no public ingress and no RDS**. Jobs are signed SQS envelopes pointing at S3.
5. Every state change writes a **structured audit event** with `sub`, `email`, `tenant_id`, `correlation_id`.
6. Registry **submission** and **ledger** stay separate modules (shared credentials only).
7. Every DQ run stores an **immutable rules + model snapshot** for auditor reproducibility.
8. APIs are **versioned**. Breaking changes require a deprecation window.
9. Infrastructure is **CloudFormation (or later CDK wrapping the same stacks)** in `dev` / `staging` / `prod` accounts. No click-ops.
10. LLM features run on **Bedrock** with guardrails, logging, and human-in-the-loop for anything that affects a submit gate.
11. **UI buttons and the agent call the same command catalog.** The agent cannot skip RBAC, tenancy, or quality gates.
12. **Registry workspace packs own dashboard tabs.** Shared chrome and shared quality/agent surfaces; no single hardcoded tab list for all registries.
13. The three data-check lanes **run in order** (rules → AD → documents after registry methodology validation). Each lane can fail closed and send the operator (or agent) back to correct.

### 3.2 Design heuristics (can be tuned)

- Split a service when it has a **different scale profile, failure domain, or data lifecycle** — not when it has a different folder.
- Prefer **one Aurora cluster, schema-per-service** over database-per-service until an enterprise contract requires isolation.
- Prefer **events over sync HTTP** between domains (DQ completed, findings received, credits issued).
- Keep a **local/in-process execution mode** for DQ in development and as a degraded-mode fallback — same API contract, not a second product.

---

## 4. Target architecture

### 4.1 Logical view

```text
                         CloudFront + WAF
                                │
                    ┌───────────┴───────────┐
                    │  app.*  Next.js Web   │  Manual UI  +  Command palette
                    │  api.*  API Gateway   │
                    └───────────┬───────────┘
                                │ JWT (Cognito) verified
                         ┌──────┴──────┐
                         │  Edge BFF   │  thin: auth context, routing, aggregation
                         └──────┬──────┘
           ┌─────────────┬──────┼──────────┬─────────────┬──────────┬──────────┐
           ▼             ▼      ▼          ▼             ▼          ▼          ▼
      Org/Identity   Ingest   DQ Platform  MRV Core   Registry Hub  Ledger   Agent
           │             │      │              │            │          │     orchestrator
           │             │      ├── DQ Engine  │            │          │          │
           │             │      ├── Correction │            │          │          │
           │             │      ├── ML Engine  │            │          │          │
           │             │      └── V&V Engine │            │          │          │
           └─────────────┴──────┴──────────────┴────────────┴──────────┴──────────┘
                                │
                     EventBridge + SQS/SNS
                     Aurora (schemas) + S3 + Secrets + KMS
                     Audit lake (Firehose → S3)
                     Bedrock (agent tools, document V&V, explanations)
```

### 4.2 Why this is “one platform” and still microservices

| Combined | Still independent |
|----------|-------------------|
| One Cognito pool, one org model, one project ID | DQ / AD / V&V engines scale on queue depth, not HTTP |
| One shell, **registry-specific dashboards** | Registry Hub isolates flaky third-party APIs |
| One command catalog (UI + agent) | Ledger can fail without blocking ingest |
| One audit and event taxonomy | ML and document models deploy without touching MRV |

**Rejected alternatives**

| Alternative | Why not default |
|-------------|-----------------|
| Keep MinRV BFF calling external DataSentinel forever | Duplicate tenancy, mapping, auth, ops; cannot sell one SaaS |
| Embed all DQ rules inside Express | Cannot scale ML/rules independently; violates engine privacy |
| Full Kubernetes (EKS) in V5.1 | Ops cost without a platform team; ECS already matches containers |
| Nano-services (one per Express file) | Distributed monolith, worse latency, harder transactions |
| Rewrite everything in one language | Python is the right runtime for DQ/ML; TypeScript for APIs/UI |

---

## 5. Service catalog

Each service is a **bounded context** with its own schema (or clearly owned tables), API, and deployable.

### 5.1 Platform services

| Service | Runtime | Owns | Sync API | Async |
|---------|---------|------|----------|-------|
| **web** | Next.js 15 on Fargate | Universal shell + registry workspace packs + command palette | none (calls api.*) | — |
| **gateway** | API Gateway HTTP API + JWT authorizer | Routing, throttling, WAF | `/api/v1/*` | — |
| **org-identity** | Node (Nest or modular Express) | Organizations, members, roles, invites, entitlements | users, orgs, RBAC | user.provisioned |
| **audit** | Node + Firehose | Append-only audit, correlation, **command traces** | query audit | consume all domain events |
| **notify** | Lambda | Email, in-app, outbound webhooks | notification prefs | notify.send |
| **agent-orchestrator** | Node + Bedrock Agents / tool loop | Session, planner, tool dispatch, confirmations | `/commands`, `/agent/sessions` | agent.turn.completed |

### 5.2 Data plane

| Service | Runtime | Owns | Notes |
|---------|---------|------|-------|
| **ingest** | Node | Uploads, folder/file trees, column mapping, `readings`, virus-scan | Accepts injection/emission files and mixed documents; never runs quality engines |
| **dq-platform** | Python FastAPI | Orchestrates the **four-step quality pipeline**; stores runs, snapshots, gates | **Only public quality HTTP surface** |
| **dq-engine** | Python worker | **Lane 3.1** — defined error-detection rules & thresholds (28 rules / 8 dimensions) | SQS in, S3 out, no RDS |
| **correction-engine** | Python worker | **Lane 3.1 + 3.2 apply** — deterministic error/anomaly corrections | Human or agent approve still required |
| **ml-engine** | Python worker | **Lane 3.2** — HU / ST / ML anomaly detect (+ learn from approvals) | Replaces `DQA new/`; SageMaker optional in V5.5 |
| **vv-engine** | Python worker + Bedrock | **Lane 3.3** — document V&V: extract, read PDF/Word/Excel/images, score vs registry requirements, train on reviewer comments | No RDS; models and findings on S3 |

### 5.3 MRV plane

| Service | Runtime | Owns | Notes |
|---------|---------|------|-------|
| **mrv-core** | Node | Projects, reporting periods, canonical records, LCA/quant, emission factors, methodology templates | Holds **shared** carbon facts; registry-specific objects live behind adapters |
| **evidence** | Node | Documents, required-doc checklists, signed upload URLs, V&V case files | Feeds vv-engine; stores reviewer comments for training |
| **registry-hub** | Node | `registry_connections`, adapters, **workspace packs**, outbound calls, inbound webhooks, **Step 3 methodology validation** | Isolates Isometric / Puro / GS / DND / Verra |
| **lifecycle** | Node | Submission state machine, findings, VVB threads, sandbox flags | Consumes registry webhooks; drives UI lifecycle strip |
| **ledger** | Node | Inventory, deliver, transfer, retire, issuance bridge | Separate from submission |

### 5.4 What does *not* become its own service (yet)

Keep inside **mrv-core** until scale or team split forces a cut:

- Calculation / formula evaluator / methodology YAML
- Compliance engine (reversals, uncertainty, radiocarbon)
- GHG report PDF generation (can move to a worker queue inside mrv-core)

Keep as **library**, not service:

- `RegistryWorkspacePack` + `RegistryManifest` TypeScript types (web + registry-hub)
- `CommandCatalog` types (web + agent-orchestrator + every service)
- DQ / AD / V&V event and OpenAPI contracts
- Auth context / RLS session helper

### 5.5 Mapping from today’s folders

| Today | V5 home |
|-------|---------|
| `Backend/service/userService.js`, Cognito | org-identity |
| `tenants` / `user_tenants` / projects | org-identity + mrv-core |
| `measurementService`, `s3Service`, monitoring batch ingest | ingest |
| `datasentinel/*`, `localDqEngine`, `batchDqService`, `preflightService` | dq-platform (+ local execution mode) |
| `DQA new/` FastAPI | ml-engine |
| `dqaAnomalyService.js` | gone (web → dq-platform only) |
| calculation/*, LCA, emission factors | mrv-core |
| `documentService` | evidence + vv-engine |
| `isometric*`, `puro*`, `registryCredentials` | registry-hub |
| Floating chat / `aiRecommendationService` | agent-orchestrator (commands, not free chat) |
| `lifecycleService`, parity VVB/issues | lifecycle |
| `ledger/**`, `issuancePoller` | ledger |
| `auditLogger.js` | audit |
| Frontend `/process` | deleted after V5.3 parity |
| Frontend `/v3`, `/ledger`, `/r/...` | web (single IA) |

---

## 6. Multi-tenant SaaS model

### 6.1 Canonical identity

```text
Organization (tenant)          ← UUID, legal name, billing, residency, tier
  ├─ Members                   ← Cognito sub + org role
  ├─ Entitlements              ← standard | advanced_dq | dedicated_db | ...
  ├─ Registry connections      ← per registry, sandbox|live, encrypted secrets
  └─ Projects
        └─ bound to exactly one registry connection
              └─ Periods → Entries → Evidence → DQ runs → Statements → Submissions → Credits
```

Replace `tenants.industry UNIQUE` immediately. Two companies in “DAC” must never share a tenant.

**DECISION D6:** Organization UUID is the tenant. Industry becomes a tag, not a key.

### 6.2 Isolation tiers (commercial packaging)

| Tier | Isolation | Who |
|------|-----------|-----|
| **Standard** | Shared Aurora + shared schema + RLS | Default SaaS |
| **Advanced DQ** | Same data plane; extra DQ APIs/UI | Expert tenants (Approach C) |
| **Enterprise isolated** | Dedicated Aurora (or dedicated cluster) in same account/VPC | Contracts that require physical isolation |
| **Sovereign** (later) | Dedicated AWS account via Organizations | Data residency / procurement outliers |

Do not build schema-per-tenant (Option B in the AWS target doc). It is the worst of both worlds for migrations.

### 6.3 Request authentication path

```text
Cognito User Pool
  Pre Token Generation Lambda injects:
    custom:org_id, custom:roles[], token_use
        ↓
API Gateway JWT authorizer (JWKS, iss, aud, exp)
        ↓
Service middleware:
  - reject if org_id missing
  - SET LOCAL app.tenant_id / app.user_id / app.roles
  - ignore any body/query tenantId
        ↓
RLS enforces row access
```

Cross-org users (consultancies): org switcher issues a **new token** (or exchange endpoint) for the selected org. Do not send `orgId` as a spoofable path parameter without matching the token.

URL shape (from product redesign, adopted):

```text
/o/:orgId/p/:projectId/...
```

`orgId` in the path is for **routing and deep links**. Authorization still uses the token. If they mismatch → 403.

### 6.4 RBAC (start simple, policy-ready)

| Role | Typical rights |
|------|----------------|
| Owner | Billing, delete org, transfer ownership |
| TenantAdmin | Members, registry connections, Advanced DQ if entitled |
| ProjectManager | Create projects, submit, manage periods |
| Analyst | Edit data, run DQ, cannot connect registries |
| Viewer | Read |
| Verifier | Assigned submissions + findings only (V5.4+) |
| SuperAdmin | Platform ops; break-glass MFA + tagged audit |

Deny by default. Encode as a policy table `(role, action, resource)` so we can grow toward ABAC (project-level grants) without rewriting middleware.

### 6.5 Quotas and noisy-neighbor control

Per organization, enforced at gateway + queue:

- API RPS and burst
- Concurrent DQ runs
- Max raw file size and monthly ingest GB
- Registry outbound call rate (protect partner APIs)
- LLM token budget (Bedrock) for **agent + V&V**

---

## 7. Multi-registry: universal shell, different dashboards

**Override of the V3 redesign.** A capability manifest that only relabels the *same* tabs is not enough. Registries do not share an object model (Isometric GHG statement ≠ Puro audit package). V5 therefore uses:

```text
┌─────────────────────────────────────────────────────────────────┐
│  UNIVERSAL SHELL (same for every registry)                      │
│  Org picker · Project picker · Manual | Agent toggle            │
│  Quality pipeline (3 lanes) · Agent command bar · Ledger link   │
│  Sandbox/Live chip · User · Settings                            │
├─────────────────────────────────────────────────────────────────┤
│  REGISTRY WORKSPACE PACK (tabs change here)                     │
│  Loaded from registry-hub when the project’s connection is set  │
│  Isometric tabs  ≠  Puro tabs  ≠  Gold Standard tabs  ≠  DND    │
└─────────────────────────────────────────────────────────────────┘
```

### 7.1 What stays universal (never cloned per registry)

| Surface | Why it is shared |
|---------|------------------|
| Login, org, members, billing | Tenancy, not methodology |
| Project list / portfolio | Cross-registry “needs attention” |
| **Quality** tab (lanes 3.1 / 3.2 / 3.3 + Step 3 status) | Same pipeline for all registries; rules/templates are parameterized |
| **Agent** command bar / session | Same catalog; tools are scoped to the active registry pack |
| Evidence locker (files themselves) | Storage is shared; *required docs* come from the pack |
| Ledger | Post-issuance, separate module |
| Settings → Registry connections | Connect Isometric / Puro / GS / DND / … |

### 7.2 What changes when you choose a registry (dashboard tabs)

Each connected registry publishes a **workspace pack**: an ordered list of tabs, routes, and components. Switching registry (or opening a project bound to another registry) **replaces the tab bar**.

```typescript
interface RegistryWorkspacePack {
  id: 'isometric' | 'puro' | 'verra' | 'gold_standard' | 'dnd';
  displayName: string;
  terminology: Record<string, string>;      // labels only
  primaryContext: 'project' | 'facility' | 'programme';
  tabs: Array<{
    id: string;
    label: string;
    route: string;                          // /o/:orgId/p/:projectId/<route>
    component: string;                      // registered in the web app
    requiredRole?: string;
  }>;
  quality: {
    methodologyRuleSetId: string;           // Step 3
    documentRequirementSetId: string;       // Lane 3.3
  };
  supports: {
    sandbox: boolean;
    webhooks: boolean;
    documentUpload: 'signed_url' | 'multipart';
  };
}
```

**Adding a registry** = adapter (API) + workspace pack (tabs) + methodology rule set + document requirement set. Do **not** stretch Isometric screens over Puro.

#### Example — Isometric pack (illustrative)

Overview · Monitoring / GHG entries · Quantification (LCA) · Project emissions · Evidence · Quality · Statements · Submissions

#### Example — Puro.earth pack (illustrative)

Overview · Facility · Monitoring periods · Frameworks & models · Evidence requests · Quality · Audit package · Submissions

#### Example — Gold Standard / DND packs

Defined when the adapter is scoped. Tabs follow that registry’s nouns (e.g. monitoring report, impact statement). Until the pack exists, the registry is `comingSoon` in Settings — never a fake Isometric clone.

### 7.3 Binding rules

- A **project is bound to exactly one registry connection** (sandbox or live).
- The top bar shows that registry as context. Changing registry means changing project (or cloning), not swapping tabs on the same project mid-flight.
- URL: `/o/:orgId/p/:projectId/{tab}` where `{tab}` is **pack-defined**. Unknown tabs 404.
- Shared Quality and Agent routes are always registered *in addition to* pack tabs (or as pinned tabs in the shell).

### 7.4 Adapter contract (API layer — still required)

Workspace packs are UI. Adapters remain the five interactions:

| ID | Interaction | Direction |
|----|-------------|-----------|
| I1 | Data submission | Platform → Registry |
| I2 | Status updates | Registry → Platform (webhook preferred, poll fallback) |
| I3 | Validation / pre-screen / **Step 3 methodology rules** | Bidirectional |
| I4 | Verification outcome | Registry/VVB → Platform |
| I5 | Issue / finding management | Bidirectional |

Plus: `connect`, `listProjects` (or facilities), `workspacePack()`, `methodologyRuleSet()`, `documentRequirementSet()`.

### 7.5 Registry rollout

| Version | Registry | Bar |
|---------|----------|-----|
| V5.3 | **Isometric** | Full pack + adapter, sandbox/live, webhooks, findings, issuance bridge |
| V5.4 | **Puro.earth** | **Different tabs**; dMRV Connect (facility, period, audit package); partner auth |
| V5.4 | **Gold Standard** and/or **DND** | Pack + adapter as far as APIs allow; honest `comingSoon` flags otherwise |
| V5.5 | **Verra** and further | Same pattern: new pack, no rewrite of the shell |

**In-house (D17):** ship Isometric + Puro packs first; use proprietary data to train AD and V&V models.

**Commercial:** enable additional packs per entitlement, same shell.

Submission and ledger adapters stay **separate** even when they share Settings credentials.

### 7.6 Canonical vs registry IDs

Keep dual IDs everywhere:

- `project_id` (platform UUID) + `external_id` (e.g. `prj_…`, Puro facility id)
- Same for pack-specific objects, submissions, documents

Lifecycle, quality runs, commands, and audit **always** key off platform IDs. Registry IDs are adapter concerns.

---

## 8. Three-lane data check (and the fourth gate)

V5 does **not** blend “quality” into one score. It implements the owner diagram as four ordered steps. The three **data-check scenarios** are lanes 3.1, 3.2, and 3.3.

```text
MRV data (files + injection/emission + PDF/Word/Excel/images)
    →  3.1  DQA rules (detect + correct)           Module 1
    →  3.2  Anomaly HU/ST/ML (detect + correct)    Module 2
    →  Step 3  Registry methodology rules
    →  3.3  Document V&V (AI + reviewer training)  Module 3
    →  Submit
```

Failure at any step returns the operator **or the agent** to the correction surface for that step. Target: **first-GO** — the package that leaves MinRV should clear V&V without a bounce.

### 8.1 Lane 3.1 — defined rules (Module 1 DQA)

| | |
|--|--|
| **Question** | Are the tabular / time-series values complete, consistent, in range, and internally valid? |
| **Engine** | `dq-engine` (DataSentinel 28 rules / 8 dimensions as the starting library) |
| **Config** | Detection rules & thresholds; correction rules (interpolate, ffill, exclude, …) |
| **Output** | Qualified dataset + violation list + optional correction suggestions |
| **Gate** | Hard gates (e.g. broken timestamps) fail closed |

Corrections are **never auto-applied** to registry-bound data until Analyst/Agent confirms (audited). Advanced DQ (Approach C) may retune thresholds inside a template; it may not delete hard gates.

### 8.2 Lane 3.2 — ML anomaly detection (Module 2 AD)

| | |
|--|--|
| **Question** | After rules pass, what still looks physically / statistically wrong? |
| **Engine** | `ml-engine` — **HU** (heuristic) + **ST** (statistical) + **ML** (deep learning / LSTM and successors) |
| **Config** | Per-methodology / per-project models; trained in-house on proprietary data (D17) |
| **Output** | Anomaly list with what / why / confidence / where-to-fix; correction suggestions |
| **Gate** | High-severity anomalies block; medium warn (calibrate false positives, then tighten) |

This is the current `DQA new/` FastAPI path, promoted from sidecar to a first-class ordered step **after** rules, not in parallel as a competing product.

### 8.3 Step 3 — registry methodology validation (not a “data quality” lane, still a gate)

| | |
|--|--|
| **Question** | Do injection/emission (and derived) values meet **this registry + this methodology** rules and thresholds? |
| **Engine** | `registry-hub` using the pack’s `methodologyRuleSetId` (plus mrv-core calculations) |
| **Output** | Verified (green) or Not verified — go back and correct data (red) |
| **Gate** | Blocks Step 4 and submit |

Same conceptual step for every registry; **different rule packs** (Isometric protocol ≠ Puro framework ≠ GS methodology).

### 8.4 Lane 3.3 — document check (Module 3 V&V)

| | |
|--|--|
| **Question** | Is the evidence package complete, consistent, and ready for VVB / registry review on the **first** submission? |
| **Engine** | `vv-engine` + Bedrock; inputs from `evidence` |
| **Does** | Extract required fields from PDF / Word / Excel / images; check against the pack’s document requirement set; read reviewer comments historically and **train/model** them so the next run predicts likely VVB findings |
| **Output** | Pass to submit (green) or Failed — go back and correct documents (red) + reviewer-style comments |
| **Gate** | Blocks submit |

Human reviewer comments (internal QA and later real VVB findings) are stored as training labels. Models improve in-house first (D17), then per-tenant in commercial with isolation.

### 8.5 Combined submit gate

`canSubmit` is true only if:

1. Lane 3.1 gate passed (or audited override)
2. Lane 3.2 high-severity clear (or audited override)
3. Step 3 registry methodology verified
4. Lane 3.3 document V&V passed
5. No open critical findings from a previous registry round-trip
6. Registry connection is the intended sandbox/live mode

Override always writes audit + reason. The agent uses the **same** `canSubmit` command; it cannot submit around the gate.

### 8.6 Dataset kinds

| Kind | Scope | Lane |
|------|-------|------|
| `raw_readings` / injection-emission tables | monitoring batch | 3.1 then 3.2 |
| `certify_snapshot` / registry snapshot | project/period | Step 3 |
| `evidence_bundle` | documents | 3.3 |

Do not send per-timestamp rows to registries. Raw stays on the platform; registries receive aggregated, gated totals / audit packages as the pack requires.

### 8.7 Hard rules (quality workers)

- Only **dq-platform** (and agent-orchestrator calling it) is reachable for quality HTTP
- `dq-engine`, `correction-engine`, `ml-engine`, `vv-engine` have **no public ingress and no RDS**
- Jobs are signed SQS envelopes pointing at S3; `job_id == run_id`
- Every run stores an **immutable snapshot** (rules, model ids, document-requirement version)
- 202 + poll or webhook; never pretend AWS quality jobs are synchronous

---

## 8A. Agentic command plane (dual control)

**DECISION D15.** The product has two equivalent front doors:

| Mode | Who | How |
|------|-----|-----|
| **Manual UI** | Analyst clicks tabs, forms, gates | Each button dispatches a **command** |
| **Commands / Agent** | Analyst types or talks; agent plans a sequence | Agent invokes the **same commands** |

There is no “UI-only” capability and no “agent-only” backdoor.

### 8A.1 Command catalog (source of truth)

Every mutating or quality action is a versioned command, for example:

```text
ingest.upload_tree
ingest.map_columns
quality.run_dqa                 # lane 3.1
quality.apply_dqa_corrections
quality.run_anomaly             # lane 3.2 HU/ST/ML
quality.apply_anomaly_corrections
quality.run_registry_validation # Step 3
quality.run_document_vv         # lane 3.3
quality.get_gates
mrv.upsert_period
mrv.calculate
evidence.upload
registry.submit
registry.reply_finding
ledger.retire
agent.run_pipeline              # composite: 3.1 → 3.2 → Step 3 → 3.3 → (optional submit)
```

- OpenAPI + JSON Schema per command (idempotency key, org/project scope, dry-run flag)
- RBAC evaluated **inside** the command handler, not only in the UI
- High-risk commands (`registry.submit`, apply corrections, live mode) require **explicit confirmation** (UI modal or agent “confirm: yes”)
- Every execution writes `audit` with `actor_type: user | agent`, `command_id`, `args_hash`, `result`

### 8A.2 Agent runtime

```text
User utterance / slash-command
    → agent-orchestrator (Bedrock tool-calling loop)
    → plan (visible to user)
    → tool = command
    → domain services
    → stream progress on Quality / workspace tabs
```

Rules:

- The model **never** talks to registries, S3, or engines directly
- Tools are the command catalog only (allow-list)
- Prompt-injection defences; no tool that dumps secrets or other orgs
- Token / step budget per org (FinOps)
- Composite `agent.run_pipeline` stops at the first failed gate and asks the user what to do (fix / override / abort)
- In-house: use proprietary runs to improve tool-use and V&V models before commercial

### 8A.3 UX

- Persistent **Manual | Agent** control in the universal shell
- Command palette (`⌘K`) lists catalog entries (works in Manual mode too)
- Agent panel: plan, tool calls, artifacts, “open this tab” deep links into the **current registry pack**
- Floating chat today is replaced by this panel in V5.3 (Bedrock, not Azure)

### 8A.4 What “whole system functionality” covers

If it is in the workspace pack, Quality, Settings (non-billing), or Ledger for that org, it has a command. Billing and break-glass SuperAdmin stay **manual + MFA** (agent may *explain*, not execute).

---

## 9. AWS infrastructure (production)

Build on V2/V4 stacks; **do not start a third parallel snowflake**. Extend them to multiple ECS services, queues, and API Gateway.

### 9.1 Accounts and environments

```text
AWS Organizations
  ├─ management (billing, SCPs, CloudTrail org trail)
  ├─ shared-services (optional: ECR, artifacts)
  ├─ minrv-dev
  ├─ minrv-staging
  └─ minrv-prod
```

Region: **eu-west-1**. DR: **eu-central-1** from V5.5 (Aurora snapshot copy, S3 replication, Route53 failover runbook).

### 9.2 Network

Unchanged from target AWS architecture:

- Multi-AZ VPC: public (ALB/NAT) / private app / private data (no IGW)
- VPC endpoints: S3, ECR, Logs, Secrets, STS, KMS, Bedrock (where available)
- Security groups by service; data subnets only accept Aurora/Redis from app SGs

### 9.3 Compute

| Workload | Where |
|----------|--------|
| web, org-identity, ingest, mrv-core, evidence, registry-hub, lifecycle, ledger, dq-platform, **agent-orchestrator** | ECS Fargate + ALB or API Gateway VPC Link |
| dq-engine, correction-engine, ml-engine, **vv-engine** | ECS Fargate **private**, scaled on SQS depth |
| notify, webhook ingress verify, pre-token, scheduled pollers | Lambda |
| Heavy training (optional V5.5) | SageMaker Training + model registry; inference still on ml-engine / vv-engine or SM endpoint |

Autoscaling: CPU/ALB for APIs; `ApproximateNumberOfMessagesVisible` for workers.

### 9.4 Data stores

| Store | Use |
|-------|-----|
| **Aurora PostgreSQL Serverless v2** | System of record; RDS Proxy; 35-day PITR |
| **ElastiCache Redis** | Rate limits, run-status cache, session-ish flags — not source of truth |
| **S3** | Raw uploads, DQ datasets, violations JSON, models, documents, log archive (Object Lock) |
| **S3 + Glue + Athena** | Analytics / tenant usage (optional V5.4) |
| **Secrets Manager** | DB, Cognito secrets, registry credentials, HMAC keys; rotation |
| **KMS CMKs** | Data, logs, backups — separate keys per concern |

**DECISION D9:** do not introduce Timestream in V5.1. Partition `readings` by `org_id` + month; offload cold raw to S3. Revisit if p95 period queries miss SLO.

### 9.5 Edge and API

```text
Route53
  app.{env}.minrv...  → CloudFront → ALB → web
  api.{env}.minrv...  → API Gateway → JWT authorizer → services
```

Host split avoids Next.js `/api/chat` colliding with backend `/api/*` (already documented in the frontend AWS plan).

WAF: AWS managed rules + rate limits + geo/IP as required. Bot control on login.

### 9.6 Events

**Amazon EventBridge** as the platform bus. Durable work on **SQS + DLQ**.

Core event names (stable):

```text
org.created
project.created
dataset.uploaded
command.executed
agent.session.started
dq.run.requested
dq.run.completed
dq.gate.failed
ad.run.completed
correction.completed
registry.methodology.verified
registry.methodology.failed
vv.run.completed
evidence.validated
statement.submitted
registry.finding.received
registry.status.changed
credits.issued
audit.recorded
```

Services publish facts, not “please update UI”. UI uses poll, SSE, or AppSync later; start with poll + optional SSE on lifecycle (already exists).

### 9.7 CI/CD

- GitHub Actions OIDC → per-account deploy roles (already sketched)
- App: build image → ECR → ECS rolling or blue/green
- Infra: Change Sets + manual approval staging/prod
- Contract tests against OpenAPI on PR
- `cfn-lint`, `cfn-guard`, Checkov, SAST, container scan (Inspector)
- SBOM + license policy (SRS gap)

### 9.8 Security baseline (from target AWS doc, required)

GuardDuty, Security Hub, Config, Inspector, IAM Access Analyzer, AWS Backup, CloudTrail org trail, immutable S3 log archive.

---

## 10. Data architecture

### 10.1 Schema-per-service on one cluster (default)

```text
Aurora cluster
  schema org          — organizations, members, roles, entitlements
  schema ingest       — batches, files, readings, mappings
  schema dq           — datasets, rules, runs, AD runs, violations meta, corrections
  schema mrv          — projects, periods, registry-neutral facts, lca, factors
  schema evidence     — documents, validation results, reviewer comments (training labels)
  schema registry     — connections, workspace pack ids, external id maps, webhook receipts
  schema lifecycle    — submissions, findings, stage history
  schema ledger       — inventory, movements
  schema agent        — sessions, plans, command traces (or stream-only)
  schema audit        — audit_events (or stream-only + query index)
```

Cross-schema joins in the database are **forbidden**. Compose in the application or via events. If a screen needs a projection (portfolio “needs attention”), build a **read model** in mrv or a small `query` schema updated by events.

### 10.2 RLS pattern (every tenant table)

```sql
ALTER TABLE mrv.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE mrv.projects FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON mrv.projects
  USING (org_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (org_id = current_setting('app.tenant_id', true)::uuid);
```

Session variables set with `SET LOCAL` at transaction start (RDS Proxy safe).

Platform SuperAdmin uses a **separate DB role** that bypasses RLS, never the app role.

### 10.3 Object layout

```text
s3://minrv-{env}-data/
  org/{org_id}/project/{project_id}/
    raw/{batch_id}/
    dq/{run_id}/
    ad/{run_id}/
    evidence/{doc_id}/
    vv/{run_id}/
    models/...
```

SSE-KMS. Bucket keys. No public ACLs. Pre-signed URLs short-lived.

### 10.4 Methodology and reference data

- Methodology schemas (YAML) versioned in git **and** published as versioned rows (`methodology_id` + `version`)
- Emission factors (UAE/Oman sets) become versioned reference data, not loose JSON in a container
- DQ rule templates keyed by methodology + version

A run and a calculation must record **which versions** they used.

---

## 11. API design

### 11.1 Public HTTP

Single versioned surface:

```text
https://api.../api/v1/
  /orgs
  /orgs/{orgId}/projects
  /orgs/{orgId}/projects/{projectId}/workspace   ← returns RegistryWorkspacePack
  /orgs/{orgId}/projects/{projectId}/batches
  /orgs/{orgId}/projects/{projectId}/quality/dqa
  /orgs/{orgId}/projects/{projectId}/quality/anomaly
  /orgs/{orgId}/projects/{projectId}/quality/registry-validation
  /orgs/{orgId}/projects/{projectId}/quality/documents
  /orgs/{orgId}/projects/{projectId}/quality/gates
  /orgs/{orgId}/projects/{projectId}/periods
  /orgs/{orgId}/projects/{projectId}/evidence
  /orgs/{orgId}/projects/{projectId}/submissions
  /orgs/{orgId}/commands                         ← dual-control entry
  /orgs/{orgId}/agent/sessions
  /orgs/{orgId}/ledger
  /orgs/{orgId}/settings/registries
```

Internally, gateway routes to services. Clients do not see 10 base URLs.

Idempotency-Key on all creates (uploads, runs, submits). Pagination cursors everywhere. Problem+JSON errors.

### 11.2 Partner / machine auth

- User JWT for the product UI
- **M2M client credentials** for tenant ETL and future partners, scoped to one org
- Registry inbound webhooks: signature, timestamp, replay cache, idempotent upsert

### 11.3 OpenAPI

- One **platform** OpenAPI (what the web and the agent use) — **commands are first-class**
- One **dq-platform** OpenAPI (internal, contract-tested) — evolve from `datasentinel-platform-api.openapi.json`
- Registry adapter interfaces + **workspace pack JSON** as TypeScript, not ad-hoc fetchers

---

## 12. Frontend / product (V5 web)

Universal shell + **registry workspace packs** + dual control. The V3 product redesign’s IA is reused for chrome and Isometric’s first pack only.

| Rule | Detail |
|------|--------|
| One app | Next.js App Router; Ant Design + existing V3/Ledger tokens |
| Universal chrome | Org, project, Manual/Agent toggle, Quality, Agent bar, sandbox chip, user |
| **Tabs from the pack** | `GET .../workspace` drives the dashboard tab bar. Isometric ≠ Puro ≠ GS |
| No `/process` | After V5.3 checklist |
| Org in URL | `/o/:orgId/p/:projectId/{packTab}` |
| Quality is a first-class surface | Three lanes + Step 3 status, not a buried wizard step |
| Dual control | Every primary action has a command; palette + agent panel |
| Advanced DQ | Feature-flagged, entitlement-checked (Approach C) |
| Agent | Bedrock via **agent-orchestrator**; never browser → model; never Azure |
| Tokens | Prefer httpOnly secure cookies or BFF session over long-lived `localStorage` JWTs (migrate in V5.1) |

Pinned vs pack tabs (recommended):

```text
[ Overview* ] [ ...pack tabs... ] [ Quality* ] [ Submissions* ]
* Overview/Quality/Submissions may be pack-customized but always present
```

Do not implement `if (registry === 'isometric')` inside shared layout. Register components in a pack map:

```text
packs/isometric/tabs.ts
packs/puro/tabs.ts
packs/gold_standard/tabs.ts
packs/dnd/tabs.ts
```

---

## 13. Observability, SLOs, FinOps

### 13.1 Telemetry

OpenTelemetry from every service → X-Ray / CloudWatch (or AMP/Grafana later).

Every log/trace attribute: `correlation_id`, `org_id`, `sub`, `service`, `route`.

Dashboards: gateway 4xx/5xx, p95 latency, DQ queue depth, DLQ, Aurora ACU, registry error rate, Bedrock throttles, WAF blocks, auth failures.

### 13.2 Initial SLOs (tune in review)

| SLO | Target |
|-----|--------|
| API availability (gateway 5xx) | 99.9% monthly (prod) |
| Interactive API p95 | < 400 ms (non-DQ) |
| DQ run (p95, ≤50k rows) | < 3 minutes queued+compute |
| AD run (p95, same size) | < 5 minutes |
| Document V&V (p95, ≤20 files) | < 10 minutes |
| Agent tool step | < 2 seconds overhead on top of the command |
| Ingest upload ack | < 2 seconds |
| RPO / RTO (prod, regional) | 5 min / 1 hour (V5.5 tightens DR) |

Error-budget alerts, not only CPU alarms.

### 13.3 FinOps

- Mandatory tags: `Environment`, `Service`, `OrgCostCenter`, `Version`
- AWS Budgets per account
- Non-prod scale-to-zero / scheduled shutdown
- S3 lifecycle: hot → IA → Glacier for raw files per policy
- Aurora min ACU low in dev; Redis node type small until proven

---

## 14. Five-version delivery plan

Each version is a **shippable platform**, not a pile of tickets. Do not start N+1 until N meets its exit criteria.

Suggested duration is planning, not a commitment. Adjust after you edit the decision register.

```text
V5.1 Foundation ──▶ V5.2 Quality plane ──▶ V5.3 MRV + Agent ──▶ V5.4 Multi-registry packs ──▶ V5.5 SaaS scale
     identity              3 lanes + gates        Isometric pack           Puro + GS/DND              enterprise
     RLS / gateway         commands exist         dual control live        different dashboards       DR / billing
```

### Version 5.1 — Platform foundation

**Goal:** a secure multi-tenant substrate on AWS that the current app (still mostly modular) can run on.

**In**

- Organization model migration (`industry` uniqueness removed)
- Cognito Pre Token Generation: `org_id`, `roles`
- JWKS verification; stop trusting client `tenantId`
- AuthZ middleware (deny by default on new routes; wrap legacy)
- Aurora + RDS Proxy (if not already cut over) + RLS on core tables
- API Gateway or host-split ALB `app.` / `api.`
- Structured audit envelope fix
- EventBridge bus + correlation IDs
- Cookie/BFF session design (or hardened token storage)
- Observability baseline (OTel, dashboards, WAF)
- Command catalog v0 (HTTP only; agent UI can wait)
- Protect `/api/users` and all admin surfaces

**Out**

- New DQ engines
- Puro production
- Deleting `/process`

**Exit criteria**

- Cross-tenant read/write tests fail closed under RLS
- Forged JWT rejected
- Audit rows contain Cognito `sub` + `org_id`
- V3 + ledger still work on the new identity

**Risk:** lockout from bad claim injection → keep DB tenant lookup as time-boxed fallback.

---

### Version 5.2 — Unified three-lane quality plane

**Goal:** MinRV and DQA are one platform domain. The owner pipeline runs as ordered gates.

**In**

- Deploy **dq-platform + dq-engine + correction-engine** (lane 3.1)
- Deploy **ml-engine** from `DQA new/` as lane 3.2 (HU / ST / ML) **after** rules, not as a parallel product
- Map `org_id` + `project_id` natively — no side mapping table to a foreign tenant
- Replace MinRV BFF client-credentials-to-external-DQ with **in-network** calls or events
- `localDqEngine` retained only as `inprocess` mode for 3.1
- Methodology DQ templates + seed-on-project-create
- Provenance required for applied GHG / injection-emission inputs
- Command implementations: `quality.run_dqa`, `quality.run_anomaly`, `quality.apply_*`
- Quality UI: three-lane status (documents can still be checklist-only this version)

**Out**

- Full vv-engine training loop (scaffold OK)
- Full agent planner UI
- SageMaker

**Exit criteria**

- External DataSentinel host vars gone in prod
- Lane 3.1 then 3.2 is the only path to “qualified + cleaned”
- Submit gate reads quality runs (3.1 / 3.2 minimum)
- Engines have no RDS and no public ALB
- Load test: concurrent runs for N tenants without cross-talk

**Risk:** behavior drift vs local engine → golden fixtures from today’s `tests/monitoring`.

---

### Version 5.3 — Isometric workspace + agent dual control

**Goal:** first full registry pack, dual Manual/Agent control, document V&V lane, delete `/process`.

**In**

- Extract **ingest**, **mrv-core**, **evidence**, **lifecycle**, **agent-orchestrator**
- **Isometric workspace pack** (different tabs from the future Puro pack)
- Step 3 methodology validation for Isometric protocols
- **vv-engine** lane 3.3: read PDF/Word/Excel/images against Isometric document requirements; store reviewer comments
- Web: universal shell, Manual | Agent toggle, command palette, agent panel (Bedrock)
- Composite command `agent.run_pipeline`
- URL scheme `/o/:orgId/p/:projectId/{packTab}`
- Parity checklist vs `/process`, then **delete `/process`**
- Optimistic concurrency on project/period aggregates

**Out**

- Second registry pack live
- Billing

**Exit criteria**

- Same action works from a button and from a command (spot-check catalog)
- E2E Manual **and** Agent: ingest → 3.1 → 3.2 → Step 3 → 3.3 → submit (Isometric sandbox)
- Agent cannot submit if any gate is red
- No dual UI for the Isometric pack vs leftover wizard

**Risk:** dual-write during extract → strangler façade on `/api/v1` with old routes as adapters.

---

### Version 5.4 — Multi-registry workspace packs

**Goal:** choosing another registry loads **another dashboard**, not relabeled Isometric tabs.

**In**

- **registry-hub** as its own service if not already
- **Puro.earth workspace pack** (facility, monitoring period, frameworks, audit package) + dMRV Connect adapter + partner auth
- **Gold Standard and/or DND pack** as far as APIs allow; otherwise Settings `comingSoon`
- Verra pack only if an adapter is real; no fake GHG-statement UI
- Webhook receiver (verify, replay, idempotency) + poll fallback
- Ledger live issuance bridge (Isometric; Puro CORC when available)
- Per-tenant registry rate limits
- V&V document requirement sets **per pack**; continue training on in-house + sandbox comments
- Advanced DQ overlays (entitlement) — limited thresholds
- Usage metering events (for later billing)

**Out**

- Dedicated-DB tier (can start design)

**Exit criteria**

- Switching a Puro project vs an Isometric project **changes the tab bar**
- Quality lanes and Agent remain in the shell for both
- Findings inbox works per pack
- Ledger does not call certify / dMRV submit APIs
- No `if (registry === 'isometric')` in `layout.tsx`

**Risk:** Puro production-only API — feature flag writes; explicit confirm on live submit.

---

### Version 5.5 — SaaS scale and enterprise

**Goal:** operate as a commercial multi-tenant platform.

**In**

- Entitlements + billing (Stripe or AWS Marketplace — **DECISION**)
- Enterprise dedicated Aurora tier
- Cross-region DR runbook tested
- SageMaker (or Bedrock batch) for AD and V&V model training at scale
- Partner M2M API + developer portal (OpenAPI + command catalog)
- WCAG 2.1 AA pass
- SOC 2 / ISO 27001 control evidence pack (even if certification is later)
- Query/read-model service if portfolio dashboards load the OLTP too hard
- Data residency controls documented and enforced (eu-west-1 default)

**Out**

- Unbounded custom methodology compilers unless sold

**Exit criteria**

- Chaos: kill dq-engine, ingest still accepts, submit correctly blocks
- Tenant offboarding: crypto-shred S3 prefixes + DB purge job
- DR failover rehearsal recorded
- Cost per tenant dashboard

---

## 15. Keep / rewrite / retire

| Item | Fate |
|------|------|
| V3 shell, hooks, ledger tokens | **Keep and generalize** |
| Isometric client + parity lifecycle | **Keep**, wrap as adapter |
| Monitoring batch pipeline | **Keep**, move to ingest + dq-platform |
| DataSentinel OpenAPI + engines | **Keep as internal services** |
| FastAPI detectors | **Rewrite into ml-engine** job API (logic reused) |
| Calculation engines | **Keep**, house in mrv-core; add version pinning |
| UAE/Oman emission factors | **Keep**, version in DB |
| Cognito email/password | **Keep**; no Microsoft SSO |
| Floating chat / Azure OpenAI | **Retire**; replaced by agent-orchestrator on Bedrock |
| `/process` wizard | **Retire** in V5.3 |
| Supabase as SoR | **Retire** after Aurora cutover |
| PM2 + single host | **Retire** |
| `mongoose` dependency | **Retire** |
| Microsoft SSO routes | **Stay unmounted / delete** |
| localStorage as tenant oracle | **Retire** |
| Client `x-api-key` static header | **Retire** (WAF + JWT is enough; use M2M for machines) |
| Decode-only JWT | **Retire** in V5.1 |

---

## 16. Migration and cutover

**DECISION D10** assumes we migrate live `minrv.4401.earth` data. If you switch to greenfield, delete this section and keep only schema migrations.

1. **Inventory** tenants, users, projects, S3 prefixes, Isometric mappings, documents, `preflight_runs`
2. **Org remap** — one company ≠ one industry; manual mapping spreadsheet with 44.01
3. **Cognito** — prefer new pool (v2 already greenfield) + invited reset, **or** pool migration; do not run two auth stories forever
4. **Dual running** — V5.1/5.2 can front the same Aurora after cutover; freeze writes on V3 during switch
5. **Reconcile** row counts, hash samples of readings, registry external IDs
6. **Rollback** — DNS back + DB PITR; define RPO
7. **Decommission** PM2 host, Supabase, Azure keys, old DQA URL

Do not migrate `/process` UI state. Migrate data, not wizard step indexes.

---

## 17. Testing strategy

| Layer | What |
|-------|------|
| Contract | OpenAPI + Pact or schemathesis on gateway |
| Isolation | Automated cross-tenant tests (must 403/empty) |
| DQ | Golden datasets (monitoring fixtures + 28-rule fixtures) |
| AD | HU/ST/ML fixtures from `DQA new/` |
| V&V | Document packs with expected pass/fail + comment extraction |
| Agent | Tool-allow-list tests; prompt-injection; gate cannot be skipped |
| Packs | Opening Isometric vs Puro renders different tab ids |
| Adapter | Recorded HTTP fixtures per registry sandbox |
| E2E | Playwright: Maya happy path **Manual and Agent** per pack |
| Load | k6/Gatling: ingest + DQ queue + gateway |
| Chaos | Kill a worker, fill a DLQ, rotate a secret |
| Security | JWKS negative tests, IDOR suite, webhook replay |

---

## 18. Team topology (suggested)

| Stream | Owns | Versions |
|--------|------|----------|
| Platform | gateway, org-identity, audit, IaC, RLS | V5.1 continuous |
| Quality | dq-*, ingest, ml, vv | V5.2–5.3, then harden |
| MRV + Agent | mrv-core, evidence, lifecycle, web packs, agent-orchestrator | V5.3 |
| Registries | registry-hub, workspace packs, ledger bridge | V5.4 |
| SaaS | entitlements, DR, compliance evidence | V5.5 |

Small team: still **version the architecture** this way, but implement with a **modular monolith + extracted workers** (DQ/ML/registry) until headcount justifies more repos. The **service boundaries in §5 stay the same** either way. Repos can be a monorepo with `services/*`.

**DECISION:** default to **one monorepo**, `services/<name>`, shared CI, independent deploy.

---

## 19. Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| Over-splitting services | Slow V5, distributed transactions | Cap at catalog in §5; strangler |
| Under-splitting (new Express god) | Repeat V3 | DQ and registry-hub extracted no later than V5.2/V5.4 |
| Tenant remap from `industry` | Wrong company data merged | Manual org mapping, no automated unique-industry migrate |
| Agent skips a quality gate | Bad credits / failed V&V | Gates evaluated in command handlers; agent tests |
| One tab set for all registries | Unusable Puro/GS UX | Workspace packs; V5.4 exit criterion |
| V&V hallucination | Wrong “pass” on documents | Human confirm; train on reviewer comments; warn-then-block |
| Puro API beta / no UAT | Live accidents | Flags, confirm dialogs, sandbox where possible |
| DQ result drift | Bad credits | Fixtures, warn-then-block, snapshots |
| Registry rate limits | Failed submits | Queue + per-tenant throttle in registry-hub |
| Bedrock/region model availability | Chat/explanations down | Feature flags, cached explanations |
| Live cutover | Data loss | Dual-run, reconcile, PITR |
| Scope: billing + 4 registries + SageMaker in one go | Never ships | Five versions with exit gates |

---

## 20. Success criteria for “V5 is done”

1. One login, one org switcher, one shell — **dashboard tabs change with the registry**.
2. An Isometric project and a Puro project are clearly **different UIs** (tab sets), sharing Quality + Agent + Ledger.
3. The user can complete ingest → 3.1 rules → 3.2 AD → Step 3 registry validate → 3.3 document V&V → submit **by clicking** and **by commands/agent**.
4. The agent cannot submit when any of the three data-check lanes or Step 3 is red.
5. A developer cannot read another tenant’s rows even if they forget a `WHERE org_id`.
6. DQ / AD / V&V scale by adding workers, not by scaling the website.
7. Prod runs on AWS accounts with IaC, WAF, encrypted secrets, command-level audit evidence.
8. `/process`, Azure OpenAI, unverified JWT, and client-supplied tenant are gone.

---

## 21. Open questions (answer in this file)

Copy answers into the decision register at the top.

1. **Greenfield Cognito vs migrate existing users?** (V2 infra assumed greenfield.)
2. **Billing engine?** Stripe / Marketplace / invoice-only for 12 months.
3. **Monorepo vs repo-per-service?** Default monorepo.
4. **NestJS vs continue Express** for Node services? Default: Nest (or Fastify) for *new* services; strangler old Express until V5.3 extract completes.
5. **Advanced DQ in V5.4 or V5.5?** Default V5.4 flag, V5.5 polish.
6. **Public buyer portfolio** — keep, rebuild with expiring tokens, or drop?
7. **Agent autonomy?** Default: plan + confirm on submit/corrections/live. Fully unattended pipeline only in sandbox.
8. **Dedicated-DB enterprise** — promised in sales, or design-only until a contract?
9. **Who operates DataSentinel engines today** — in-house from this repo, or still a sibling monorepo to import?
10. **Accept 99.9% SLO** or stay at SRS 99.5% for V5.1–V5.4?
11. **DND registry** — confirm official name, API, and whether it ships in V5.4 or V5.5.
12. **Document V&V training** — in-house proprietary only vs per-tenant fine-tunes (isolation cost).

---

## 22. Immediate next steps after you edit this plan

1. Fill the **decision register** (D1–D17) and §21 answers.
2. Freeze **service catalog** (§5) and **command catalog** sketch (§8A).
3. Freeze **first two workspace packs** (Isometric tab list, Puro tab list) before frontend work.
4. Write `docs/v5-version-5.1-backlog.md` only after D1–D17 are stable.
5. Do **not** start a sixth parallel UI or a fourth competing DQ product while this plan is open.

---

## Appendix A — Current vs V5 at a glance

| Dimension | V3 today | V5 target |
|-----------|----------|-----------|
| Apps | Next + Express + FastAPI DQA | Web + ~12 services + workers |
| Quality | 3 competing stacks | Ordered lanes: rules → AD → registry validate → document V&V |
| Control | Click-only + floating chat | Dual: Manual UI and agent commands (same catalog) |
| Tenant | `industry` unique, client `tenantId` | Org UUID in JWT + RLS |
| Auth | Decode JWT | JWKS + API Gateway |
| Registry | Isometric-deep, others shallow | **Workspace pack per registry** (different tabs) + adapter |
| UI | Wizard + V3 + Ledger | Universal shell + pack dashboards + Ledger |
| LLM | Azure OpenAI chat | Bedrock agent + V&V |
| DB | Supabase | Aurora + Proxy + RLS |
| Compute | PM2 host | ECS Fargate multi-AZ |
| Events | Ad-hoc pollers | EventBridge + SQS |
| Audit | Often `system`/`unknown` | Mandatory envelope + command traces |
| Deploy | Manual / mixed | OIDC + Change Sets + ECR |

## Appendix B — Related files to update once this is approved

- `AGENTS.md` — tech stack and architecture summary
- `docs/ARCHITECTURE.md` — mark as V3-as-built, point here for target
- `infrastructure/docs/minrv-target-aws-architecture.md` — add service list and EventBridge
- `docs/dmrv-certify-product-redesign.md` — note override: registry-specific workspace packs, not one tab set
- `docs/dqa-integration-approaches-decision.md` — record Approach C + three-lane pipeline if you agree

---

*End of draft (R2). Modify the decision register (including D15–D17), then treat this file as the baseline for V5 implementation.*
