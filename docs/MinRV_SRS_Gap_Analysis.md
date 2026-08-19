# MinRV SRS — Gap Analysis & Additional Points to Include

**Reviewed document:** `docs/MinRV_SRS_LauranGroup.docx` (Rev 00, 06 Jul 2026)
**Reviewed against:** the actual MinRV codebase and internal docs (`ARCHITECTURE.md`, `TENANCY_AND_AUTH.md`, `dmrv-certify-product-redesign.md`)
**Purpose:** capture points that are **missing, ambiguous, or under-specified** in the SRS before it is signed off with Lauran Group. Each item below is drafted so it can be pasted into (or referenced from) the SRS.

> Overall the SRS is strong and well-structured. The gaps below are mostly about (a) the relationship between the existing live product and the target "clean" AWS build, (b) existing product features that are silent in the SRS, and (c) a handful of standard enterprise non-functional / governance clauses.

---

## How to read this document

- **[CRITICAL]** — a real ambiguity or omission that can cause scope/cost/timeline disputes. Resolve before sign-off.
- **[FEATURE GAP]** — functionality that already exists in the prototype but is not covered by the SRS. Decide: keep / rebuild / defer.
- **[NFR/GOV]** — a non-functional or governance clause that enterprise agreements normally include.
- **[HYGIENE]** — document quality issues in the .docx itself.

Suggested requirement IDs follow the SRS's own scheme (`FR-XXX-NNN`, `NFR-XXX-NNN`) and MoSCoW priorities.

---

## 1. Critical gaps (resolve before sign-off)

### 1.1 [CRITICAL] Rebuild vs. re-engineer vs. lift-and-shift is never stated
The SRS says the prototype "must be re-engineered into a production-grade platform," but the **reference AWS architecture is a completely different stack** from what exists today:

| Concern | Prototype (today) | SRS reference target |
|---|---|---|
| Compute | Node/Express + Next.js on PM2/single host | EKS or ECS Fargate |
| Relational DB | Supabase (managed Postgres) | RDS/Aurora PostgreSQL |
| Time-series | `s3_data` table + S3 CSVs | Timestream or TimescaleDB |
| Streaming | none | MSK / Kinesis / IoT Core |
| ML hosting | FastAPI + local models (+ optional MLflow) | SageMaker |
| LLM | **Azure OpenAI** | **Amazon Bedrock** |
| Auth | AWS Cognito | AWS Cognito (aligned) |

This is effectively a **re-platforming + partial rewrite**, not a lift-and-shift. The SRS must state explicitly which of these is expected, because it drives cost, timeline and risk:
- **Add a requirement** stating the intended approach (e.g. "Lauran Group shall re-engineer the prototype onto the target AWS architecture; existing business logic and data models should be reused where practical, subject to 44.01 approval").
- **Explicitly call out migrations off** Supabase → Aurora and **Azure OpenAI → Bedrock**, since both are non-trivial and currently in the live product.
- State how much of the existing codebase is expected to be **reused vs. reimplemented** (the fee/effort assumption depends on this).

### 1.2 [CRITICAL] No data migration / cutover plan from the existing LIVE system
There is a **live production deployment today** (`minrv.4401.earth`) with real tenants, projects, measurements, S3 sensor data, documents and Isometric sync state. The SRS treats this as a greenfield build (`Introduction`, `Deployment` sections) and only mentions handing over "sample datasets." Missing:
- A **data migration requirement**: migrate existing tenants, users (Cognito pool), projects/subprojects, measurements, S3 objects, documents, and registry/Isometric state into the new platform.
- A **cutover / go-live plan**: parallel run, freeze window, rollback, and reconciliation between old and new systems.
- Whether the **existing Cognito user pool** is reused or users are re-provisioned.
- A statement about the fate of the current production system after M5 (decommission date, read-only archive).

> Suggested: `FR-MIG-001..005` (Must) — data migration, verification/reconciliation, cutover runbook, rollback plan, legacy decommission.

