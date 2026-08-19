# Migrating an external system onto DQ

For a **different repository** — partner portal, ETL microservice, data lake job, or new product — that must use DataSentinel DQ as a dependency.

## What you add to your repo

```
your-repo/
├── docs/dq-microservice-migration/   ← this entire pack (source of truth)
├── src/…                             ← your code
└── …
```

Minimum code surface in your repo:

| Piece | Responsibility |
|-------|----------------|
| Config | `DATASENTINEL_API_URL` + credentials |
| Auth client | Token fetch + refresh / cache |
| DQ client | Thin wrapper over OpenAPI operations you need |
| Orchestrator | Your business workflow that calls upload/run/… |
| Webhook handler (optional) | Verify signature + enqueue follow-up work |

You do **not** vendor engine code, contracts Python package, or CloudFormation unless you operate the platform yourself.

---

## Integration patterns

### Pattern 1 — Synchronous product flow (UI)

User action → your BFF → Platform API → poll → return scores to UI.

### Pattern 2 — Batch / ETL

Scheduled job → client-credentials → upload file(s) → start runs → poll or webhook → write results into your warehouse.

### Pattern 3 — Event-driven

Your pipeline drops file to your storage → your worker uploads to DQ → webhook `dqa.run.completed` → your worker fetches report → updates your domain model.

---

## Suggested mapping from your domain

| Your concept | DQ concept |
|--------------|------------|
| Customer / org | `tenant_id` (via token) |
| Workspace / site | `project` |
| Ingested file | `dataset` |
| Quality check job | `run` |
| Issue list | `violations` |
| Proposed fix | `correction suggestion` |
| Clean export | corrections export CSV |

Document the mapping in your repo (one short table is enough).

---

## Checklist

- [ ] Copy this pack into `docs/dq-microservice-migration/`  
- [ ] Add README link + CODEOWNERS  
- [ ] Import OpenAPI; generate or hand-write a typed client  
- [ ] Implement auth (prefer client-credentials for services)  
- [ ] Implement the smallest vertical slice: upload + run + report  
- [ ] Add contract/smoke tests in CI against staging  
- [ ] Add webhooks if polling at scale is undesirable  
- [ ] Document runbooks for “DQ API down” and “run stuck queued”  

---

## Anti-patterns

| Don’t | Do instead |
|-------|------------|
| Call SQS / S3 of the platform from your app | Use Platform API only |
| Embed engine pandas rules in your service | Treat DQ as a remote capability |
| Share DB with Platform API | Keep your own schema; store `run_id` / `dataset_id` foreign keys |
| Block HTTP request thread for long DQA | Accept 202; async complete later |
