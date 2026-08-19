# 03 — API Contract

**Source of truth for request/response shapes:** the OpenAPI file in this folder.

| Artifact | Path |
|----------|------|
| OpenAPI 3.1 JSON | [`openapi/datasentinel-platform-api.openapi.json`](./openapi/datasentinel-platform-api.openapi.json) |
| Feature → endpoint map | [`ENDPOINTS_BY_FEATURE.md`](./ENDPOINTS_BY_FEATURE.md) |

| Field | Value |
|-------|-------|
| Contract version (pack) | `1.0.0` |
| API prefix | `/api/v1` |
| Auth | `Authorization: Bearer <jwt>` |
| Async create-run | HTTP **202** |

---

## How to use in your repo

| Tool | Action |
|------|--------|
| Postman / Insomnia | Import the JSON |
| TypeScript / Java / Go clients | `openapi-generator` or similar against the JSON |
| Contract tests | Assert your client only calls paths present in the spec |
| Live docs (running API) | `/api/docs`, `/api/redoc`, `/openapi.json` |

```bash
# Sanity check against a deployed API
curl -s "$DATASENTINEL_API_URL/api/health" | jq
```

Expected shape:

```json
{
  "status": "ok",
  "service": "DataSentinel Platform API",
  "environment": "dev",
  "dqa_execution_mode": "sqs"
}
```

---

## Refreshing the contract

When the Platform API team ships breaking or additive changes:

1. Obtain the new OpenAPI export from the platform repo (`make export-openapi` / `scripts/export-openapi.py`).
2. Replace `openapi/datasentinel-platform-api.openapi.json`.
3. Bump **Contract version** in this README.
4. Re-run codegen and fix compile/test failures in your host repo.
5. Update [`ENDPOINTS_BY_FEATURE.md`](./ENDPOINTS_BY_FEATURE.md) if new product surfaces appear.

---

## Endpoint groups (summary)

| Tag | Prefix | Notes |
|-----|--------|-------|
| Auth | `/api/v1/auth` | User token, client token, `/me` |
| Projects | `/api/v1/projects` | Tenancy / project summary |
| Datasets | `/api/v1/datasets` | Upload (multipart), preview, delete |
| Rules | `/api/v1/rules` | Seed 28 CO₂ rules, patch thresholds |
| Runs | `/api/v1/runs` | Start DQA (202), poll, report, violations |
| Violations | `/api/v1/violations` | Triage list / status |
| Corrections | `/api/v1/corrections` | Generate → approve → apply → export |
| AI | `/api/v1/ai` | Feedback stats, model registry metadata |
| Webhooks | `/api/v1/webhooks` | Partner push on `dqa.run.completed` |
| Audit | `/api/v1/audit` | Compliance log |
| Health | `/api/health` | No auth |

Full walkthrough: [`ENDPOINTS_BY_FEATURE.md`](./ENDPOINTS_BY_FEATURE.md).
