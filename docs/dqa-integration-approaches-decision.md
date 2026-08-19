# DQA integration approaches — team decision brief

**Purpose:** Compare how MinRV (multi-tenant SaaS) should consume the DQA microservice for **data review** and **registry submission readiness**, so the team can pick an integration model.

**Audience:** Product, backend, frontend, and platform owners.

**Status:** Decision draft — not yet committed.

**Grounded in:** [`minrv-dqa-integration.md`](./minrv-dqa-integration.md) · [`TENANCY_AND_AUTH.md`](./TENANCY_AND_AUTH.md) · [`dq-microservice-migration/`](../dq-microservice-migration/) · [`monitoring-raw-data-dqa-plan.md`](./monitoring-raw-data-dqa-plan.md)

---

## Decision question

MinRV must validate monitoring data and evidence **before** packaging for registries (Isometric Certify, Puro, …).

DQA can do that work. The open question is **who owns configuration and complexity**:

| Question | Option A | Option B | Option C |
|----------|----------|----------|----------|
| Who configures rules & models? | MinRV / platform admins | Tenant end-users inside MinRV | Admins by default; advanced tenants opt-in |
| What does the client UI show? | Run → scores → fix → submit | Full DQ lab (rules, train, seed, …) | Simple path + optional “Advanced DQ” |
| Where does DQA live? | Independent microservice | Embedded / exposed inside MinRV | Independent service + thin MinRV surfaces |

---

## Context from the repo (today)

```mermaid
flowchart LR
  subgraph MinRV["MinRV SaaS"]
    T1[Tenant A]
    T2[Tenant B]
    BFF[Backend BFF]
  end

  subgraph DQA["DQA / DataSentinel"]
    API[Platform API]
    Rules[Rules + models]
    Eng[DQA / Correction / AI engines]
  end

  T1 --> BFF
  T2 --> BFF
  BFF -->|client credentials| API
  API --> Rules
  API --> Eng
```

What already exists:

| Piece | Reality in repo |
|-------|-----------------|
| Multi-tenancy | MinRV tenants in Postgres; projects scoped by `tenant_id` |
| DQA Platform | Separate Platform API + private engines (rules, runs, corrections, AI) |
| MinRV consumption | BFF calls DQA; UI never holds DQA secrets |
| Client UX today | Pre-flight + Raw-data wizard show **results** (scores, violations, gate) — not a full rule lab |
| Local fallback | `localDqEngine` when Platform is off |
| ML path | Separate FastAPI service (`DQA new/`) for sensor anomaly detection |

**Hard rule from Platform docs:** MinRV talks only to the Platform API. Engines stay private. Do not put rule engines or model training in the browser.

---

## Approach A — Managed DQA (API consumer, admin-configured)

> **Idea:** DQA stays an independent microservice. Platform / MinRV admins predefine rules and models **per tenant / project**. Client operators only run validation and review outcomes. MinRV UI stays simple.

### How it works

1. Admin (or onboarding playbook) maps MinRV `tenant_id` + `project_id` → DQA project.
2. Admin seeds / tunes rules and trains models **once** for that project (or methodology template).
3. Client uploads data or triggers Pre-flight in MinRV.
4. MinRV BFF calls fixed DQA endpoints: upload → run → report → (optional) corrections.
5. Client sees readiness %, dimension scores, violations, and a pass/fail gate — then fixes data or proceeds to registry submit.

```mermaid
flowchart TB
  subgraph AdminPlane["Admin / Platform ops — not shown to clients"]
    ADM[MinRV or DQA Admin]
    SEED[Seed rules per methodology]
    TRAIN[Train / attach models per project]
    MAP[Map tenant+project → DQA project]
    ADM --> SEED
    ADM --> TRAIN
    ADM --> MAP
  end

  subgraph ClientPlane["Client experience in MinRV"]
    OP[Operator]
    UI["Simple UI<br/>Upload · Run DQA · Review · Submit"]
    OP --> UI
  end

  subgraph Runtime["Runtime"]
    BFF[MinRV BFF]
    DQA[DQA Platform API]
    ENG[Engines — rules + ML]
  end

  MAP --> BFF
  SEED --> DQA
  TRAIN --> DQA
  UI -->|JWT| BFF
  BFF -->|predefined endpoints<br/>client credentials| DQA
  DQA --> ENG
  ENG -->|gate + scores + violations| BFF
  BFF --> UI
```

