# Platform rebuild — phased plan (reference)

For teams that own the **platform** (not just a host integrator). Host apps usually only need [`FROM_EXTERNAL_SYSTEM.md`](./FROM_EXTERNAL_SYSTEM.md).

```
Phase 0 ─► 1 ─► 2 ─► 3 ─► 4 ─► 5 ─► 6 ─► 7
Stabilize  Contracts  Platform API  DQA  Correction  AI  Infra  Hardening
```

| Phase | Goal | Done when |
|-------|------|-----------|
| **0** | Stabilize monolith; storage seam; tenant columns | Monolith still E2E; one storage abstraction |
| **1** | `datasentinel-contracts` package | Signed envelopes round-trip in tests |
| **2** | Platform API + S3 + SQS dispatch | `POST /runs/` → 202 + signed message; flag for in-process |
| **3** | DQA worker | API no longer imports DQAEngine; results match fixtures |
| **4** | Correction worker | Generate via SQS; approve flow unchanged |
| **5** | AI worker + S3 models | Train at 50 samples; predict with fallback |
| **6** | CloudFormation + deploy scripts | One-command env standup |
| **7** | Multi-client hardening | Client credentials, webhooks, scopes |

### Design decisions that must not regress

- SQS messages carry **S3 URIs**, not large violation arrays  
- Engines have **no RDS** connection  
- User JWT is **never** forwarded to workers  
- `job_id == run_id` for idempotency  
- Execution mode flags (`DQA_EXECUTION_MODE=inprocess|sqs`) until cutover proven  

Host integrators should treat phases 2–3 as the minimum for a usable remote DQ dependency.
