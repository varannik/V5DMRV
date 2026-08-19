# DQA Engine

**Question answered:** Is this dataset good enough?

| Item | Detail |
|------|--------|
| Service | `datasentinel-dqa-engine` |
| Trigger | `POST /api/v1/runs/` → SQS `dqa.run.requested` |
| Input | Dataset URI (S3) + snapshot of active rules |
| Output | `gate_passed`, `readiness_score`, `dimension_scores`, violations (S3) |
| Result event | `dqa.run.completed` |

---

## Eight quality dimensions

| Dimension | Example rules | Weight |
|-----------|---------------|--------|
| Completeness | C-01 … C-04 | 15% |
| Integrity | I-01 … I-04 (**I-03** hard gate) | 20% |
| Timeliness | T-01, T-02 | 10% |
| Uniqueness | U-01, U-02 | 10% |
| Accuracy | A-01 … A-03 | 20% |
| Consistency | CON-01 … CON-07 | 15% |
| Relevance | REL-01 … REL-03 | 10% |
| Readiness | READ-01 … READ-03 | Gate logic |

Weights live in contracts as `DIMENSION_WEIGHTS` (title-case keys). Engine result `dimension_scores` use **lowercase** keys.

---

## Processing order

1. Evaluate **hard gates** (e.g. I-03 timestamp sequence) — fail fast if broken.  
2. Run remaining active rules on the DataFrame.  
3. Aggregate violations → weighted dimension scores.  
4. Compute readiness score; apply READ-* gates.

---

## Platform API surface for clients

| Action | Endpoint |
|--------|----------|
| Start | `POST /api/v1/runs/` → 202 |
| Poll | `GET /api/v1/runs/{id}` |
| Violations | `GET /api/v1/runs/{id}/violations` |
| Report | `GET /api/v1/runs/{id}/report` |

More rule detail: [`../07-reference/DIMENSIONS_AND_RULES.md`](../07-reference/DIMENSIONS_AND_RULES.md).