### 1.3 [CRITICAL] Multi-tenancy requirements are absent (but the system is multi-tenant)
The SRS says the initial deployment is "a single production instance for one client project context" and specifies 100 users — but the current architecture is **multi-tenant** (`tenants`/`user_tenants`, `tenant_id` on domain tables), and `TENANCY_AND_AUTH.md` documents that **tenant isolation is soft** (no RLS, client can pass arbitrary `tenantId`, `/api/users` unauthenticated). The SRS should decide and state:
- Is the new platform **single-tenant** or must it preserve **multi-tenant** capability? (This is a major architectural decision.)
- If multi-tenant is retained, add **hard isolation requirements**: server-side enforcement that the caller's tenant matches the requested tenant on every route; PostgreSQL RLS or equivalent; JWT-derived tenant (not client-supplied); protection of all admin/user endpoints.

> Suggested: `FR-PLT-011` (Must) — "Tenant isolation shall be enforced server-side on every request from the authenticated principal; no endpoint shall trust a client-supplied tenant identifier."

### 1.4 [CRITICAL] Scope conflict: existing Puro/Verra support vs. "Isometric only"
The SRS scopes registry integration to **Isometric only** and puts multi-registry "out of scope (architecture readiness only)". But the prototype **already implements Puro.Earth and Verra** methodologies/schemas and a registry-agnostic wizard. The SRS must state what happens to that existing functionality:
- Retained and maintained as-is? Ported to the new platform? Deprecated/frozen?
- If it must be preserved, "Isometric only" understates the delivery scope and should be corrected.

---

## 2. Functional scope gaps — features that exist today but are silent in the SRS

Each of these is in the current product but not in the SRS functional sections. For each, decide **keep / rebuild / defer** and add a requirement or an explicit out-of-scope line.

### 2.1 [FEATURE GAP] Conversational AI assistant (floating chat)
The product has a **floating AI chat assistant** (Azure OpenAI, `/api/chat`). The SRS only specifies the *AI Verification Assistant*, not a general assistant. Decide whether the chat assistant is retained; if so, specify it (model hosting on Bedrock per the AI-boundary rule, guardrails, data-scope, disclaimers).

### 2.2 [FEATURE GAP] Public buyer portfolio / share links
`/portfolio/[token]` provides **unauthenticated public share links** for buyers (`createBuyerPortfolioTable`). Public, no-auth surfaces have specific security implications (token entropy, expiry, revocation, rate limiting, data minimisation). Add a requirement or mark out of scope.

### 2.3 [FEATURE GAP] VVB engagement / findings workflow
The SRS lists accredited VVB verification as out of scope (correct), but the product has a **VVB engagement workflow** (`VVBManager`, findings/issues inbox, update-and-resubmit loop). This is the workflow to *coordinate* a real VVB, not to perform verification — it is in-scope product behaviour and should be specified (FR-VER area or a new FR-VVB group).

### 2.4 [FEATURE GAP] Stakeholder review, Carbon Data Management hub, Data-flow visualisation
`/stakeholder-review`, `/carbon-data-management`, and the data-flow visualisation views exist in the product but are not named in the SRS. Either fold them into the relevant FR groups explicitly or list them out of scope.

### 2.5 [FEATURE GAP] Subscription / billing surface
A `/subscription` page exists. If commercial/subscription management is expected in the platform, specify it; otherwise state it is out of scope (likely out of scope for this phase, but should be explicit).

### 2.6 [FEATURE GAP] Region-specific emission-factor datasets
The prototype ships **UAE/Oman-optimised emission factors**. The SRS covers reference-data management generically but not the requirement to migrate/maintain these curated factor sets. Add a line confirming they are carried over as versioned reference data.

### 2.7 [FEATURE GAP] Real-time monitoring & visualisation dashboards
The product has monitoring/visualisation endpoints (flow/pressure metrics, SSE lifecycle stream). The SRS mentions dashboards generically; confirm the real-time/streaming dashboards are in scope and specify refresh/latency expectations.

---

## 3. Non-functional & governance gaps

### 3.1 [NFR/GOV] Accessibility
No accessibility requirement exists. Enterprise UIs normally target **WCAG 2.1 AA**.
> `NFR-USB-001` (Should) — "The web UI shall conform to WCAG 2.1 AA; conformance verified by automated and manual audit before M4."

### 3.2 [NFR/GOV] Data protection & privacy regime
No mention of GDPR / applicable data-protection law, PII classification, data-subject rights, data residency law, or a data-processing agreement. Given carbon/corporate data and human users:
> `NFR-SEC-008` (Must) — data classification and handling; PII inventory; data-subject request handling; region/residency confirmed at Design Freeze (ties to the existing "data residency confirmed in WP1" note).

