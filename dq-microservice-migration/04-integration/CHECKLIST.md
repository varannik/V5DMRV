# Integration go-live checklist

Use this in the **host repository** when wiring DataSentinel DQ.

## Prerequisites

- [ ] Platform API base URL available (dev / staging / prod)
- [ ] Auth mode chosen: user JWT and/or client credentials
- [ ] Client credentials provisioned (if server-to-server)
- [ ] OpenAPI JSON vendored under `03-api-contract/openapi/`
- [ ] Sample CSV/Excel that matches expected columns for your domain

## Application wiring

- [ ] Env vars documented (`DATASENTINEL_API_URL`, credentials)
- [ ] HTTP client attaches `Authorization: Bearer …`
- [ ] Create-run treats **202** as success
- [ ] Poller (or webhook handler) implemented with timeout
- [ ] Rules seeded once per project before first run
- [ ] Upload uses `multipart/form-data` (`project_id` + `file`)
- [ ] UI displays `readiness_score` correctly (0–1 vs %)
- [ ] Correction generate path polls suggestions in SQS mode
- [ ] Secrets never committed; `client_secret` never in frontend bundles

## Optional

- [ ] Webhook endpoint + signature verification
- [ ] OpenAPI codegen in CI
- [ ] Contract test: fail if client calls unknown paths
- [ ] Retry / idempotency strategy for uploads and run creation
- [ ] Observability: log `run_id`, `correlation_id`, HTTP status

## Smoke test (staging)

- [ ] `GET /api/health` → `ok`
- [ ] Login or client-token succeeds
- [ ] Upload → run → completed → report non-empty
- [ ] (Optional) generate corrections → at least one suggestion or clean empty set
- [ ] (Optional) webhook received and signature verified

## Cutover

- [ ] Feature flag or config switches host app from legacy DQ to Platform API
- [ ] Rollback plan: flip flag back; no engine-side state required in host app
- [ ] Owners assigned for this docs pack + API URL secrets
