# Endpoints by feature

Base path: `/api/v1`. All protected routes need `Authorization: Bearer <jwt>` except health and login/client-token.

---

## Authentication

| Functionality | Method | Endpoint | Notes |
|---------------|--------|----------|-------|
| User login | `POST` | `/auth/token` | Form: `username` (email) + `password` |
| Current user | `GET` | `/auth/me` | Validates token |
| Register | `POST` | `/auth/register` | If enabled |
| Machine token | `POST` | `/auth/client-token` | JSON: `client_id` + `client_secret` |

---

## Projects & tenancy

| Functionality | Method | Endpoint |
|---------------|--------|----------|
| List projects | `GET` | `/projects/` |
| Project summary | `GET` | `/projects/{id}/summary` |
| Get / create / delete | `GET` / `POST` / `DELETE` | `/projects/`, `/projects/{id}` |

---

## Datasets

| Functionality | Method | Endpoint | Notes |
|---------------|--------|----------|-------|
| Upload CSV/Excel | `POST` | `/datasets/upload` | `multipart`: `project_id`, `file` |
| List | `GET` | `/datasets/?project_id=` | |
| Preview | `GET` | `/datasets/{id}/preview?rows=30` | |
| Profile | `GET` | `/datasets/{id}/profile` | |
| Delete | `DELETE` | `/datasets/{id}` | |

---

## DQA rules

| Functionality | Method | Endpoint | Notes |
|---------------|--------|----------|-------|
| List | `GET` | `/rules/?project_id=` | Optional `dimension` |
| Seed defaults | `POST` | `/rules/seed/{project_id}` | Idempotent; do once before first run |
| Update | `PATCH` | `/rules/{id}` | `severity`, `is_active`, `parameters`, `weight` |
| Create / delete | `POST` / `DELETE` | `/rules/` | |

Dimensions: Completeness, Integrity, Timeliness, Uniqueness, Accuracy, Consistency, Relevance, Readiness.

---

## DQA runs (core assessment)

| Functionality | Method | Endpoint | Notes |
|---------------|--------|----------|-------|
| Start run | `POST` | `/runs/` | Body: `dataset_id`, `project_id` → **202** `queued` |
| Poll status | `GET` | `/runs/{id}` | Until `completed` / `failed` |
| Runs for dataset | `GET` | `/runs/dataset/{dataset_id}` | |
| Violations for run | `GET` | `/runs/{id}/violations` | |
| Full report | `GET` | `/runs/{id}/report` | Scores + summary |

---

## Violations (browse / triage)

| Functionality | Method | Endpoint |
|---------------|--------|----------|
| List | `GET` | `/violations/?severity=&dimension=&status=&run_id=` |
| Get one | `GET` | `/violations/{id}` |
| Update status | `PATCH` | `/violations/{id}/status?status=open\|reviewed\|resolved` |

---

## Corrections

| Functionality | Method | Endpoint |
|---------------|--------|----------|
| Correction rules | `GET` / `POST` / `PATCH` | `/corrections/rules` |
| Generate suggestions | `POST` | `/corrections/generate/{run_id}` |
| List suggestions | `GET` | `/corrections/suggestions?dataset_id=&status=` |
| Approve | `POST` | `/corrections/approve` |
| Reject | `POST` | `/corrections/reject/{id}` |
| Bulk approve | `POST` | `/corrections/bulk-approve` |
| List approved | `GET` | `/corrections/approved?dataset_id=` |
| Apply | `POST` | `/corrections/apply/{dataset_id}` |
| Export CSV | `GET` | `/corrections/export/{dataset_id}` |

In SQS mode, generate may return quickly with empty count — **poll suggestions** until they appear.

---

## AI

| Functionality | Method | Endpoint |
|---------------|--------|----------|
| Feedback stats | `GET` | `/ai/feedback/stats?project_id=` |
| Model registry | `GET` | `/ai/models` |

---

## Webhooks & audit

| Functionality | Method | Endpoint | Notes |
|---------------|--------|----------|-------|
| Register webhook | `POST` | `/webhooks/` | Scope `webhooks:write`; store one-time `secret` |
| List webhooks | `GET` | `/webhooks/` | |
| Audit log | `GET` | `/audit/?event_type=&limit=` | |

---

## Typical UI screen → APIs

| Screen | Primary endpoints |
|--------|-------------------|
| Login | `POST /auth/token` |
| Dashboard | `GET /projects/`, `GET /projects/{id}/summary`, `GET /violations/` |
| Datasets | upload, list, preview, delete |
| Rule Manager | list, seed, patch |
| Run DQA | create run, poll, violations |
| Correction Workbench | generate, suggestions, approve/reject, apply |
| Reports | approved, export |
| Audit | `GET /audit/` |

---

## Status codes you must handle

| Code | Meaning |
|------|---------|
| `200` | Sync success |
| `202` | Async accepted (DQA run queued) |
| `400` / `422` | Bad input |
| `401` | Auth failed |
| `403` | Missing scope / wrong principal |
| `404` | Not found |