### 3.3 [NFR/GOV] Compliance posture / certifications
No statement about SOC 2 / ISO 27001 alignment or the client's security-assurance expectations. Even if certification is not pursued this phase, state the target control baseline (the SRS already cites OWASP ASVS — extend to an explicit control framework and audit-evidence expectation).

### 3.4 [NFR/GOV] Cloud cost management / FinOps
AWS costs are billed to 44.01, but there is no requirement for **cost guardrails**: mandatory resource tagging for cost allocation, budgets/alerts, right-sizing, and non-prod auto-shutdown. Add a FinOps requirement so the account owner isn't exposed to uncontrolled spend.
> `NFR-OPS-007` (Must) — tagging standard, AWS Budgets with alerts, cost review in weekly report, non-prod scheduled shutdown.

### 3.5 [NFR/GOV] SLOs / error budgets / support SLA
The SRS sets an availability target (99.5%) and mentions "hypercare" but never defines the **support SLA**: hypercare duration, support hours, severity definitions, response/resolution times, escalation path, and on-call. Add a support & maintenance SLA table (referencing the SoW where commercial).

### 3.6 [NFR/GOV] AI governance beyond FR-VER
FR-VER covers guardrails for the verification assistant, but there is no cross-cutting **responsible-AI** clause: mandatory human-in-the-loop for AI outputs, prompt-injection defences, hallucination/uncertainty handling, LLM input/output logging & retention, and cost/rate limits for LLM calls.
> `NFR-SEC-009` (Must) / `FR-VER-008` (Should) — responsible-AI controls and prompt-injection protection for all AI features (chat + verification).

### 3.7 [NFR/GOV] API lifecycle: versioning & deprecation policy
A versioned REST API is required, but there is no **deprecation policy** (support window for old versions, breaking-change notice period). Add one so future enterprise integrations are protected.

### 3.8 [NFR/GOV] Zero-downtime DB schema migration
NFR-AVL-004 covers app deployment, but not **database migrations**. Add a requirement for backward-compatible, zero-downtime schema migrations with rollback (important given the live-data migration in §1.2).

### 3.9 [NFR/GOV] Concurrency / multi-user editing
No requirement for optimistic locking / conflict handling when multiple users edit the same project data. Add one to avoid silent overwrites in a 25-concurrent-user system.

### 3.10 [NFR/GOV] Webhook security
The product consumes registry/certify **webhooks**. Specify signature verification, replay protection, and idempotency for all inbound webhooks (FR-REG or FR-integration area).

### 3.11 [NFR/GOV] Product analytics / telemetry
No requirement for usage analytics / product telemetry (adoption metrics, feature usage) — often expected for an enterprise rollout. Add as Should, with privacy constraints.

### 3.12 [NFR/GOV] Open-source license compliance
CI security scanning is required, but not **OSS license compliance** (permitted-license policy, SBOM generation, license scanning in CI). Add given 44.01 owns and will run the code long-term.
> `NFR-OPS-008` (Should) — SBOM per release; license policy enforced in CI; no copyleft-incompatible dependencies without written approval.

---

## 4. Process, delivery & legal gaps

### 4.1 [GOV] Risk register / risk management
The delivery model has stand-ups and weekly reports but no explicit **risk register** deliverable or risk-management cadence. Add it as a standing deliverable.

### 4.2 [GOV] Change-control detail
Change control is referenced but not defined: who raises, who approves, how impact on scope/timeline/fee is assessed, and the fact that M5 is fixed. Add a short change-control procedure (or reference the SoW section explicitly).

### 4.3 [GOV] Environment/data exit & portability at contract end
IP ownership is covered (44.01 owns everything), but there is no clause on **handover of live data, secrets rotation, and full environment control transfer** at the end of engagement / hypercare. Add an exit-handover clause.

### 4.4 [GOV] Third-party dependency & vendor risk (Supabase, Azure, Isometric)
The SRS should acknowledge the migration away from **Supabase** and **Azure OpenAI** (see §1.1) and any transitional dual-running, plus dependency on **Isometric sandbox availability dates** as a schedule risk (partially in Assumptions — make it a tracked dependency with dates).

### 4.5 [GOV] Definition of "production-like" test sizing
"Production-like sizing" for Test is stated but not quantified. Tie it to the NFR-PRF load profile so performance results are meaningful.

