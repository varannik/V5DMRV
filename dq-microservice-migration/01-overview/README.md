# 01 — Overview

DataSentinel DQ answers: **“Is this dataset good enough, and how do we fix what is wrong?”**

Your system integrates through one public **Platform API**. Heavy computation runs in three private engine workers.

---

## Pipeline (product order)

```mermaid
flowchart LR
    A["1. Upload dataset"] --> B["2. Seed / configure rules"]
    B --> C["3. Run DQA"]
    C --> D["4. Review violations & scores"]
    D --> E["5. Generate corrections"]
    E --> F["6. Approve / reject"]
    F --> G["7. Apply & export"]
    F --> H["AI training feedback"]
    H --> E
```

| Step | Who does the work | Your API call |
|------|-------------------|---------------|
| Upload | Platform API → S3 | `POST /api/v1/datasets/upload` |
| Rules | Platform API → RDS | `POST /api/v1/rules/seed/{project_id}` |
| Assess | **DQA Engine** (SQS) | `POST /api/v1/runs/` → poll `GET /api/v1/runs/{id}` |
| Report | Platform API | `GET /api/v1/runs/{id}/report` |
| Suggest | **Correction** (+ **AI** if models exist) | `POST /api/v1/corrections/generate/{run_id}` |
| Review | Platform API (human / automation) | approve / reject / bulk-approve |
| Export | Platform API | `GET /api/v1/corrections/export/{dataset_id}` |

---

## Three engines (one line each)

| Engine | Answers | Nature |
|--------|---------|--------|
| **DQA** | What is wrong? | Batch assessment — 28 rules, 8 dimensions, readiness score + gates |
| **Correction** | What fix could we apply? | Deterministic suggestions — human must approve |
| **AI** | What have we learned from approvals? | ML train / predict — still reviewed before apply |

Details: [`../05-engines/`](../05-engines/).

---

## Integration surface

```
Your app / UI / ETL
        │  HTTPS + Bearer JWT
        ▼
 Platform API  (/api/v1)
        │
        ├── RDS (metadata only via API)
        ├── S3  (datasets, violations, suggestions, models)
        └── SQS → DQA / Correction / AI workers (private)
```

- **Do:** Call Platform API; poll runs or register webhooks.
- **Don't:** HTTP-call engines; put secrets in browser for client-credentials; expect sync DQA in AWS (`202` + `queued`).

---

## Domain defaults

Built for **CO₂ sensor / sequestration-style** tabular data (CSV/Excel), but the Platform API pattern is general:

- Projects (tenant-scoped)
- Datasets (uploaded files)
- Rules (quality config per project)
- Runs (assessment jobs)
- Violations → Corrections → Export

---

## Next

- Architecture boundaries → [`../02-architecture/`](../02-architecture/)
- OpenAPI contract → [`../03-api-contract/`](../03-api-contract/)
- Hands-on integration → [`../04-integration/`](../04-integration/)
