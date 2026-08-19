# DMRV → Certify: Product & UX Redesign

**A multi-tenant, multi-registry Digital MRV platform built around the Certify workflow**

Version 1.0 · Product + UX architecture spec · Supersedes the Isometric-only `project-v3-ui-refactor-spec.md`

---

## 0. How to read this document

This is a **product and experience redesign**, not an implementation ticket. It answers three questions in order:

1. **Why** the current DMRV experience is failing (Part 1).
2. **What** the domain actually requires — how real registries and DMRV systems work (Part 2).
3. **How** we rebuild the experience around Certify as a multi-tenant, multi-registry SaaS product (Parts 3–12).

The existing `docs/project-v3-ui-refactor-spec.md` is a good *engineering* spec for the Isometric-only `/v3` tabs. This document zooms out: it treats Isometric as **the first of many registries**, removes the legacy `/process` wizard from the product entirely, and defines the experience that lets us add Puro.earth, Verra, Gold Standard, and Riverse without redrawing the UI.

---

## Table of contents

**Part 1 — Current state**
1. Executive summary
2. Current-state analysis (what exists today)
3. UX problems, redundancy & why it doesn't scale

**Part 2 — Domain research**
4. How DMRV systems work in carbon markets
5. How registries integrate with DMRV systems
6. Integration patterns (submission, status, validation, verification, issues)
7. Multi-registry architecture patterns

**Part 3 — Product direction**
8. Product principles & the "Certify-as-core" thesis
9. Personas
10. Information architecture
11. Navigation redesign
12. Dashboard structure

**Part 4 — End-to-end experience**
13. User journeys
14. End-to-end workflow diagrams
15. Registry integration flow
16. AI anomaly detection flow
17. Document validation flow
18. Registry feedback / update / resubmit flow

**Part 5 — System & build**
19. Multi-tenant architecture considerations
20. Wireframe recommendations
21. Component hierarchy
22. UX principles & rationale
23. Legacy DMRV removal plan
24. Open decisions

---

# PART 1 — CURRENT STATE

## 1. Executive summary

MinRV today ships **two and a half overlapping MRV products** glued into one app:

| Surface | Route | What it is |
|---------|-------|-----------|
| **DMRV wizard** | `/process` | A 12–13 step linear wizard driven by a single in-memory step index. The "everything" surface. |
| **Certify (V3)** | `/v3` | A newer, cleaner tab-based workspace for Isometric Certify data. Partially built (~66 files). |
| **Ledger** | `/ledger` | Post-issuance credit operations (deliver/transfer/retire). Stable. |

The DMRV wizard and the V3 tabs **cover the same domain** (project emissions, LCA, GHG entries, GHG statements, submission) through the **same backend** (`/api/isometric`, `/api/parity`), but with two different UIs, two different navigation models, and a confusing top-level `DMRV | Certify | Ledger` workspace switcher that forces the user to understand our *internal* architecture before they can do their job.

**The redesign thesis:** collapse to **one MRV product**. Delete the `/process` wizard. Promote **Certify** from "a tab" to **the entire monitoring-to-issuance workflow**, redesigned as a **registry-agnostic, multi-tenant SaaS** where Isometric is simply the first connected registry. Make our two genuine differentiators — **AI anomaly detection** and **document validation** — first-class, always-on gates in the submission path rather than buried steps. Close the loop with **registry feedback** (status webhooks + VVB issues) so a project moves `draft → checked → submitted → in review → (issues) → resubmit → verified → issued` inside one coherent surface.

**Outcome:** a product that reads like Linear/Stripe for carbon MRV — one workspace, registry as context, AI/validation as guardrails, and a visible submission lifecycle — instead of a 13-step form that only an internal expert can navigate.

---

## 2. Current-state analysis (what exists today)

### 2.1 The DMRV wizard (`/process`)

A single Next.js page renders a different component based on `AppContext.current` (an integer step index). The Isometric path has **13 steps**:

```
0 Registry Selection   → CreditRegistry
1 Project Setup        → ProjectForm
2 Project Design       → ProjectDesignQuestionnaire
3 Carbon Accounting    → LCACalculation
4 Project Emissions    → ProjectEmissions
5 Feedstock            → FeedstockManager
6 Data Ingestion       → DataMappings
7 Data Validation      → DataValidation / IsometricDataValidation
8 Documents            → DocumentManagement
9 VVB Engagement       → VVBManager
10 GHG Statement       → GHGStatement
11 Submission          → IsometricSubmission   ← monolithic 5-substep wizard
12 Registry Hub        → IsometricRegistryHub   ← many post-submit sub-tabs
```

Step 11 (`IsometricSubmission`) is itself a nested wizard (`datapoints → ghg_statement → removals → components → submit`) that **re-implements** what steps 4, 10, and the V3 GHG tabs already do.

### 2.2 The Certify / V3 workspace (`/v3`)

A modern shell (`V3Shell`) with a registry selector + project selector toolbar and five tabs, each backed by dedicated hooks and components:

| Tab | Route key | Purpose |
|-----|-----------|---------|
| Project Emissions | `project-emissions` | Establishment / end-of-life emission components |
| GHG Entry Data | `ghg-entries` | Removals grouped by reporting period; nested detail (components / calculation / datapoints / sources) |
| GHG Statements | `ghg-statements` | Statement CRUD + submit; 6 detail sub-tabs |
| LCA | `lca` | LCA template pull/edit/sync + net-negativity bar |
| Submissions | `submissions` | Lifecycle progress, VVB readiness, VVB issues, pre-submission checks, submit gate |

This is **the good bones** of the future product. It is cleaner, URL-driven, and already wired to `/api/isometric` + `/api/parity`. Its limitations: it is hardcoded to Isometric, it still depends on `/process` for connecting a registry and creating/mapping projects, and it sits *behind* a workspace switcher rather than being the default.

### 2.3 The backend (already capable)

The backend is the strongest asset. `/api/isometric` exposes the full Certify object model (sources, datapoints, components, removals, GHG statements, monitoring, submissions), and `/api/parity` adds the **lifecycle, VVB readiness, issues, sandbox, and GHG report generation** that a registry feedback loop needs. The backend is also already structured around a **credential/tenant resolution** layer (`isometricCertifyService`) and a **ledger adapter** pattern — both of which are the seeds of true multi-registry, multi-tenant support.

### 2.4 Where the two front-ends overlap (the core problem)

| Capability | Legacy DMRV (`/process`) | Certify (`/v3`) | Backend |
|-----------|--------------------------|-----------------|---------|
| Connect registry | `CreditRegistry` (step 0) | — (depends on DMRV) | `/connect`, `/credentials/save` |
| Create/map project | `ProjectForm`, `CreateProjectWizard` | — (read-only list) | `/projects/map`, `createWithCertify` |
| LCA | `LCACalculation` | `LCAPage` | `/lca/*` |
| Project emissions | `ProjectEmissions` | `ProjectEmissionsPage` | `/project-emissions/*` |
| Removals / GHG entries | `Removals`, `IsometricSubmission` | `ghg-entries/*` | `/certify/removals` |
| GHG statements | `GHGStatement`, `IsometricSubmission` | `ghg-statements/*` | `/certify/ghg-statements` |
| Submit for verification | `IsometricSubmission` | `submissions/*` | `/ghg-statements/:id/submit`, parity |
| VVB / issues | `VVBManager`, `IssuesInbox` | `VvbIssuesPanel` | `/parity/vvb`, `/parity/issues` |