### 4.6 [GOV] Acceptance criteria for UI/UX quality
FR-PLT-010 requires a redesigned "professional enterprise UI standard" but there is no **measurable** UX acceptance (design-system delivery, approved Figma/design tokens, usability pass, WCAG). Make UI acceptance objective and reference the design deliverable.

---

## 5. Document hygiene issues (in the .docx itself)

- **[HYGIENE]** The **Table of Contents / Table of Figures / Table of Tables are not regenerated** — they still show template placeholders ("Template Heading lvl1 (should be numbered)", "Template Subheading lvl2", "Sample table and caption template"). Regenerate the TOC before issuing.
- **[HYGIENE]** **Table caption numbering restarts per section**, producing several tables all captioned "Table 1", "Table 2", etc. Use continuous numbering (or section-scoped like "Table 6-1") so tables are uniquely referenceable.
- **[HYGIENE]** The **Hold List and Registered Holders tables are empty/placeholder** ("Text", "Copy 1", "Copy 2"). Fill or remove before formal issue.
- **[HYGIENE]** Consider adding a **glossary entry and requirement group** for any features kept from §2 (e.g. FR-VVB, FR-MIG) so the traceability matrix is complete.

---

## 6. Suggested new/adjusted requirements (quick reference)

| ID (suggested) | Area | Requirement (summary) | Priority |
|---|---|---|---|
| Approach note | §1.1 | State re-engineer vs rewrite; call out Supabase→Aurora and Azure→Bedrock migrations; define reuse expectation | Must |
| FR-MIG-001..005 | §1.2 | Migrate live tenants/users/data/S3/registry state; reconcile; cutover; rollback; legacy decommission | Must |
| FR-PLT-011 | §1.3 | Server-side tenant isolation on every request; no client-supplied tenant trust; RLS or equivalent | Must |
| Scope note | §1.4 | Clarify fate of existing Puro/Verra functionality | Must |
| FR-CHAT-001 | §2.1 | Specify (or exclude) conversational AI assistant | Should |
| FR-PORT-001 | §2.2 | Public buyer-portfolio share links: token expiry/revocation/rate-limit/data-min | Should |
| FR-VVB-001..00n | §2.3 | VVB engagement & findings/resubmit workflow (not accredited verification) | Must |
| FR-REF-001 | §2.6 | Migrate & version curated UAE/Oman emission-factor datasets | Should |
| NFR-USB-001 | §3.1 | WCAG 2.1 AA conformance | Should |
| NFR-SEC-008 | §3.2 | Data protection/privacy, PII handling, residency | Must |
| NFR-OPS-007 | §3.4 | FinOps: tagging, budgets/alerts, non-prod shutdown | Must |
| Support SLA | §3.5 | Hypercare duration + severity/response/resolution + escalation | Must |
| NFR-SEC-009 / FR-VER-008 | §3.6 | Responsible-AI + prompt-injection controls across all AI features | Must/Should |
| API-DEP-001 | §3.7 | API version support window & deprecation notice | Should |
| NFR-AVL-005 | §3.8 | Zero-downtime, reversible DB schema migrations | Must |
| NFR-DATA-001 | §3.9 | Optimistic locking / edit-conflict handling | Should |
| NFR-SEC-010 | §3.10 | Webhook signature verification, replay protection, idempotency | Must |
| NFR-OPS-008 | §3.12 | SBOM + OSS license policy in CI | Should |
| Risk register | §4.1 | Standing risk register + review cadence | Must |
| Exit handover | §4.3 | Data/secret/environment handover at engagement end | Must |

---

## 7. Recommended clarifying questions to send Lauran Group / align internally

1. Is this a **re-engineer of the prototype** onto the target AWS stack, a **rewrite**, or a **lift-and-shift**? How much existing code is reused?
2. Do we **migrate the live production data and users**, or start clean? What is the cutover and legacy-decommission plan?
3. Is the new platform **single-tenant or multi-tenant**? If multi-tenant, is hard isolation (RLS + server-side enforcement) required this phase?
4. What happens to existing **Puro/Verra** methodology support — keep, port, or freeze?
5. Are the **chat assistant, buyer portfolio, VVB workflow, stakeholder review, carbon-data hub, subscription** page in scope, or out?
6. Confirm the migration off **Azure OpenAI → Bedrock** and **Supabase → Aurora** is in scope and funded.
7. What is the required **support SLA / hypercare** (duration, hours, severities, response times)?
8. What are the **data-protection / residency / security-assurance** obligations for the end client?
