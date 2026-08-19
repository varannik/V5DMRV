# 02 — Architecture

## Target layout

```mermaid
flowchart TB
    subgraph clients ["Your systems"]
        UI["UI / Admin"]
        BFF["Partner BFF / ETL"]
    end

    API["Platform API — public REST"]

    subgraph private ["Private VPC — no public ingress"]
        DQA["DQA Engine"]
        CORR["Correction Engine"]
        AI["AI Engine"]
    end

    S3["S3 — datasets, results, models"]
    RDS["RDS PostgreSQL — Platform API only"]
    SQS["SQS request / result queues"]

    UI --> API
    BFF --> API
    API --> RDS
    API --> S3
    API --> SQS
    SQS --> DQA
    SQS --> CORR
    SQS --> AI
    DQA --> S3
    CORR --> S3
    AI --> S3
    SQS --> API
```

### Invariants (non-negotiable)

1. **Only Platform API** has a public endpoint and a database connection.
2. **Engines are stateless** — read S3, compute, publish SQS result. No user JWT, no RDS.
3. **Large payloads live in S3** — SQS carries URIs + summaries (256 KB limit).
4. **Jobs are signed** — HMAC envelopes with expiry; workers reject bad/expired messages.
5. **Idempotency** — `job_id` equals `run_id`; consumers upsert.

---

## Two auth planes

| Plane | Who | Mechanism | Never |
|-------|-----|-----------|-------|
| **External** | Your UI / partner backend | User JWT (`POST /auth/token`) or client credentials (`POST /auth/client-token`) | Expose `client_secret` in browsers |
| **Internal** | Platform API ↔ engines | HMAC-signed SQS envelopes + IAM task roles | Forward user Bearer token to workers |

Full component notes: [`COMPONENTS.md`](./COMPONENTS.md).

---

## Async run pattern (what your client must handle)

```mermaid
sequenceDiagram
    participant App as Your app
    participant API as Platform API
    participant Q as SQS
    participant W as DQA Engine

    App->>API: POST /api/v1/runs/
    API-->>App: 202 status=queued
    API->>Q: dqa.run.requested signed
    Q->>W: consume
    W->>W: load S3 + run rules
    W->>Q: dqa.run.completed + violations URI
    Q->>API: result consumer persists
    loop Poll or webhook
        App->>API: GET /api/v1/runs/{id}
        API-->>App: completed + scores
    end
```

In AWS, `dqa_execution_mode` is typically `sqs`. Treat **202 Accepted** as success for create-run.

---

## Why three engine services?

| Reason | Effect |
|--------|--------|
| Different lifecycles | DQA every upload; correction after DQA; AI trains occasionally |
| Independent scaling | Scale on each queue’s depth |
| Security boundary | Workers have no inbound internet, no DB |
| Separate release cadence | Ship ML changes without redeploying DQA or the API |
| Matches product phases | Find → suggest → learn |

---

## AWS building blocks (reference)

| Resource | Used for |
|----------|----------|
| ALB + ECS Fargate | Platform API (public) |
| ECS Fargate (private) | Engine workers |
| SQS (+ DLQ) | Job / result queues |
| S3 | Datasets, violations JSON, suggestions, `.joblib` models |
| RDS PostgreSQL 15 | Projects, runs, violations metadata, corrections, audit |
| Secrets Manager | JWT secret, internal signing key, DB credentials |

Your host repo usually only needs: **API base URL**, **auth credentials**, and optionally a **webhook URL**.

---

## Next

- Component map → [`COMPONENTS.md`](./COMPONENTS.md)
- API contract → [`../03-api-contract/`](../03-api-contract/)
