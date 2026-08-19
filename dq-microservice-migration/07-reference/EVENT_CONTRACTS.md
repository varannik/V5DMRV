# Event contracts (internal)

Host apps normally **do not** consume these. Included so integrators understand async latency and webhook payload names.

Schema version: `1.0`.

## Job envelope (all requests)

| Field | Meaning |
|-------|---------|
| `job_id` | Stable id (= run id for DQA) |
| `correlation_id` | Trace across services |
| `tenant_id` / `project_id` | Tenancy |
| `audit_context` | Who requested (user/client/system) |
| `issued_at` / `expires_at` | Anti-replay window (~10–15 min) |
| `signature` | HMAC-SHA256 over payload excluding itself |

## DQA

| Event | Direction | Key fields |
|-------|-----------|------------|
| `dqa.run.requested` | API → worker | `dataset_id`, `dataset_uri`, `rules_snapshot[]` |
| `dqa.run.completed` | Worker → API | `status`, `gate_passed`, `readiness_score`, `dimension_scores`, `violations_s3_uri` |

## Correction

| Event | Direction |
|-------|-----------|
| `correction.requested` | API → worker |
| `correction.completed` | Worker → API (suggestions S3 URI) |

## AI

| Event | Direction |
|-------|-----------|
| `ai.predict.requested` | API → worker |
| `ai.training.triggered` | API → worker |
| `ai.predict.completed` | Worker → API |

## Partner-facing webhook event name

`dqa.run.completed` — see [`../04-integration/WEBHOOKS.md`](../04-integration/WEBHOOKS.md).
