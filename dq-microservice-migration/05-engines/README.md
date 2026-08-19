# 05 — Engines (internal workers)

Your host application **does not call these services**. Read this section so product and ops understand async behavior and SLAs.

| Engine | Doc |
|--------|-----|
| DQA | [`DQA_ENGINE.md`](./DQA_ENGINE.md) |
| Correction | [`CORRECTION_ENGINE.md`](./CORRECTION_ENGINE.md) |
| AI | [`AI_ENGINE.md`](./AI_ENGINE.md) |

```mermaid
flowchart LR
    API[Platform API] -->|SQS| DQA[DQA Engine]
    API -->|SQS| CORR[Correction Engine]
    API -->|SQS| AI[AI Engine]
    DQA --> S3[S3]
    CORR --> S3
    AI --> S3
```

**Meeting one-liner:** DQA finds problems, Correction proposes deterministic fixes, AI learns from approved fixes — each scales and deploys independently while the Platform API stays the single front door.