### Sequence (operator perspective)

```mermaid
sequenceDiagram
  participant Op as Client operator
  participant MinRV as MinRV UI
  participant BFF as MinRV BFF
  participant DQA as DQA API

  Note over DQA: Rules/models already<br/>configured for this project

  Op->>MinRV: Upload data / Run Pre-flight
  MinRV->>BFF: POST preflight or batch dq-run
  BFF->>DQA: upload dataset
  BFF->>DQA: POST /runs/ (project rules applied automatically)
  DQA-->>BFF: 202 queued → completed
  BFF->>DQA: GET report + violations
  BFF-->>MinRV: readiness, gate_passed, issues
  Op->>MinRV: Fix data or acknowledge
  Op->>MinRV: Proceed to registry package
```

### What the client UI includes

| Include | Exclude (stays admin-only) |
|---------|----------------------------|
| Run DQA / Pre-flight | Rule manager CRUD |
| Readiness + 8 dimension scores | Model training / retraining UI |
| Violation list + row drill-down | Seed rules / weight tuning |
| Acknowledge / correct / re-upload | DQA project creation |
| Submit gate (pass / override with reason) | Engine / SQS / S3 details |

### Pros

| Pro | Why it matters |
|-----|----------------|
| **Simplest client UX** | Operators are not DQ scientists; fewer support tickets |
| **Consistent quality bar** | Same methodology template → same rules across similar projects |
| **Clear SaaS boundary** | MinRV owns MRV workflow; DQA owns quality engines |
| **Aligns with current code** | Matches BFF + Platform API pattern already in the repo |
| **Safer multi-tenancy** | Clients cannot edit another tenant’s rules by accident in UI |
| **Faster onboarding** | New tenant gets a template; no “configure 28 rules” day-one |
| **Independent scale / release** | Ship ML changes in DQA without redeploying MinRV UI |

### Cons

| Con | Mitigation |
|-----|------------|
| **Less flexibility for sophisticated clients** | Offer methodology variants or ticket-based rule changes |
| **Ops load on admins** | Template library + seed-on-project-create automation |
| **“Black box” perception** | Show dimension explanations and methodology name on results |
| **Change latency** | SLA for rule updates; version rules so audits stay reproducible |
| **Does not monetize “DQ workbench” as a product surface** | Keep DQA Admin as internal / premium add-on later |

### Fit score (for MinRV as multi-tenant MRV SaaS)

**Strong default.** Matches “review data + documents for registry submit” without confusing the client.

---

## Approach B — Full DQA inside MinRV (expose the lab)

> **Idea:** Bring rule management, model training, corrections config, and related DQA capabilities into the MinRV product so tenants self-serve the whole DQ stack.

### How it works

1. MinRV UI embeds (or reimplements) DQA Admin surfaces: rules, seeds, AI train/predict, webhooks, etc.
2. Tenant roles (e.g. TenantAdmin) can create/edit rules and trigger training for their projects.
3. Operators still run assessments, but power users own the quality configuration.
4. Either proxy every DQA Admin API through MinRV BFF, or deep-link into a co-branded DQA Admin app with shared SSO.

```mermaid
flowchart TB
  subgraph ClientPlane["Client experience in MinRV — wide surface"]
    OP[Operator]
    PWR[Power user / TenantAdmin]
    SIMPLE[Run + review results]
    LAB["DQ Lab<br/>Rules · Train · Seed · Corrections · AI"]
    OP --> SIMPLE
    PWR --> LAB
  end

  subgraph Runtime["Runtime"]
    BFF[MinRV BFF — thick proxy]
    DQA[DQA Platform API — almost all routes]
    ENG[Engines]
  end

  SIMPLE --> BFF
  LAB --> BFF
  BFF --> DQA
  DQA --> ENG
```

### Sequence (power user configures, then operator runs)

