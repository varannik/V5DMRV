# Components

## Platform API (`datasentinel-platform-api`)

| Item | Detail |
|------|--------|
| Role | Public OpenAPI surface, auth, tenancy, orchestration |
| Owns | RDS schema, webhook delivery, audit log |
| Triggers engines | Publishes signed SQS jobs; consumes result queues |
| Does **not** | Run pandas rule engines in production SQS mode |

Key route groups under `/api/v1`:

`auth` · `projects` · `datasets` · `rules` · `runs` · `violations` · `corrections` · `ai` · `webhooks` · `audit`

Health (no auth): `GET /api/health`

---

## DQA Engine (`datasentinel-dqa-engine`)

| Item | Detail |
|------|--------|
| Input | Dataset S3 URI + rules snapshot |
| Work | 28 rules across 8 dimensions; hard gates first |
| Output | `gate_passed`, `readiness_score`, `dimension_scores`, violations JSON on S3 |
| Events | `dqa.run.requested` → `dqa.run.completed` |

See [`../05-engines/DQA_ENGINE.md`](../05-engines/DQA_ENGINE.md).

---

## Correction Engine (`datasentinel-correction-engine`)

| Item | Detail |
|------|--------|
| Input | Dataset + violations + correction rules snapshot |
| Work | Deterministic strategies (interpolate, ffill, exclude, …) |
| Output | Suggestions JSON on S3 (`suggestion_source: rule_engine`) |
| Events | `correction.requested` → `correction.completed` |

Suggestions are **not** applied until approve + apply via API.

---

## AI Engine (`datasentinel-ai-engine`)

| Item | Detail |
|------|--------|
| Train | When ≥50 approved samples per `(project, field, error_type)` |
| Predict | After DQA when a model exists for the violation |
| Model store | `s3://…/projects/{project}/{field}/{error_type}/model.joblib` |
| Events | `ai.training.triggered`, `ai.predict.requested` |

Algorithm (current): scikit-learn `GradientBoostingRegressor`.

---

## Contracts package (`datasentinel-contracts`)

Shared Pydantic models for:

- Job envelopes + HMAC signing helpers
- DQA / Correction / AI event types
- Violation & suggestion records
- Dimension weight constants

Host applications **do not** need this package unless they consume raw SQS (they should not). Use the **OpenAPI JSON** instead.

---

## Infra (`datasentinel-infra`)

CloudFormation stacks: foundation (VPC, RDS, S3, SQS) + per-service ECS. Engines have **no** public load balancer.
