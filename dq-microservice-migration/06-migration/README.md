# 06 — Migration guide

Choose your starting point, then follow the matching plan.

| Your situation | Start here |
|----------------|------------|
| New app / greenfield UI integrating DQ | [`../04-integration/`](../04-integration/) + [`CHECKLIST` in integration](../04-integration/CHECKLIST.md) |
| Existing monolith with in-process DQA | [`FROM_LEGACY_MONOLITH.md`](./FROM_LEGACY_MONOLITH.md) |
| External system (portal, ETL, other microservice) | [`FROM_EXTERNAL_SYSTEM.md`](./FROM_EXTERNAL_SYSTEM.md) |
| Platform team rebuilding engines | [`PHASED_PLAN.md`](./PHASED_PLAN.md) |

---

## Migration principles

1. **Strangler-fig** — keep old path behind a flag; cut over one workflow at a time.  
2. **API-only coupling** — host systems depend on `/api/v1` + OpenAPI, never on engine internals.  
3. **Async-first** — assume 202 + poll/webhook; don’t require sync scoring.  
4. **Contract in CI** — pin the OpenAPI file from this pack; fail builds on drift.  
5. **Tenant awareness** — every call carries a JWT with `tenant_id`; don’t assume global data.

---

## Recommended cutover order (product)

```
Auth  →  Projects  →  Upload  →  Seed rules  →  Run + poll
  →  Report / violations  →  Corrections  →  Webhooks / AI stats
```

Do not enable corrections until DQA runs complete reliably in the target environment.

---

## Definition of done (host repo)

- [ ] This pack lives under `docs/dq-microservice-migration/` (or equivalent)  
- [ ] Production traffic uses Platform API only  
- [ ] Legacy DQ path disabled or deleted  
- [ ] Smoke tests green on staging and prod  
- [ ] Owners + secrets documented  