```mermaid
sequenceDiagram
  participant Admin as TenantAdmin in MinRV
  participant Op as Operator
  participant BFF as MinRV BFF
  participant DQA as DQA API

  Admin->>BFF: Create/edit rules, set thresholds
  BFF->>DQA: PATCH /rules, seed, AI train
  DQA-->>BFF: OK
  Op->>BFF: Run DQA on dataset
  BFF->>DQA: upload + run
  DQA-->>BFF: report
  BFF-->>Op: scores / violations
  Note over Admin,Op: Misconfigured rules become<br/>the tenant's responsibility
```

### What the client UI includes

| Surface | Notes |
|---------|-------|
| Everything in Approach A | Plus… |
| Rule manager (28 rules / 8 dimensions) | Enable, disable, retune |
| Seed / reset defaults | Per project |
| Model training & status | AI engine feedback loop |
| Correction strategy config | Approve/apply already partly needed |
| Possibly DQA project / webhook settings | High risk if exposed poorly |

### Pros

| Pro | Why it matters |
|-----|----------------|
| **Maximum flexibility** | Unique sites can tune thresholds without waiting on MinRV ops |
| **Self-serve at scale** | Less admin bottleneck as tenant count grows |
| **Product differentiation** | “DQ workbench inside MRV” can be a premium tier |
| **Faster experiment cycles** | Tenants iterate rules against their own data |

### Cons

| Con | Why it hurts |
|-----|---------------|
| **Complex, confusing UI** | Conflicts with “don’t confuse the client” goal |
| **Wrong defaults = bad credits** | Mis-tuned gates can pass bad data into registries |
| **Support & liability** | “Why did Pre-flight pass?” becomes a rules-debugging conversation |
| **Heavy frontend cost** | Rebuild or embed a large Admin product inside MinRV |
| **RBAC & tenancy risk** | Rule edit rights must be airtight across tenants |
| **Audit / reproducibility harder** | Need versioned rule snapshots on every run (Platform can do this; UI must expose it) |
| **Diverges from “MRV product” focus** | MinRV becomes half DQ platform |
| **Training data requirements** | AI train needs enough approved samples; empty UX frustrates users |

### Fit score

**Risky as the default for all tenants.** Better as a **premium / expert** mode, not the primary path to registry submit.

---

## Approach C — Hybrid (recommended middle path)

> **Idea:** Keep DQA independent and **admin-managed by default** (Approach A). Add a thin, optional “Advanced DQ” area for MinRV platform admins and selected tenants. Clients still live in the simple Run → Review → Submit path.

### How it works

| Role | What they see |
|------|----------------|
| **Client operator** | Approach A UI only |
| **MinRV platform admin** | Full DQA Admin (or separate Admin app) — templates, seeds, models |
| **Premium / expert tenant** | Opt-in Advanced DQ: limited rule overrides within a methodology template |
| **All tenants** | Results, gates, provenance always visible |

```mermaid
flowchart TB
  subgraph Surfaces["MinRV product surfaces"]
    CORE["Core MRV UI<br/>Upload · Map · Run DQA · Review · Submit"]
    ADV["Optional Advanced DQ<br/>limited overrides / methodology pick"]
    PADM["Platform Admin console<br/>templates · seed · train · map tenants"]
  end

  subgraph DQA["Independent DQA microservice"]
    API[Platform API]
    TPL[Methodology templates<br/>rules + models]
    ENG[Engines]
  end

  CORE -->|always| API
  ADV -->|opt-in tenants| API
  PADM -->|admin credentials| API
  API --> TPL
  API --> ENG
```

### Layered configuration model

```mermaid
flowchart LR
  G[Global methodology template<br/>e.g. DAC / Biochar / Enhanced weathering]
  T[Tenant overlay<br/>optional]
  P[Project instance<br/>linked MinRV project]
  R[Immutable rules snapshot<br/>on each run]

  G --> T
  T --> P
  P --> R
```

- **Templates** owned by MinRV admins (Approach A core).
- **Overlays** only when a tenant is flagged expert (bounded Approach B).
- **Every run** stores the rules snapshot so registry audits stay reproducible.

### Pros

| Pro | Why |
|-----|-----|
| Simple default UX | Same benefit as Approach A |
| Escape hatch for advanced clients | Without forcing complexity on everyone |
| Matches repo direction | BFF + Platform API + local fallback already support “managed run” |
| Clear commercial packaging | Free/standard = managed; premium = Advanced DQ |
| Safer than full Approach B | Overrides can be constrained (e.g. thresholds only, not delete hard gates) |