**Every row is implemented twice.** That is the headline finding.

---

## 3. UX problems, redundancy & why it doesn't scale

### 3.1 Concrete UX issues

| # | Problem | Why it hurts |
|---|---------|-------------|
| U1 | **Two UIs for one job.** DMRV wizard and Certify tabs both edit emissions, LCA, statements, submission. | Users don't know which is "real." Data entered in one feels disconnected from the other. Doubles QA, doubles bugs. |
| U2 | **The workspace switcher leaks architecture.** `DMRV \| Certify \| Ledger` is a top-level segmented control. | Users must learn our internal module names to navigate. "Where do I submit?" has three plausible answers. |
| U3 | **Linear step wizard for a non-linear process.** MRV is iterative (monitor continuously, fix issues, resubmit), but `/process` is a 0→12 march with a single global step index. | You can't be "on step 4 for emissions and step 10 for a statement." Real projects revisit steps constantly. The model fights the work. |
| U4 | **Nested wizard inside a step.** `IsometricSubmission` is a 5-substep wizard living *inside* step 11, re-creating emissions/statements/removals. | Duplicate data entry; users build the same removal twice; no single source of truth. |
| U5 | **Navigation state isn't shareable.** DMRV position lives in `AppContext.current` (memory), not the URL. | Can't deep-link "the VVB issue blocking this project." Refresh loses place. No bookmarking, no support links. |
| U6 | **Validation & AI checks are buried steps**, not gates. Data Validation is step 7; AI pre-check is a side panel. | The two things that make us *better than competitors* are invisible until late, after errors are already baked in. |
| U7 | **Registry feedback is fragmented.** Lifecycle, VVB readiness, issues, and submission live across `ValidationProgress`, `IssuesInbox`, `VVBManager`, `IsometricRegistryHub`, and V3 `submissions`. | After a registry replies "fix the calibration cert," the user has to hunt across 3–4 screens to act. No clear "you are here in the lifecycle." |
| U8 | **Isometric is hardcoded.** Registry selector shows Isometric active, Puro "coming soon." Logic assumes Certify object names everywhere. | Adding Puro/Verra means re-touching the UI, not just config. The product cannot scale to its own roadmap. |
| U9 | **Project context is implicit.** DMRV assumes "the current project"; mapping local↔Isometric IDs is manual and easy to get wrong. | Multi-project / multi-tenant orgs can't reason about *which* project they're editing. |

### 3.2 Why it feels fragmented

The fragmentation is **structural, not cosmetic**. Three forces created it:

1. **Accretion over architecture.** Features were added as *steps* (geochemistry, feedstock, diagnostics, compliance, data-flow viz) until the wizard became a junk drawer. There is no information architecture — just an ordered list that grew.
2. **A rewrite that didn't replace.** V3/Certify was built as the "right" version but shipped *alongside* the old one behind a switcher, so users now have both. The migration never completed, so the redundancy hardened.
3. **Registry coupling.** The whole flow was modeled on one registry's object graph (Isometric Certify), so the domain language (removals, GHG statements, datapoints) and the UI are fused. There is no abstraction between "what the user does" (monitor, prove, submit, fix, issue) and "what one registry calls it."

### 3.3 Why it won't scale

| Axis | Today | Consequence |
|------|-------|-------------|
| **More registries** | UI hardcoded to Certify nouns | Each new registry = new screens, not config |
| **More tenants** | Single implicit "current project," memory-based nav | No org/workspace isolation in the UX; hard to support agencies managing many suppliers |
| **More volume** | Linear wizard, manual re-entry | A supplier issuing monthly (the Certify promise) can't run a wizard every cycle |
| **More feedback** | Issues scattered across screens | As registries push more status updates and findings, the user drowns |
| **More automation** | AI/validation as optional side panels | Our differentiators stay hidden; we look like a form, not an intelligence layer |

**The redesign must therefore do four things simultaneously:** (1) unify to one product, (2) replace linear steps with a state-driven workflow, (3) abstract the registry behind an adapter so the UI is registry-agnostic, and (4) elevate AI + validation + feedback into the spine of the experience.

---

# PART 2 — DOMAIN RESEARCH

> This section grounds the design in how real DMRV systems and carbon registries actually operate, so the architecture matches the domain rather than one vendor's API.

## 4. How DMRV systems work in carbon markets

**MRV** = Monitoring, Reporting, Verification — the process that turns a physical climate outcome (CO₂ removed or emissions reduced) into a **credit** a buyer can trust. **Digital MRV (dMRV)** replaces spreadsheets, PDFs, and email with sensors, data pipelines, automated calculation, and machine-readable submission to a registry.

The universal dMRV value chain, regardless of registry:

```
Activity  →  Monitor        →  Quantify        →  Evidence        →  Submit       →  Verify        →  Issue
(remove   (sensors, meters,   (apply protocol/   (documents,        (package to    (independent     (credits
 CO2)      lab samples)        methodology + LCA   sources, chain     registry)      VVB audit +     minted on
                               to raw data)        of custody)                       registry review) registry)
```

Key domain truths that shape the UI:

