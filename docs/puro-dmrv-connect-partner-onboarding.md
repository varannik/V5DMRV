# Puro.earth dMRV Connect — Partner Onboarding & MinRV Integration Guide

**Version:** 1.0  
**Audience:** 44.01 Digitalisation team, Lauran Group, MinRV product/engineering  
**Purpose:** Define how to engage the Puro.earth team, secure API access, and integrate Puro as a first-class registry in MinRV — aligned with the existing Isometric pattern and the target registry-adapter architecture.

**Official references:**
- [dMRV Connect (Beta) overview](https://docs.api.puro.earth/dmrv/overview)
- [Authentication](https://docs.api.puro.earth/dmrv/concepts/authentication)
- [Environments](https://docs.api.puro.earth/dmrv/environments)
- [Glossary](https://docs.api.puro.earth/dmrv/concepts/glossary)
- MinRV technical runbook: [`infrastructure/docs/puro-earth-registry-integration.md`](../infrastructure/docs/puro-earth-registry-integration.md)

---

## 1. Executive summary

Puro.earth **dMRV Connect** is a machine-to-machine API for automating **audit package submission** and related integrations into **MyPuro 2.0** ([portal.puro.earth](https://portal.puro.earth)). MinRV should integrate as a **Partner** (dMRV platform) submitting data on behalf of a **Supplier** (carbon removal account holder), using the same architectural shape as Isometric: **backend-only API client → tenant-scoped credentials → orchestration service → registry adapter → UI workflow**.

**Critical constraints from Puro today:**
- API is in **Beta**; documentation is actively evolving.
- **Production only** for dMRV Connect: `https://api.portal.puro.earth/` — writes affect real MyPuro data.
- **UAT is not yet available** for dMRV Connect ([Environments](https://docs.api.puro.earth/dmrv/environments)).
- Auth is **Bearer API tokens** (`Authorization: Bearer pcs_...`), not OAuth client-credentials in the public docs ([Authentication](https://docs.api.puro.earth/dmrv/concepts/authentication)).

**MinRV current state:** methodology and calculation support for Puro exists (`Backend/schemas/puro.yml`, Puro branches in calculation/validation UI), but **no live Puro API client or `/api/puro` routes** exist yet. Env placeholders (`PURO_*`) and registry selection UI are partially wired; real connection verification mirrors Isometric only for Isometric.

---

## 2. MinRV’s role in the Puro ecosystem

Use Puro’s glossary consistently in all communication ([Glossary](https://docs.api.puro.earth/dmrv/concepts/glossary)):

| Puro term | Meaning | MinRV mapping |
|---|---|---|
| **Supplier** | Puro account holder with a registered facility | End client / project owner (e.g. Air Liquide facility operator) |
| **Partner** | dMRV provider submitting audit data on behalf of Supplier | **MinRV (44.01 platform)** |
| **Facility** | Physical/operational location for CDR activities | MinRV **Site / Asset** |
| **Monitoring period** | Time window for tracked CDR activities | MinRV **Reporting period** |
| **Framework** | Structured compliance requirements for a project | Maps to methodology + protocol rules (`puro.yml` + Puro Framework API) |
| **Framework instance** | Framework applied to a monitoring period | Created via API after period setup |
| **Document / Document instance** | Evidence requirements and submitted evidence | MinRV **Evidence Center** / document management |
| **Model** | Calculation structure (sections, formulas, fields) | Maps to MinRV **calculation engine** outputs |
| **Expected field value** | Required input for models | Maps to validated measurements + LCA parameters |
| **Batch** | Quantifiable CORC unit linked to sequestration metrics | Maps to MinRV **ledger / credit batch** after issuance |

**Positioning statement for Puro (use in intro emails):**

> MinRV is an enterprise Digital MRV platform operated by 44.01. We integrate with registry APIs as a **Partner dMRV system**, automating monitoring data quality, methodology calculations, evidence packaging, and audit submission on behalf of Suppliers. We are adding Puro.earth as a peer registry to our existing Isometric integration, using a registry-adapter architecture so Suppliers can connect Puro credentials, manage monitoring periods, and submit audit packages through one unified workspace.

---

## 3. Engagement approach — how to communicate with Puro

### 3.1 Recommended engagement sequence

| Phase | Goal | Owner | Duration |
|---|---|---|---|
| **0 — Internal alignment** | Confirm MinRV acts as Partner; pick pilot Supplier/facility/methodology (GSC) | 44.01 Product + Domain | 1 week |
| **1 — Intro & onboarding request** | Request dMRV Connect access + Partner onboarding | 44.01 commercial/domain lead | Week 1 |
| **2 — Technical discovery** | OpenAPI walkthrough, auth, sandbox/UAT roadmap, rate limits | 44.01 SA + Lauran Group TL | Weeks 2–3 |
| **3 — Pilot scoping** | Agree first end-to-end workflow (one monitoring period → submission) | Product + Puro + pilot Supplier | Weeks 3–4 |
| **4 — Integration build** | Implement `PuroAdapter` + `/api/puro` in MinRV | Lauran Group / engineering | Weeks 4–10 |
| **5 — Joint testing** | Production-beta testing with controlled data + Puro review | All parties | Weeks 10–12 |
| **6 — Production rollout** | Tenant-by-tenant enablement + support model | 44.01 ops | Post-pilot |

### 3.2 Who to contact at Puro

Per official docs, access is obtained by:
1. **Reaching out to Puro.earth** directly for onboarding, **or**
2. Granting a **dMRV Partner** access in the **MyPuro Portal** so the partner can manage data via API.

**Recommended contacts (use official channels first):**
- General / methodology: `contact@puro.earth` (also referenced in `Backend/schemas/puro.yml`)
- Partner onboarding: request via Puro commercial or partner programme (reference dMRV Connect Beta)
- Technical API questions: through assigned Puro integration contact after onboarding

**Do not** start production API writes until Puro confirms your Partner account and token scope.

### 3.3 Initial email template (to Puro)

**Subject:** Partner onboarding request — MinRV dMRV platform integration with dMRV Connect (Beta)

**Body:**

> Dear Puro.earth team,
>
> 44.01 is developing **MinRV**, an enterprise Digital MRV platform used to monitor carbon removal projects, run data quality and methodology calculations, package evidence, and submit audit data to registries. We already integrate with **Isometric Certify** and are now adding **Puro.earth** as a first-class registry via **dMRV Connect**.
>
> We intend to operate MinRV as a **Partner** system submitting audit data on behalf of **Supplier** account holders through the API documented at [dMRV Connect overview](https://docs.api.puro.earth/dmrv/overview).
>
> **We request:**
> 1. Partner onboarding for dMRV Connect (Beta) and guidance on token generation (MyPuro Portal or Partner API).
> 2. Confirmation of the **production** base URL and any planned **UAT/sandbox** environment and timeline.
> 3. OpenAPI specification access and a recommended **first integration workflow** (monitoring period setup → framework/document instances → data submission).
> 4. A technical point of contact for integration questions, beta change notifications, and submission validation support.
> 5. Confirmation of supported **methodologies/pathways** for our pilot (initial focus: **Geologically Stored Carbon — Edition 2024 v.2**).
>
> **Pilot context:** [Supplier name], [facility type], [expected first monitoring period dates].
>
> We are happy to share an architecture overview, security posture summary, and proposed test plan. Please advise the next steps for Partner access and onboarding calls.
>
> Best regards,  
> [Name] · 44.01 Digitalisation

### 3.4 Follow-up meeting agenda (60–90 min)

1. Roles: confirm MinRV = **Partner**, who is **Supplier** for pilot  
2. Auth: token issuance, rotation, scopes, IP restrictions (if any)  
3. Environment strategy: production-beta cautions; UAT ETA  
4. Walkthrough: monitoring period → framework instances → documents → model fields → submission  
5. Error handling: validation failures, idempotency, retries, partial submissions  
6. Status sync: polling vs webhooks; Registry Connect vs dMRV Connect boundaries  
7. Methodology codes: confirm official codes for GSC 2024 v.2 (MinRV YAML uses placeholder `GSC2024`)  
8. Support model: beta issue reporting, SLA, breaking-change notice period  
9. Joint test plan and go-live criteria  
10. Legal/commercial: Partner agreement, DPA, data residency

---

## 4. Questions to ask Puro (checklist)

Use this as a living questionnaire during discovery. Record answers in an internal **Puro Integration Contract** annex.

### 4.1 Access & commercial

- [ ] What is the official Partner onboarding process and timeline?
- [ ] Is a separate Partner agreement required beyond Supplier portal access?
- [ ] Can one Partner token serve multiple Suppliers, or is access per Supplier delegation?
- [ ] How does MyPuro Portal “share access to dMRV Partner” work in practice?
- [ ] What are fees, rate limits, and fair-use policies for dMRV Connect Beta?

### 4.2 Authentication & security

- [ ] Confirm token format (`pcs_...` Bearer) and generation path ([Authentication](https://docs.api.puro.earth/dmrv/concepts/authentication))
- [ ] Token lifetime, rotation, and revocation procedure
- [ ] Are separate tokens needed for dMRV Connect vs Registry Connect?
- [ ] IP allowlisting, mTLS, or other network constraints?
- [ ] Required security questionnaire / SOC2 / DPIA for Partners

### 4.3 Environments & safety

- [ ] When will **UAT** be available? ([Environments](https://docs.api.puro.earth/dmrv/environments))
- [ ] Until UAT exists, what is the **recommended safe testing approach** on production?
- [ ] Can Puro provide a dedicated test Facility/Supplier for Partner development?
- [ ] How are test submissions distinguished from live audit submissions in MyPuro?

### 4.4 Functional / API workflow

- [ ] Provide current **OpenAPI spec** URL and change-notification channel
- [ ] Confirm ordered workflow: Facility → Monitoring period → Framework instance → Document instances → Model field values → Submission
- [ ] Which endpoints are **read vs write** for Partners?
- [ ] How are **Models customized** per methodology ([docs reference “Models customization” guide])?
- [ ] What constitutes a complete **audit package** for GSC?
- [ ] Idempotency: recommended keys for resubmission / duplicate protection
- [ ] Validation error format and field-level remediation guidance

### 4.5 Status, findings & post-submit

- [ ] How does MinRV receive submission status updates (poll interval, webhooks)?
- [ ] Is VVB/findings data exposed via dMRV Connect or only via portal?
- [ ] Resubmit workflow: update in place vs new submission object?
- [ ] Relationship between **dMRV Connect** (audit submission) and **Registry Connect** (CORC lifecycle) — which APIs for issuance/transfer/retire?

### 4.6 Methodology & data mapping

- [ ] Confirm official **methodology/framework codes** for GSC Edition 2024 v.2
- [ ] Unit conventions (tonnes CO₂, dates UTC, numeric precision)
- [ ] Required monitoring frequency and parameter catalogue for GSC/DACCS/BECCS
- [ ] Mapping from MinRV calculation outputs to Puro **Model fields / Expected field values**
- [ ] Document types required per pathway (DACCS vs BECCS)

### 4.7 Operations

- [ ] Rate limits (requests/min) and bulk submission patterns
- [ ] Maintenance windows and API versioning policy
- [ ] Partner support channel and escalation for production incidents
- [ ] Audit/log retention expectations for Partner systems

---

## 5. Information to provide **to** Puro (builds trust, speeds onboarding)

Prepare a **Partner capability pack** (PDF or shared doc):

| Section | Content |
|---|---|
| **Company & product** | 44.01, MinRV purpose, enterprise DMRV scope |
| **Integration role** | MinRV as Partner; Suppliers remain data owners |
| **Architecture** | Backend-only integration, no browser-direct API calls; AWS-hosted |
| **Security** | TLS, secrets in AWS Secrets Manager, tenant isolation, audit logs |
| **Data handled** | Monitoring measurements, LCA/emissions, documents/evidence — no unnecessary PII |
| **Existing registry** | Isometric Certify integration (reference maturity) |
| **Pilot scope** | One Supplier, one Facility, one monitoring period, GSC methodology |
| **Test plan** | Phased rollout; production-beta caution until UAT available |
| **Contacts** | Product owner, solution architect, technical lead, security contact |

---

## 6. Technical integration approach (best practices)

### 6.1 Architecture principle — mirror Isometric, isolate Puro

MinRV already integrates Isometric correctly at the pattern level:

```
Frontend (UI)  →  MinRV Backend (/api/puro/*)  →  puroApiClient  →  Puro dMRV Connect API
                         ↓
                   PostgreSQL mappings + audit log
```

**Rules:**
- **Never** call Puro from the browser (tokens must not reach the client).
- **One microservice/adapter per registry** — `PuroAdapter` separate from `IsometricAdapter` (see SRS registry architecture).
- **Tenant-scoped credentials** — each org connects its own Puro token; store encrypted per tenant.
- **Normalized domain model** in UI — Project, Reporting Period, Statement, Evidence, Submission, Finding — with Puro terminology from a **manifest**.

### 6.2 Target component map (new vs existing)

| Component | Status in repo today | Action |
|---|---|---|
| `Backend/schemas/puro.yml` | ✅ Exists (GSC 2024 v.2 implementation) | Validate codes with Puro; version updates |
| `Backend/service/registryService.js` | ⚠️ PURO env vars + clientId check only | Add `verifyPuroConnection()` like Isometric |
| `Backend/service/isometricApiClient.js` | ✅ Reference pattern | Mirror → `puroApiClient.js` |
| `Backend/routes/isometricRoutes.js` | ✅ ~80 endpoints | Create `puroRoutes.js` (phase 1 subset) |
| `Backend/service/dynamicCalculationEngine.js` | ✅ Puro calculations | Map outputs → Puro model fields |
| `Frontend/.../CreditRegistry.tsx` | ✅ Puro selectable | Add real connect flow + branch to Puro workspace |
| `Frontend/.../isometricAPI.ts` | ✅ Reference | Create `puroAPI.ts` |
| `puroApiClient.js`, `puroService.js`, DB tables | ❌ Missing | Build per runbook |
| V3 / Certify workspace | ✅ Isometric-first | Generalize to `PuroAdapter` + manifest |

Detailed file-level plan: [`infrastructure/docs/puro-earth-registry-integration.md`](../infrastructure/docs/puro-earth-registry-integration.md).

### 6.3 Phase 1 API surface (MinRV backend)

Implement under `/api/puro` (all routes: `authMiddleware`, tenant-scoped, audited):

| Endpoint | Purpose |
|---|---|
| `POST /api/puro/connect` | Test Bearer token against Puro API |
| `GET /api/puro/status` | Connection health per tenant |
| `POST /api/puro/credentials/save` | Persist encrypted tenant credentials |
| `GET /api/puro/facilities` | List Supplier facilities (Puro projects) |
| `POST /api/puro/facilities/map` | Link MinRV project ↔ Puro facility |
| `POST /api/puro/monitoring-periods` | Create/select monitoring period |
| `GET /api/puro/requirements/:methodologyCode` | Special requirements checklist |
| `POST /api/puro/requirements/validate` | Gate before submit |
| `POST /api/puro/submissions` | Submit audit package / field values |
| `GET /api/puro/submissions/:id` | Poll submission status |
| `GET /api/puro/dashboard` | Aggregated UI status |

Optional phase 2: webhook receiver with signature verification for async status.

### 6.4 Puro workflow mapped to MinRV UX

Align with the Certify-as-core product direction (`docs/dmrv-certify-product-redesign.md`):

```
1. Org Settings → Connect Puro (Bearer token)           [Partner auth]
2. Projects → New/Link project → Puro Facility          [Facility mapping]
3. Monitoring Data → reporting period                   [Monitoring period]
4. Quantification / LCA / Emissions                     [Model inputs — local calc]
5. Evidence Center → document instances                 [Document instances]
6. Pre-flight → DQA + doc validation gates              [MinRV differentiators]
7. Statements → assemble period package                 [Framework instance]
8. Submissions & Status → submit + poll/findings        [dMRV Connect write/read]
9. Ledger → CORC lifecycle                              [Registry Connect — later phase]
```

**Important:** Until UAT exists, steps 7–8 on production must use a **Puro-approved test Facility** only.

### 6.5 Auth implementation note (env vs reality)

MinRV `.env.example` currently defines:

```
PURO_API_BASE=
PURO_CLIENT_ID=
PURO_CLIENT_SECRET=
PURO_TOKEN_ENDPOINT=
```

Puro’s public docs describe **Bearer API tokens** (`pcs_...`), not OAuth client credentials. During Puro discovery:

- Confirm whether `PURO_TOKEN_ENDPOINT` / client secret model applies to your Partner contract.
- If not, refactor to **`PURO_API_TOKEN`** (per tenant) stored in Secrets Manager.
- Update `registryService.verifyApiKey()` — today it only compares `apiKey === PURO_CLIENT_ID`, which is **not** a live API verification (unlike `verifyIsometricConnection()`).

### 6.6 Data mapping strategy

| MinRV source | Puro target (conceptual) |
|---|---|
| `measurements` / DQA-validated data | Expected field values / model inputs |
| `puro.yml` calculation outputs | Model formula results |
| LCA / project emissions | Framework-specific emission fields |
| `documentService` uploads | Document instances + file references |
| Project + site metadata | Facility + monitoring period context |
| Submission run record | Audit package / submission ID |

Centralize mappings in `Backend/config/puroFieldMappings.js` — do not scatter in controllers.

### 6.7 Production-beta safety controls (until UAT)

Because [UAT is not available](https://docs.api.puro.earth/dmrv/environments):

1. Feature flag: `ENABLE_PURO_INTEGRATION=false` by default  
2. Require explicit `PURO_ALLOW_PRODUCTION_WRITES=true` for submit endpoints  
3. Confirm test Facility ID with Puro before any write  
4. Log all requests/responses (redact tokens) with correlation IDs  
5. Idempotency keys on every submission  
6. Human approval step in UI before final submit (“Submit to Puro Production”)  
7. Rollback switch: disable writes, preserve read-only status sync  

---

## 7. Gap analysis — current codebase vs target

| Area | Current | Gap | Priority |
|---|---|---|---|
| Live Puro API | None | Build `puroApiClient.js` | P0 |
| Credential verify | Static clientId match | Real Bearer test call | P0 |
| Backend routes | No `/api/puro` | Add routes + controller | P0 |
| DB persistence | No Puro tables | Migrations for mappings/sync | P0 |
| Frontend API | No `puroAPI.ts` | Add typed client | P1 |
| Puro UX branch | Wizard only | Certify workspace + requirements gate | P1 |
| Methodology code | `GSC2024` placeholder in YAML | Confirm with Puro | P0 |
| Registry Connect | Not started | CORC lifecycle after dMRV pilot | P2 |
| Webhooks | Not started | Ask Puro if available | P2 |
| Multi-tenant credentials | Env-global PURO_* | Per-tenant Secrets Manager | P1 |

---

## 8. Recommended delivery phases

### Phase A — Partner access & discovery (no prod writes)
- Send onboarding email; hold discovery workshop  
- Obtain token + OpenAPI; answer questionnaire §4  
- Confirm methodology codes; update `puro.yml` metadata  
- Document internal **Puro Integration Contract** annex  

### Phase B — Connect & read path
- `puroApiClient` + `POST /connect`, `GET /status`, `GET /facilities`  
- Tenant credential storage; fix auth model per Puro answers  
- UI: Org Settings → Connect Puro  

### Phase C — First write path (controlled)
- Monitoring period + requirements validation  
- Map MinRV calculations → Puro model fields  
- Submit one audit package for pilot period; poll status  
- E2E test with Puro review  

### Phase D — Productize
- Findings/resubmit loop in Submissions & Status UI  
- Registry manifest for Puro terminology  
- Observability, runbooks, feature-flag rollout  
- Registry Connect for CORC ledger sync (separate API programme)  

---

## 9. Success criteria

**Partner onboarding complete when:**
- Puro confirms MinRV as registered Partner with valid API token(s)  
- OpenAPI + workflow documented internally  
- Methodology codes validated against official GSC 2024 v.2  

**Technical integration complete (Phase 1) when:**
- Tenant can connect Puro, map facility, complete requirements gate  
- One monitoring period submitted via dMRV Connect with traceable audit log  
- Status visible in MinRV Submissions UI  
- Isometric flows unaffected (regression green)  

---

## 10. Related MinRV documents

| Document | Use |
|---|---|
| [`infrastructure/docs/puro-earth-registry-integration.md`](../infrastructure/docs/puro-earth-registry-integration.md) | Step-by-step engineering runbook |
| [`docs/dmrv-certify-product-redesign.md`](./dmrv-certify-product-redesign.md) | UX/workflow target (Certify-as-core, adapter model) |
| [`docs/dmrv-certify-ui-ux-diagrams.md`](./dmrv-certify-ui-ux-diagrams.md) | Visual IA and PuroAdapter in diagrams |
| [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) | Current system + Isometric pattern |
| [`Backend/schemas/puro.yml`](../Backend/schemas/puro.yml) | GSC methodology implementation (verify with Puro) |

---

## 11. Quick reference — key messages for Puro calls

1. **MinRV is a Partner dMRV platform**, not a Supplier.  
2. We want **dMRV Connect** for audit submission; **Registry Connect** may follow for CORC lifecycle.  
3. We already ship **Isometric** — Puro should be a **second adapter**, not a forked product.  
4. **UAT unavailable** is our biggest risk — we need a safe test path on production Beta.  
5. Our pilot targets **GSC Edition 2024 v.2** — please confirm official framework/methodology codes.  
6. We will **never expose API tokens in the browser**; all calls are server-side with audit trails.  
7. We need clarity on **status/findings/resubmit** APIs to close the verification loop in one UI.

---

*Document owner: 44.01 Digitalisation · Review after each Puro discovery session and update the Integration Contract annex.*