### Cons

| Con | Mitigation |
|-----|------------|
| Two UX modes to design | Start with A only; ship Advanced later |
| Template + overlay complexity | Version templates; document what tenants may change |
| Who decides “expert tenant”? | Explicit flag on tenant / contract |

### Fit score

**Best long-term target** for a multi-tenant MRV SaaS that must stay simple for most users and still scale to sophisticated operators.

---

## Side-by-side comparison

```mermaid
quadrantChart
  title Client complexity vs configuration control
  x-axis Low client complexity --> High client complexity
  y-axis MinRV/admin controls DQ --> Tenant controls DQ
  quadrant-1 Flexible but heavy
  quadrant-2 Ideal balance
  quadrant-3 Simple SaaS default
  quadrant-4 Avoid
  A: Approach A Managed: [0.22, 0.25]
  C: Approach C Hybrid: [0.40, 0.55]
  B: Approach B Full embed: [0.82, 0.85]
```

| Criteria | A — Managed | B — Full in MinRV | C — Hybrid |
|----------|-------------|-------------------|------------|
| Client confusion risk | Low | High | Low–medium |
| Time to first value | Fast | Slow | Fast (core), later for Advanced |
| Admin / ops load | Medium–high | Low (shifted to tenants) | Medium |
| Registry audit clarity | High if templates versioned | Depends on tenant discipline | High with snapshots |
| Aligns with current architecture | **Yes** | Partial (big UI build) | **Yes** |
| Multi-tenant safety | Stronger | Needs strict RBAC | Strong + gated Advanced |
| Product focus | MRV + gates | MRV + DQ platform | MRV first |
| Monetization option | Service / managed DQ | Productized DQ lab | Both tiers |

---

## Recommendation for the team

### Primary recommendation: **Approach C**, ship in phases

| Phase | Deliver | Approach flavor |
|-------|---------|-----------------|
| **1 — Now** | Client: Run DQA / Pre-flight / Raw-data validate → review → gate → submit. Admins: seed templates per methodology + link MinRV project → DQA project | **A** |
| **2 — Harden** | Versioned rules snapshot on every run; methodology label on results; override audit | **A+** |
| **3 — Optional** | “Advanced DQ” for flagged tenants (limited overrides) + separate Platform Admin console | **C** |

### Why not B as default?

Embedding the full DQ lab in MinRV for every client:

- Conflicts with the stated goal of **not confusing clients**
- Puts registry-grade quality decisions in untrained hands
- Duplicates a large Admin product already designed as a separate Platform API surface

### Why not A forever?

Pure A works until a large enterprise demands self-serve threshold tuning. Hybrid preserves the simple path and adds that without redesigning MinRV around DQ.

---

## Decision checklist (use in the meeting)

Vote or score 1–5 each:

1. Should a typical project operator ever edit DQA rules?  
2. Who is accountable if a bad gate lets weak data into a registry package?  
3. Do we sell “managed quality” or “self-serve DQ workbench” first?  
4. Can Platform Admin stay outside MinRV (separate app / VPN) for phase 1?  
5. Must every run store an immutable rules snapshot for auditors?

**Suggested decision record:**

```text
We choose Approach ___ (A / B / C).
Phase-1 scope: _________________________________
Out of scope for phase 1: ______________________
Owner (MinRV): ________  Owner (DQA): ________
Review date: ________
```

---

## Related docs

| Doc | Use when |
|-----|----------|
| [minrv-dqa-integration.md](./minrv-dqa-integration.md) | How integration works today |
| [monitoring-raw-data-dqa-plan.md](./monitoring-raw-data-dqa-plan.md) | Raw data → DQA → apply → submit |
| [dq-microservice-migration/02-architecture/](../dq-microservice-migration/02-architecture/) | Why Platform API is the only public DQA surface |
| [dq-microservice-migration/06-migration/FROM_EXTERNAL_SYSTEM.md](../dq-microservice-migration/06-migration/FROM_EXTERNAL_SYSTEM.md) | MinRV as external API consumer |
| [TENANCY_AND_AUTH.md](./TENANCY_AND_AUTH.md) | Multi-tenant constraints in MinRV |