1. **It is continuous and cyclical, not one-shot.** A supplier monitors continuously and issues credits per *reporting period* (Gold Standard's digital track allows issuance every 90 days; Isometric markets *monthly* issuance). The product must support "do this again next period," not "finish the wizard once."
2. **A "GHG Statement" (or monitoring report) is the unit of submission.** Across registries, raw monitoring data is grouped into a **reporting-period statement** that is verified and issued *as a batch*. Periods are typically **contiguous and non-overlapping**.
3. **An LCA / methodology defines what's even valid.** What datapoints exist, what counts as a removal vs. an emission, and what evidence is required are all dictated by the chosen **protocol/methodology**. The UI's fields are not arbitrary — they are protocol-driven.
4. **Verification is human-in-the-loop.** A **VVB** (Validation & Verification Body) audits the submission and raises **findings/issues** the supplier must resolve. This is the feedback loop — and it is where most time is lost in the legacy paper process.
5. **Quality is the product.** Registries compete on integrity. Anything that catches errors *before* a VVB does (our AI + document validation) directly shortens time-to-issuance and is the core commercial value.

## 5. How registries integrate with DMRV systems

Real registries expose (or are building) **APIs** so external dMRV platforms can submit data and receive status — exactly the integration MinRV performs. Validated patterns from current registry programs:

| Registry | Integration surface | Pattern |
|----------|--------------------|---------|
| **Isometric (Certify)** | Open Certify API | Direct REST object model: create **sources** (docs via signed upload URL) → create **removals** from templates → group into a **GHG statement** for a reporting period → **submit** for VVB verification → registry review → **issuance**. Built-in checks flag issues pre-submission. |
| **Puro.earth** | **Puro dMRV Connect API** + Registry Connect | Purpose-built dMRV partner channel: **dual submission + retrieval** of audit data/evidence to MyPuro 2.0; separate Registry Connect API for real-time CORC lifecycle data. Dedicated **test environment** for onboarding. |
| **Verra (VCS)** | Verra Project Hub + **Hedera Guardian** | Project Hub for registration/review; Guardian provides **policy-specific API aliases** that forward methodology data to the registry; on-chain digital twin **reconciles** with registry records for audit integrity. |
| **Gold Standard** | Impact Registry + **Hedera Guardian** | dMRV pilot: connected devices/data → Guardian policy → VVB audit → submit to GS → issuance on Impact Registry with public on-chain twin. **Interim issuance every 90 days** once digital infra is verified. |

**Cross-cutting observations:**
- Every registry models the same lifecycle but names things differently (removal vs. mitigation outcome vs. CORC; GHG statement vs. monitoring report vs. issuance request).
- All provide (or are adding) a **sandbox/test environment** — our UX must expose a sandbox/live toggle clearly.
- Several reconcile via **webhooks / status callbacks** — the feedback loop is push, not just poll.
- Document/evidence submission is universal (signed-URL uploads, audit packages) — **document validation** is valuable for *every* registry, not just one.

## 6. Integration patterns (the five interactions)

Distilling the registries above, a DMRV↔registry integration is exactly **five interaction types**. Our adapter and UI must support all five, per registry:

| # | Interaction | Direction | Examples | UI surface |
|---|-------------|-----------|----------|-----------|
| **I1** | **Data submission** | Platform → Registry | Create sources/removals/statement; submit monitoring report; upload audit package | Submission flow (§15) |
| **I2** | **Status updates** | Registry → Platform | `submitted`, `in_review`, `verified`, `rejected`, `issued`; lifecycle stage transitions | Lifecycle strip + project status (§18) |
| **I3** | **Validation** | Platform ⇄ Registry | Pre-screen eligibility, protocol conformance, project validation report | Validation gate + checks (§16–17) |
| **I4** | **Verification** | Registry/VVB → Platform | VVB review of GHG statement; verification report; acceptance | Submission detail + reports (§18) |
| **I5** | **Issue management** | Registry/VVB ⇄ Platform | Findings raised, supplier replies, corrective resubmission | Issues inbox + resubmit flow (§18) |

**Best-practice workflow (synthesized):**

```
1. Connect & authenticate (per tenant, per registry, sandbox|live)
2. Onboard project → pre-screen eligibility (I3)
3. Validate project (PDD + LCA) → validation report (I3/I4)
4. Monitor → quantify → attach evidence (continuous)
5. Pre-submission gate: AI anomaly + document validation (our differentiators)
6. Assemble reporting-period statement → submit (I1)
7. Receive status (I2) and VVB findings (I5)
8. Resolve issues → correct data → resubmit (I5 → I1)
9. Verified (I4) → credits issued (I2) → hand off to Ledger
```

This nine-step loop — not a 13-step form — is the backbone of the redesigned product.

## 7. Multi-registry architecture patterns

To support N registries without redrawing the UI, separate three layers:

```
┌─────────────────────────────────────────────────────────────┐
│  EXPERIENCE LAYER (registry-agnostic)                        │
│  Canonical nouns: Project, Reporting Period, Entry,          │
│  Statement, Evidence, Submission, Finding, Credit            │
│  → One UI, driven by a per-registry capability manifest      │
├─────────────────────────────────────────────────────────────┤
│  ADAPTER LAYER (one per registry)                            │
│  RegistryAdapter interface:                                  │
│    connect() · listProjects() · getSchema(protocol)          │
│    createEntry() · assembleStatement() · submit()            │
│    getStatus() · listFindings() · resolveFinding()           │
│    capabilities(): RegistryManifest                          │
│  Implementations: IsometricAdapter, PuroAdapter,             │
│    VerraGuardianAdapter, GoldStandardAdapter …               │
├─────────────────────────────────────────────────────────────┤
│  REGISTRY APIs (external)                                     │
│  Isometric Certify · Puro dMRV Connect · Hedera Guardian …   │
└─────────────────────────────────────────────────────────────┘
```

**The capability manifest** is the key idea. Each adapter declares what its registry supports, and the UI renders from the manifest rather than hardcoding. Example:

```typescript
interface RegistryManifest {
  id: 'isometric' | 'puro' | 'verra' | 'gold_standard';
  displayName: string;
  terminology: {                  // map canonical → registry vocabulary
    entry: string;                // "Removal" | "Mitigation Outcome" | "CORC unit"
    statement: string;            // "GHG Statement" | "Monitoring Report"
    evidence: string;             // "Source" | "Audit Package"
  };
  lifecycleStages: LifecycleStage[];     // registry-specific ordered stages
  supports: {
    sandbox: boolean;
    webhooks: boolean;            // push status vs. poll
    documentUpload: 'signed_url' | 'multipart' | 'none';
    reportingPeriods: 'contiguous' | 'overlapping' | 'free';
    issuanceCadenceDays?: number; // e.g. Gold Standard 90, Isometric ~30
  };
  schemaSource: 'protocol_api' | 'static';  // where field definitions come from
}
```

**Why this scales:** adding Puro becomes "write `PuroAdapter` + manifest"; the dashboards, tables, submission flow, issue inbox, AI gate, and document validation are **already registry-agnostic** and light up automatically. The UI never speaks "Certify"; it speaks canonical nouns and *displays* the registry's terminology from the manifest.

---

# PART 3 — PRODUCT DIRECTION

## 8. Product principles & the "Certify-as-core" thesis

### 8.1 The thesis

> **Certify is not a tab. Certify is the product.**

The legacy DMRV wizard is deleted. The thing formerly known as "Certify (V3)" becomes the entire monitoring-to-issuance workspace — generalized from "Isometric Certify" to **"the MRV workflow for whichever registry this project belongs to."** Ledger remains the post-issuance counterpart. So the product reduces to two coherent halves:

```
   ┌──────────────────────────────┐        ┌──────────────────────────┐
   │   MRV  (pre-issuance)         │  ───▶  │   LEDGER (post-issuance) │
   │   monitor → prove → submit    │ credit │   deliver/transfer/retire│
   │   → fix → verify → issue      │ issued │                          │
   └──────────────────────────────┘        └──────────────────────────┘
```

No "DMRV vs. Certify" choice. The user opens a **project**, sees its **status in the lifecycle**, and works the next action.

### 8.2 Naming

Drop the internal codename "V3" and the ambiguous "DMRV tab" from the UI. Product-facing names:

| Old (internal) | New (product) |
|----------------|---------------|
| DMRV workspace / `/process` | *(removed)* |
| Certify / V3 / `/v3` | **MRV** (or keep **Certify** as the brand name) |
| Workspace switcher `DMRV \| Certify \| Ledger` | Removed; replaced by **Registry context + project-centric nav** |

> Decision needed (§24): keep brand "Certify" vs. neutral "MRV." Recommendation: **"Certify"** as a product surface name is fine *if* it's understood internally as registry-agnostic; otherwise use **"MRV."**

### 8.3 Ten product principles

1. **One workspace.** A project has one home; every action is reachable from it.
2. **Registry is context, not navigation.** Pick org → project → and the registry comes *with* the project. The user never "switches to the registry module."
3. **State over steps.** The UI reflects where the project *is* in the lifecycle and offers the next action — it never forces a linear march.
4. **Guardrails before gates.** AI anomaly detection and document validation run *continuously and pre-submission*, not as late steps.
5. **The loop is visible.** Lifecycle status, registry feedback, and resubmission are always one glance away.
6. **Registry-agnostic surface.** No screen hardcodes a registry's nouns; everything renders from the capability manifest.
7. **Multi-tenant by default.** Org → project scoping is explicit, isolated, and visible at all times.
8. **Continuous, not one-shot.** "Start next reporting period" is a primary action, because issuance is recurring.
9. **Explain, don't just block.** Every warning/error states *what*, *why*, *where to fix*, and *how confident we are*.
10. **Reuse the good bones.** Keep the V3 shell, hooks, ledger design tokens, and backend; generalize and elevate rather than rebuild.

## 9. Personas

| Persona | Role | Goals | Pain today | What the redesign gives them |
|---------|------|-------|-----------|------------------------------|
| **Maya — MRV / Carbon Analyst** (primary) | Supplier-side; enters monitoring data, builds statements, submits | Issue credits fast & error-free, each reporting period | Re-enters data across two UIs; errors found late by VVB; doesn't know "what's next" | One workspace, AI/doc checks before submit, clear "next action," repeatable periods |
| **David — Project / Program Manager** | Oversees multiple projects/registries | Portfolio status, deadlines, blockers at a glance | No portfolio view; status scattered; can't see what's blocked | Multi-project dashboard with lifecycle + open-issue counts per project |
| **Sofia — Compliance / QA Lead** | Ensures methodology & document integrity before submission | Zero failed verifications; audit trail | Validation is a buried step; no central evidence/issue view | Document validation center + issue gate + audit log |
| **Liang — Org Admin / IT** | Connects registries, manages users & credentials, tenancy | Secure multi-registry, multi-user setup | Connection buried in step 0; no real org/role model | Org settings: registry connections (sandbox/live), members, roles |
| **Ravi — VVB / Verifier** (external, light-touch) | Reviews submissions, raises findings | Clear submissions, structured comms | Findings live in disjoint inboxes | Structured submission view + findings thread (read/respond) |
| **Eva — Buyer / Auditor** (read-only) | Verifies provenance | Trust the credit | — | Public/portfolio + audit trail (exists via Ledger/portfolio) |

**Primary design target: Maya.** Optimize the core loop for the analyst issuing credits every period; David's portfolio and Liang's admin wrap around it.

## 10. Information architecture

Three nested scopes — **Org → Project → Workflow** — replace the flat workspace switcher.

```
Organization (tenant)
│
├── Home / Portfolio ............... cross-project dashboard (David)
├── Projects ........................ list of projects (each bound to a registry)
│     └── Project workspace .......... THE core surface (Maya)
│           ├── Overview ............. lifecycle status, next action, health
│           ├── Monitoring Data ...... entries/removals by reporting period
│           │     └── Entry detail ... components · calculation · datapoints · evidence
│           ├── Quantification ....... LCA / methodology settings & results
│           ├── Project Emissions .... establishment / end-of-life
│           ├── Evidence & Documents . upload + DOCUMENT VALIDATION center
│           ├── Pre-flight (AI) ...... ANOMALY DETECTION + readiness checks
│           ├── Statements .......... reporting-period statements (submission unit)
│           │     └── Statement detail details · entries · monitoring · emissions · submissions
│           └── Submissions & Status . submit, lifecycle, VVB findings, resubmit
│
├── Ledger .......................... post-issuance credits (deliver/transfer/retire)
│
└── Settings (Org Admin) ............ Registry connections · Members & roles · Audit log
```

**Mapping legacy → new IA** (proves nothing is lost while the wizard is deleted):

| Legacy DMRV step | New home |
|------------------|----------|
| Registry Selection | Org Settings → Registry connections (one-time) |
| Project Setup / Design | Projects → New project (create + protocol pre-screen) |
| Carbon Accounting (LCA) | Project → Quantification |
| Project Emissions | Project → Project Emissions |
| Feedstock | Project → Quantification (or Monitoring inputs) |
| Data Ingestion | Project → Monitoring Data (import) |
| Data Validation | Project → Pre-flight (AI) + Evidence (doc validation) — now a gate |
| Documents | Project → Evidence & Documents |
| VVB Engagement | Project → Submissions & Status (VVB readiness) + Org Settings (engagements) |
| GHG Statement | Project → Statements |
| Submission | Project → Submissions & Status |
| Registry Hub | Split: pre-issuance → Submissions & Status; post-issuance → Ledger |
| Diagnostics / Compliance / Data-flow viz | Project → Overview (health) + Pre-flight (checks) |

## 11. Navigation redesign

### 11.1 Two-level chrome

Replace the `DMRV | Certify | Ledger` segmented control with **persistent context + a project-scoped sidebar**.

```
┌──────────────────────────────────────────────────────────────────────────┐
│ TOP BAR:  [▢ Acme Carbon ▾]  ⟩  [Project: Enhanced Weathering — A ▾]      │  ← Org + Project pickers
│           Registry: ◉ Isometric  · Sandbox ⚑           [Maya ▾] [?]       │  ← registry shown as context (read-only chip)
├───────────────┬──────────────────────────────────────────────────────────┤
│ PROJECT NAV   │                                                            │
│ ● Overview    │   <active surface content>                                 │
│ ◦ Monitoring  │                                                            │
│ ◦ Quantif.    │                                                            │
│ ◦ Emissions   │                                                            │
│ ◦ Evidence    │                                                            │
│ ◦ Pre-flight ✨│                                                            │
│ ◦ Statements  │                                                            │
│ ◦ Submissions │   ← badge: "2 findings"                                    │
│ ───────────   │                                                            │
│ ↩ Projects    │                                                            │
│ ◫ Ledger      │                                                            │
│ ⚙ Settings    │                                                            │
└───────────────┴──────────────────────────────────────────────────────────┘
```

Key changes vs. today:
- **No workspace switcher.** Org + Project pickers in the top bar; registry is a **context chip** that travels with the project (not a thing you navigate into).
- **Sidebar is project-scoped** and reflects the IA in §10. Badges surface live state (open findings, failed checks).
- **Sandbox/Live** is a visible, persistent flag (every registry has a test env).
- **Everything is URL-addressable** (see §19.3) — deep links to a finding, a statement, an entry.

### 11.2 Empty / guard states
- **No registry connected** → Org Settings prompt ("Connect a registry to start"), not a dead `/process` link.
- **No project** → Projects list with "New project."
- **No reporting period** → Monitoring Data shows "Start your first reporting period."

## 12. Dashboard structure

Two dashboards: **Portfolio** (org-level, David) and **Project Overview** (project-level, Maya).

### 12.1 Portfolio dashboard (Org Home)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Portfolio                                              [+ New project]     │
│ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────────────────┐  │
│ │ Projects │ │ In review│ │ Open     │ │ Credits issued (YTD)          │  │
│ │   12     │ │    3     │ │ findings │ │   48,200 tCO₂e                │  │
│ │          │ │          │ │   5 ⚠    │ │                               │  │
│ └──────────┘ └──────────┘ └──────────┘ └──────────────────────────────┘  │
├──────────────────────────────────────────────────────────────────────────┤
│ Needs attention  (sorted by blocker severity)                             │
│  ⚠ EW-A   · 1 critical finding · resubmit blocked   Isometric  [Open →]  │
│  ⚠ DAC-2  · 3 docs failed validation                Puro       [Open →]  │
│  ⏳ BIO-7 · awaiting VVB (in review 6d)              Isometric  [Open →]  │
├──────────────────────────────────────────────────────────────────────────┤
│ Projects                                          registry │ stage │ next │
│  EW-A  …  Isometric · Verification · Resolve 1 finding                     │
│  DAC-2 …  Puro      · Pre-flight   · Fix 3 documents                       │
│  …                                                                         │
└──────────────────────────────────────────────────────────────────────────┘
```

Principles: **blockers first**, registry-agnostic columns (stage/next-action come from the manifest), one click into the project.

### 12.2 Project Overview (project home)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Enhanced Weathering — A          Isometric · Sandbox        [Run checks ✨]│
│ Lifecycle:  Draft ●─ Pre-screen ●─ Validation ●─ Monitoring ●─ Verify ◐─ Issue ○ │
├──────────────────────────────────────────────────────────────────────────┤
│ NEXT ACTION                                                                │
│  ⚠ Resolve 1 critical VVB finding before resubmitting   [Go to finding →]  │
├──────────────────────────────────────────────┬───────────────────────────┤
│ Health                                        │ This reporting period      │
│  AI anomaly scan ......  ✔ 0 high (1 medium)  │  01–30 Jun 2026            │
│  Document validation ..  ⚠ 1 missing          │  3 entries · 0 tCO₂e (draft│
│  Methodology checks ...  ✔ pass               │  [Open statement →]        │
│  Readiness ............  3 / 5                 │                            │
├──────────────────────────────────────────────┴───────────────────────────┤
│ Recent activity (registry feedback, submissions, edits) …                  │
└──────────────────────────────────────────────────────────────────────────┘
```

This single screen answers Maya's three questions: **Where am I? (lifecycle)**, **What's wrong? (health)**, **What do I do next? (next action)** — the exact things the linear wizard could never show.

---

# PART 4 — END-TO-END EXPERIENCE

## 13. User journeys

### 13.1 Maya — first credit issuance (happy path)

```mermaid
journey
    title Maya issues her first credits
    section Setup (one-time)
      Connect registry (admin) : 3
      Create project + pre-screen : 4
      Build LCA / quantification : 3
    section Each reporting period
      Import monitoring data : 4
      Add evidence documents : 4
      Run AI + document checks : 5
      Assemble statement : 4
      Submit to registry : 5
    section Feedback loop
      Receive status updates : 4
      Resolve VVB findings : 2
      Resubmit corrected data : 4
      Credits issued : 5
```

### 13.2 Core loop (textual, registry-agnostic)

1. **Open project** → Overview shows lifecycle + next action.
2. **Monitoring Data** → import/enter entries for the current reporting period.
3. **Evidence** → upload supporting docs; **document validation runs automatically**, flags missing/inconsistent files.
4. **Pre-flight ✨** → **AI anomaly detection** scores the period's data; surfaces risks with explanations and "fix in" links.
5. Resolve flagged items (loop 2–4 as needed).
6. **Statements** → assemble the reporting-period statement (entries auto-included by period).
7. **Submissions & Status** → Submit (gate enforces: no critical anomalies, no failed docs, no open critical findings).
8. **Registry feedback** arrives (status + findings).
9. If findings: resolve → correct underlying data → **resubmit**.
10. **Verified → Issued** → credits flow to **Ledger**; start next period.

### 13.3 David — portfolio triage
Open **Portfolio** → "Needs attention" → click the most severe blocker → land directly on the **finding** inside that project → reassign/comment → back to portfolio.

### 13.4 Liang — add a second registry
**Settings → Registry connections → Connect Puro** (sandbox) → projects can now be created against Puro → **same UI**, Puro terminology shown via manifest.

## 14. End-to-end workflow diagram

```mermaid
flowchart TD
    subgraph Setup
      A[Connect registry<br/>sandbox/live] --> B[Create project]
      B --> C[Pre-screen eligibility<br/>protocol selected]
      C --> D[Build LCA / quantification]
    end
    subgraph Period[Each reporting period]
      D --> E[Import monitoring data]
      E --> F[Attach evidence documents]
      F --> G{Pre-flight gate}
      G -->|Document validation| G1[Docs complete & consistent?]
      G -->|AI anomaly scan| G2[Risk score acceptable?]
      G1 -->|no| E
      G2 -->|no| E
      G1 & G2 -->|yes| H[Assemble statement]
      H --> I[Submit to registry]
    end
    subgraph Loop[Registry feedback loop]
      I --> J[(Registry)]
      J -->|status webhook| K[in_review]
      J -->|VVB findings| L[Open findings]
      L --> M{Resolve?}
      M -->|fix data| E
      M -->|reply/resolve| N[Resubmit]
      N --> J
      K --> O[Verified]
      O --> P[Credits issued]
    end
    P --> Q[[Ledger:<br/>deliver / transfer / retire]]
```

The two gates `G1` (documents) and `G2` (AI) are **our differentiators**, placed *before* submission so errors never reach the VVB.

## 15. Registry integration flow

How a submission travels through the **adapter layer** (§7), staying registry-agnostic in the UI:

```mermaid
sequenceDiagram
    participant U as User (Maya)
    participant UI as Certify UI (canonical nouns)
    participant AD as RegistryAdapter (per registry)
    participant R as Registry API (Isometric/Puro/…)

    U->>UI: Click "Submit statement"
    UI->>UI: Run submit gate (AI + docs + findings)
    UI->>AD: submit(statementId, context)
    AD->>AD: map canonical → registry payload (terminology, schema)
    AD->>R: I1 create sources/entries/statement + submit
    R-->>AD: accepted (external_id, stage=submitted)
    AD-->>UI: normalized Submission{stage, externalId}
    UI-->>U: Lifecycle → "Submitted" + history entry
    Note over R,AD: later …
    R-->>AD: I2 status webhook (in_review / verified / rejected)
    R-->>AD: I5 finding.created
    AD-->>UI: normalized status + Finding[]
    UI-->>U: Lifecycle advances · finding appears in inbox
```

**UI never imports a registry SDK.** It calls canonical adapter methods and renders normalized results + manifest terminology. Today's backend already provides this seam (`isometricCertifyService`, `/api/parity`); the redesign formalizes it as a named `RegistryAdapter` contract and adds adapters per registry.

## 16. AI anomaly detection flow (Differentiator A)

**Goal:** catch data problems *before* a VVB does, with clear risk scores and plain-language explanations.

### 16.1 Where it lives
- **Always-on background scan** on the current reporting period (debounced after edits) → result cached on Project Overview "Health" card.
- **Dedicated "Pre-flight ✨" surface** for the full breakdown.
- **Hard gate** in the submit flow (§18).

### 16.2 Interaction flow

```mermaid
flowchart LR
    A[Period data changes] --> B[Trigger anomaly scan<br/>/ai-precheck]
    B --> C[Risk model scores entries & datapoints]
    C --> D{Findings?}
    D -->|none| E[✔ Green: 0 high risk]
    D -->|some| F[Risk list grouped by severity]
    F --> G[Each item: what · why · confidence · where]
    G --> H[Fix in… deep link to entry/datapoint]
    H --> A
    E & F --> I[Feed result into submit gate]
```

### 16.3 Surfacing risk (UX rules)
- **Risk score** shown as a 0–100 (or Low/Med/High) chip per period and per entry, color-coded (green/amber/red).
- **Explainability is mandatory.** Each anomaly states: *What* ("CO₂ concentration 3.2σ above project baseline"), *Why it matters* ("exceeds methodology uncertainty threshold → likely VVB rejection"), *Confidence* ("high — based on 142 prior readings"), *Where to fix* (deep link).
- **No black boxes.** Never show a score without a reason. Offer "Why flagged?" expandable detail and "Dismiss with note" (logged to audit) for false positives.
- **Severity → gate:** `high` blocks submit; `medium` warns; `low` informs.

### 16.4 Pre-flight wireframe
```
┌──────────────────────────────────────────────────────────────────────────┐
│ Pre-flight  ✨        Period 01–30 Jun 2026          Overall risk: ● LOW   │
├──────────────────────────────────────────────────────────────────────────┤
│ ⛔ HIGH (1)                                                                 │
│  Mass-flow uncertainty 12% > methodology max 10%                           │
│  Why: will fail verification under Protocol EW-1 §4.2                       │
│  Confidence: High (meter spec + 3 readings)     [Fix in Datapoints →]      │
│ ⚠ MEDIUM (1)                                                               │
│  CO₂ reading on 14 Jun is 3.2σ above baseline                              │
│  Confidence: Medium             [View entry →]   [Dismiss with note]        │
│ ───────────────────────────────────────────────────────────────────────  │
│  Submit is blocked until the HIGH item is resolved.                         │
└──────────────────────────────────────────────────────────────────────────┘
```

## 17. Document validation flow (Differentiator B)

**Goal:** ensure the evidence package is complete, consistent, and registry-conformant **before** submission.

### 17.1 What it checks
| Check class | Example |
|-------------|---------|
| **Completeness** | Required doc types present for the protocol (calibration certs, lab reports, chain-of-custody, PDD, LCA) |
| **Validity** | Not expired (e.g., calibration cert date), correct format, readable, signed |
| **Consistency** | Values in documents match datapoints (e.g., meter serial in cert == meter in datapoint) |
| **Conformance** | Matches registry's required evidence per manifest |

### 17.2 Flow

```mermaid
flowchart LR
    A[Upload / link document] --> B[Classify document type]
    B --> C[Run validation checks]
    C --> D{Status}
    D -->|complete| E[✔ Valid]
    D -->|missing| F[⚠ Required doc missing]
    D -->|invalid| G[⛔ Expired / unreadable / mismatch]
    F & G --> H[Actionable feedback + fix CTA]
    E & F & G --> I[Evidence readiness → submit gate]
```

### 17.3 Evidence center wireframe
```
┌──────────────────────────────────────────────────────────────────────────┐
│ Evidence & Documents            Protocol: EW-1      Readiness: 4/5 ⚠       │
├──────────────────────────────────────────────────────────────────────────┤
│ Required for this protocol                                  [+ Upload]     │
│  ✔ Project Design Document        valid                                    │
│  ✔ LCA report                     valid                                    │
│  ⛔ CO₂ analyzer calibration cert  EXPIRED 02 May 2026   [Replace →]       │
│  ⚠ Chain-of-custody (Jun)         MISSING                [Upload →]        │
│  ✔ Mass-flow meter datasheet      valid · serial matches datapoint         │
├──────────────────────────────────────────────────────────────────────────┤
│ Submit blocked: 1 expired, 1 missing document.                             │
└──────────────────────────────────────────────────────────────────────────┘
```
Consistency checks tie documents to datapoints, so a mismatch (e.g., serial number) is shown inline with both sides.

## 18. Registry feedback / update / resubmit flow

The closed loop after submission — the part most fragmented today (§3.1 U7).

### 18.1 Lifecycle as the spine
A single normalized lifecycle (rendered with registry-specific stage labels from the manifest) is shown on Overview and Submissions:

```
Draft → Pre-screen → Validation → Monitoring → Submitted → In review → [Findings] → Verified → Issued
```
- **Status updates (I2)** arrive via **webhook** (push) where the registry supports it, else **poll**; they advance the strip and append to history — no manual refresh.
- The strip shows the **current stage**, time-in-stage, and any **open-issue badge**.

### 18.2 Findings (VVB issues) inbox
When a registry/VVB raises a finding (I5), it appears in **Submissions & Status** (and badges the sidebar + portfolio):

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Submissions & Status                 Stage: In review · 2 open findings    │
│ Draft ●─ … ─ Submitted ●─ In review ◐─ Verified ○─ Issued ○                │
├───────────────────────────────┬────────────────────────────────────────────┤
│ FINDINGS (2)        [Open ▾]   │  CRITICAL · Calibration cert expired       │
│ ⛔ Calibration cert expired    │  Raised by VVB Demo Reviewer · 12 Jun      │
│ ⚠ Mass-flow uncertainty       │  "The submitted calibration certificate    │
│                                │   expired before the monitoring period."   │
│                                │  Fix in: Evidence & Documents  [Go →]      │
│                                │  ┌─ Thread ──────────────────────────────┐ │
│                                │  │ VVB: please provide current cert      │ │
│                                │  │ [Reply…]                              │ │
│                                │  └───────────────────────────────────────┘ │
│                                │  [Reply]   [Mark resolved]                 │
└───────────────────────────────┴────────────────────────────────────────────┘
```

### 18.3 Update & resubmit
```mermaid
flowchart TD
    A[Finding received] --> B[Open finding detail]
    B --> C["Fix in…" deep link to source surface]
    C --> D[Correct data / replace document]
    D --> E[Re-run AI + doc checks]
    E --> F{All gates pass?}
    F -->|no| C
    F -->|yes| G[Reply / mark resolved]
    G --> H{Open critical findings == 0?}
    H -->|no| B
    H -->|yes| I[Resubmit enabled]
    I --> J[Resubmit to registry]
    J --> K[(Registry re-reviews)]
```

### 18.4 Submit / resubmit gate (canonical)
```typescript
canSubmit =
  aiScan.high === 0 &&                 // §16 differentiator A
  documents.missing === 0 &&           // §17 differentiator B
  documents.invalid === 0 &&
  openFindings.critical === 0 &&       // §18 registry feedback
  readiness.complete &&                // protocol/methodology checks
  registryConnection.ok;               // adapter ready (sandbox|live)
```
Every blocked submit shows **exactly which condition failed** and a link to fix it — never a disabled button without a reason.

---

# PART 5 — SYSTEM & BUILD

## 19. Multi-tenant architecture considerations

### 19.1 Tenancy model
```
Tenant (Organization)
 ├─ Members (users) ──< Roles: Owner · Admin · Analyst · Viewer · (external) Verifier
 ├─ Registry Connections  (N)  → { registry, credentials, sandbox|live, status }
 └─ Projects (N)
       └─ each project BOUND TO one registry connection
             └─ Reporting periods → Entries → Statements → Submissions → Findings
```

| Concern | Approach |
|---------|----------|
| **Isolation** | Every query scoped by `tenant_id`; row-level security on Supabase/Postgres. Tenant derived from JWT, never from client input. |
| **Credentials** | Registry API keys stored per *connection* (per tenant), encrypted at rest; never exposed to the browser. The existing `isometric_credentials` model generalizes to a `registry_connections` table. |
| **Project ↔ registry binding** | A project references a `registry_connection_id`; the project's registry is therefore fixed and the manifest is known. Removes today's implicit "current project / current registry" ambiguity. |
| **Local ↔ external IDs** | Keep the dual-ID pattern already in use (local UUID for lifecycle/issues/parity; external ID for registry calls), but make it explicit in the canonical `Project`/`Statement` models rather than ad-hoc mapping. |
| **Roles & permissions** | Submit/resolve gated by role (Analyst+); registry connection management = Admin/Owner; Verifier sees only assigned submissions + findings. |
| **Sandbox vs. live** | A property of the *connection*; surfaced as a persistent UI flag; prevents accidental live submissions. |
| **Quotas / scale** | Per-tenant rate limiting on registry calls; background webhook ingestion per tenant; pagination everywhere (volume scales with monthly issuance). |
| **Audit** | Append-only audit log per tenant (already partly present via `/audit-logs`) covering submissions, resolutions, AI dismissals, document replacements. |

### 19.2 Org / workspace switching
Top-bar **Org picker** (for users in multiple tenants, e.g. consultancies) re-scopes everything. Project picker is filtered to the active org. No cross-tenant data ever co-mingles in the UI.

### 19.3 URL schema (multi-tenant, deep-linkable)
```
/o/:orgId/projects                                   portfolio
/o/:orgId/p/:projectId/overview
/o/:orgId/p/:projectId/monitoring?period=2026-06
/o/:orgId/p/:projectId/monitoring/:entryId?view=components|calculation|datapoints|evidence
/o/:orgId/p/:projectId/quantification
/o/:orgId/p/:projectId/emissions
/o/:orgId/p/:projectId/evidence
/o/:orgId/p/:projectId/preflight
/o/:orgId/p/:projectId/statements/:statementId?view=details|entries|monitoring|emissions|submissions
/o/:orgId/p/:projectId/submissions?finding=:findingId      ← deep-link a blocker
/o/:orgId/settings/registries
/o/:orgId/ledger?tab=…
```
(If keeping the existing single-tenant routing short-term, retain `/v3/*` but plan the `/o/:orgId/...` shape for true multi-tenancy.)

## 20. Wireframe recommendations (summary)

All wireframes are inline in their sections; this is the index + the global frame:

| Surface | Section | Key elements |
|---------|---------|--------------|
| Portfolio dashboard | §12.1 | KPI cards, "Needs attention," project table (registry-agnostic columns) |
| Project Overview | §12.2 | Lifecycle strip, Next action, Health card, current period |
| Navigation chrome | §11.1 | Org+Project pickers, registry context chip, sandbox flag, project sidebar |
| Pre-flight (AI) | §16.4 | Risk score, severity-grouped explainable findings, fix links, gate notice |
| Evidence center | §17.3 | Required-doc checklist, validity states, consistency links, gate notice |
| Submissions & Status | §18.2 | Lifecycle strip, findings inbox (two-pane), thread, resubmit |

**Global UI frame** (applies to every surface):
```
[ Top bar: Org ▸ Project · Registry chip · Sandbox flag · User ]
[ Project sidebar ............. ][ Surface content with: page header (title + primary actions),
                                   contextual gate/health banners at top, then body ]
```
**Design system:** keep the **Ledger visual language** already adopted by V3 (`ledger.module.css` tokens — orange accent `#ff6b35`, glass surfaces, pill badges, 16px card radius, "Run checks ✨" purple). Reuse `V3PageHeader`, `V3DataTable`, `V3StatusBadge`, `V3DateRangePicker`, `V3PaginationFooter`, `V3EmptyState`, `V3PageSkeleton`. This guarantees visual consistency and avoids the legacy orange-gradient wizard styling.

## 21. Suggested component hierarchy

```
AppShell (multi-tenant chrome)
├── OrgSwitcher
├── ProjectSwitcher
├── RegistryContextChip (manifest-driven label + sandbox flag)
└── Routed surfaces
    ├── PortfolioDashboard
    │   ├── KpiCards
    │   ├── NeedsAttentionList        (blocker-sorted)
    │   └── ProjectsTable             (columns from manifest)
    ├── ProjectWorkspace
    │   ├── ProjectSidebar            (badges: findings, failed checks)
    │   ├── ProjectOverview
    │   │   ├── LifecycleStrip        (normalized; labels from manifest)
    │   │   ├── NextActionBanner
    │   │   ├── HealthCard            (AI · docs · methodology · readiness)
    │   │   └── CurrentPeriodCard
    │   ├── MonitoringData
    │   │   ├── ReportingPeriodPicker
    │   │   ├── EntriesTable          (← V3DataTable)
    │   │   └── EntryDetail
    │   │       ├── EntryHeader
    │   │       ├── ComponentsTab
    │   │       ├── CalculationTab
    │   │       ├── DatapointsTab
    │   │       └── EvidenceTab
    │   ├── Quantification (LCA)
    │   │   ├── MethodSettingsPanel
    │   │   └── NetNegativityBar
    │   ├── ProjectEmissions
    │   ├── EvidenceCenter            ← Differentiator B
    │   │   ├── RequiredDocChecklist  (from manifest)
    │   │   ├── DocumentValidationRow (completeness/validity/consistency)
    │   │   └── UploadModal
    │   ├── PreflightPanel            ← Differentiator A
    │   │   ├── RiskScoreHeader
    │   │   ├── AnomalyGroup (by severity)
    │   │   └── AnomalyCard (what/why/confidence/fix-link)
    │   ├── Statements
    │   │   ├── StatementsTable
    │   │   ├── CreateStatementModal  (period → auto-include entries)
    │   │   └── StatementDetail (details/entries/monitoring/emissions/submissions)
    │   └── SubmissionsStatus         ← registry feedback loop
    │       ├── LifecycleStrip
    │       ├── SubmitGatePanel       (canSubmit reasons)
    │       ├── FindingsInbox
    │       │   ├── FindingList (filter: open/resolved/severity)
    │       │   └── FindingDetail (thread, reply, resolve, fix-link)
    │       └── SubmissionHistory
    ├── LedgerWorkspace               (existing)
    └── OrgSettings
        ├── RegistryConnections       (connect, sandbox/live, status)
        ├── MembersAndRoles
        └── AuditLog

# Cross-cutting
RegistryAdapter (per registry)        — connect/list/create/submit/status/findings/capabilities
useRegistryManifest()                 — terminology, lifecycle stages, supports{}
useSubmitGate()                       — AI + docs + findings + readiness → canSubmit + reasons
useAnomalyScan(periodId)              — risk results (cached, debounced)
useDocumentValidation(projectId)      — required/valid/missing/invalid
useFindings(projectId)                — normalized registry feedback (webhook/poll)
useLifecycle(projectId)               — normalized stages + time-in-stage
```

**Reuse map** (extend, don't rebuild): keep V3 `hooks/*` (`useIsometricRemovals`, `useGhgStatements`, `useGhgEntryDetail`, `useProjectEmissions`, `useLCASettings`, `useVvbIssues`, `useSubmissionGate`) and generalize their internals behind the adapter. `useVvbIssues` → `useFindings`; `useSubmissionGate` gains the AI + doc conditions.

## 22. UX principles & rationale for decisions

| Decision | Rationale |
|----------|-----------|
| **Delete the legacy wizard entirely** | Two UIs for one job (U1) is the root cause of fragmentation. Removing it forces a single source of truth and halves maintenance/QA. |
| **State-driven workspace, not linear steps** | MRV is iterative and recurring (§4). "Next action" + lifecycle strip match real work; a 0→12 index does not (U3). |
| **Registry as context, not a workspace** | Users think in projects, not in our modules (U2). Binding a project to a registry connection makes the manifest available everywhere and removes ID ambiguity (U9). |
| **Capability-manifest-driven UI** | The only way to add registries without redrawing screens (U8). Canonical nouns + per-registry labels. |
| **AI + document checks as continuous gates** | These are the differentiators; burying them as steps (U6) wastes the advantage. As gates, they prevent errors reaching the VVB, shortening time-to-issuance — the core value prop. |
| **Explainability mandatory for AI** | Trust requires "what/why/confidence/where." Black-box scores get ignored or distrusted; explanations get acted on. |
| **Unified feedback loop surface** | Lifecycle + findings + resubmit in one place (fixes U7). Deep-linkable findings make support and triage fast. |
| **URL-addressable everything** | Shareable, bookmarkable, refresh-safe (fixes U5); essential for support and portfolio triage. |
| **Multi-tenant scoping explicit & visible** | Org→Project→Registry context prevents cross-tenant mistakes and supports agencies/consultancies (scales tenancy). |
| **Reuse Ledger design system + V3 bones** | Consistency, speed, and lower risk than a fresh rebuild. The V3 shell is already the right shape. |
| **Sandbox/live always visible** | Every registry has a test env; a persistent flag prevents costly accidental live submissions. |

## 23. Legacy DMRV removal plan

Remove `/process` safely by **migrating each capability to its new IA home first**, then deleting.

| Phase | Action | Risk control |
|-------|--------|--------------|
| **P0 — Foundations** | Formalize `RegistryAdapter` + `RegistryManifest`; wrap existing `/api/isometric` + `/api/parity` as `IsometricAdapter`. Add `registry_connections` + `tenant_id` scoping. | No UI change yet; pure seam. |
| **P1 — Promote Certify to default** | Make the project workspace (today's `/v3`) the landing surface; move **registry connection** + **project create/map** out of `/process` into **Org Settings** + **Projects → New project**. | `/process` still reachable; nothing deleted. |
| **P2 — Elevate differentiators** | Build **Evidence Center** (doc validation) and **Pre-flight** (AI anomaly) as gates; wire `useSubmitGate` to them. | Additive; gates can start in "warn" mode before "block." |
| **P3 — Close the loop** | Consolidate lifecycle + findings + resubmit into **Submissions & Status**; ingest status via webhook. Retire `IsometricRegistryHub`, `ValidationProgress`, scattered `IssuesInbox`. | Feature-flag the new surface; compare against old. |
| **P4 — Remove `/process`** | Delete the wizard, `IsometricSubmission` monolith, step-index nav, and the workspace switcher. Redirect `/process` → project workspace. | Only after parity verified by checklist below. |
| **P5 — Generalize** | Add the second registry (`PuroAdapter`) to prove registry-agnosticism end-to-end. | Validates the architecture in production. |

**Removal readiness checklist (must all pass before P4):**
- [ ] Registry connect + project create/map fully available outside `/process`.
- [ ] LCA, emissions, entries, statements, submit reachable in project workspace.
- [ ] AI anomaly + document validation gates live and blocking.
- [ ] Lifecycle, findings, resubmit consolidated and webhook-fed.
- [ ] All `/process` deep entry points redirected.
- [ ] Ledger unaffected (regression suite green).
- [ ] E2E smoke: connect → create → period → check → submit → finding → resubmit → issued.

## 24. Open decisions

| # | Question | Recommendation |
|---|----------|----------------|
| 1 | Product name for the MRV surface — "Certify" vs. "MRV"? | **"Certify"** (brand-friendly) understood internally as registry-agnostic; fall back to **"MRV"** if "Certify" reads as Isometric-only to users. |
| 2 | Multi-tenant routing now or later? | Adopt the `/o/:orgId/...` shape in the IA now; implement when true multi-org lands. Short-term, keep flat routes but model `tenant_id` in data. |
| 3 | AI gate: block or warn at launch? | **Warn first**, then flip `high` to **blocking** once false-positive rate is measured (dismiss-with-note feeds tuning). |
| 4 | Reporting-period model across registries | Default **contiguous** (Isometric/GS pattern); let the manifest declare `overlapping`/`free` per registry. |
| 5 | Status updates: webhook vs. poll | **Webhook where supported** (manifest `supports.webhooks`), poll fallback. |
| 6 | Build the second registry before or after deleting `/process`? | **After** (P5), but design the adapter/manifest before P4 so removal doesn't re-couple us to Isometric. |
| 7 | Verifier (VVB) access in-product? | Phase 2 — read assigned submissions + findings thread; not required for P0–P4. |

---

## Appendix — relationship to existing docs & code

- **Supersedes** `docs/project-v3-ui-refactor-spec.md` at the *product* level (that doc remains a valid engineering reference for the Isometric `/v3` tabs and their API mapping).
- **Reuses** the in-progress `Frontend/src/app/v3/*` shell, components, and hooks as the foundation for the project workspace.
- **Reuses** `ledger/*` design tokens and `RegistrySelector` patterns.
- **Builds on** existing backend `/api/isometric/*` and `/api/parity/*` — no rewrite; wrap as the first `RegistryAdapter`.
- **Removes** `Frontend/src/app/process/*` (the legacy DMRV wizard) per §23.

*This document defines the target experience. Implementation should proceed phase-by-phase per §23, validating parity before each deletion.*





