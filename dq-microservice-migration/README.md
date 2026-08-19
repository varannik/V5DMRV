# DataSentinel DQ Microservice — Migration Documentation Pack

**Purpose:** Portable source of truth for integrating with, or migrating onto, the DataSentinel Data Quality (DQ) platform microservices.

**Audience:** Engineers owning a host application, partner portal, ETL pipeline, or UI that must call the DQ Platform API.

**How to use this pack:** Copy the entire `dq-microservice-migration/` folder into your target repository (e.g. `docs/dq-microservice-migration/`). Treat this folder as the contract for how your system talks to DQ. Do not call engine workers directly.

---

## Quick start (5 minutes)

| Step | Action | Doc |
|------|--------|-----|
| 1 | Understand what you integrate with | [`01-overview/`](./01-overview/) |
| 2 | Know the architecture boundary | [`02-architecture/`](./02-architecture/) |
| 3 | Import the OpenAPI contract | [`03-api-contract/openapi/`](./03-api-contract/openapi/) |
| 4 | Wire auth + upload → run → poll | [`04-integration/`](./04-integration/) |
| 5 | Follow the migration checklist for your case | [`06-migration/`](./06-migration/) |

**Hard rule:** Your application talks **only** to the **Platform API** (`/api/v1`). The DQA, Correction, and AI engines are private SQS workers — never HTTP targets for UIs or partners.

---

## Folder map

```
dq-microservice-migration/
├── README.md                          ← you are here
├── 01-overview/                       What DQ is and the end-to-end pipeline
├── 02-architecture/                   System boundaries, auth planes, AWS layout
├── 03-api-contract/                   OpenAPI + endpoints by feature
│   └── openapi/
│       └── datasentinel-platform-api.openapi.json
├── 04-integration/                    Auth, workflows, webhooks, checklists
├── 05-engines/                        What each worker does (internal context)
├── 06-migration/                      Phased plans + cutover checklists
└── 07-reference/                      Events, rules, env vars, glossary
```

| Folder | Read when you need… |
|--------|---------------------|
| [`01-overview`](./01-overview/) | Product pipeline and one-page summary |
| [`02-architecture`](./02-architecture/) | Why Platform API is the only public surface |
| [`03-api-contract`](./03-api-contract/) | Machine-readable contract + feature → endpoint map |
| [`04-integration`](./04-integration/) | Concrete steps to call the API from your repo |
| [`05-engines`](./05-engines/) | Background on DQA / Correction / AI workers |
| [`06-migration`](./06-migration/) | How to move an existing system onto DQ |
| [`07-reference`](./07-reference/) | Event schemas, dimensions, config, terms |

---

## Source systems (upstream)

This pack was extracted from the DataSentinel platform monorepo. Upstream service names:

| Service | Role | Exposure |
|---------|------|----------|
| `datasentinel-platform-api` | Public REST + orchestration + RDS | Public ALB |
| `datasentinel-dqa-engine` | Quality assessment (28 rules, 8 dimensions) | Private SQS |
| `datasentinel-correction-engine` | Rule-based correction suggestions | Private SQS |
| `datasentinel-ai-engine` | ML suggestions + model training | Private SQS |
| `datasentinel-contracts` | Shared event/schema package | Internal dependency |
| `datasentinel-infra` | CloudFormation (VPC, RDS, ECS, SQS, S3) | IaC |

When the Platform API changes, regenerate and replace:

`03-api-contract/openapi/datasentinel-platform-api.openapi.json`

---

## Ownership in the host repo

Recommended after you copy this pack:

1. Add a short pointer in your repo root `README.md` → this folder.
2. Assign an owner (team or CODEOWNERS path) for `docs/dq-microservice-migration/`.
3. Pin the OpenAPI file in CI (contract tests / codegen).
4. Bump a `CONTRACT_VERSION` note in [`03-api-contract/README.md`](./03-api-contract/README.md) when you refresh the JSON.

---

## Suggested reading order by role

| Role | Path |
|------|------|
| **Backend integrator** | Overview → Architecture → Integration → OpenAPI |
| **Frontend / Admin UI** | Overview → API contract (endpoints by feature) → Integration auth |
| **Platform / DevOps** | Architecture → Engines → Migration phased plan → Reference env |
| **Product / stakeholders** | Overview + Engines one-pagers |

---

## Version

| Field | Value |
|-------|-------|
| Pack version | `1.0.0` |
| API path prefix | `/api/v1` |
| OpenAPI | 3.1 (bundled JSON) |
| Last aligned with | DataSentinel platform (DQA monorepo) |
