# Migrating from a legacy monolith

For systems that today run DQA **in-process** (same FastAPI/app process, local disk uploads, Celery/BackgroundTasks).

## Before → after

```
BEFORE                         AFTER
────────                       ─────
UI → Monolith API              UI → Platform API (ALB)
       │                              │
       ├── DQAEngine (import)         ├── SQS → dqa-engine
       ├── local ./uploads            ├── S3
       └── shared PostgreSQL          └── RDS (API only)
```

## Compatibility expectations

| Area | Usually compatible? | Watch-outs |
|------|---------------------|------------|
| `/api/v1` paths | Yes | Same prefixes |
| Auth token form login | Yes | Still `username` + `password` form body |
| Create run status code | **Change** | Legacy often **200**; platform **202** |
| Dataset storage | **Change** | Local path → S3 URI (opaque to UI) |
| Correction generate | **Change** | May return before suggestions exist — poll |
| Preview / file URLs | Maybe | Fix absolute `window.open` / auth headers |

## Checklist

### Phase A — Point clients at Platform API

- [ ] Change API base URL / proxy target to Platform API  
- [ ] Confirm login + `/auth/me`  
- [ ] Confirm project list + dataset list  
- [ ] Fix any code that assumes HTTP 200 on `POST /runs/`  

### Phase B — Async behavior

- [ ] Polling loop for run status (or webhooks)  
- [ ] Suggestion polling after generate  
- [ ] Timeouts and error UI for `failed` runs  

### Phase C — Cutover data

- [ ] Re-upload critical datasets (or run a one-time S3 migration if platform provides one)  
- [ ] Seed rules per project  
- [ ] Validate readiness scores vs a golden CSV fixture  

### Phase D — Decommission

- [ ] Feature-flag off monolith engine path  
- [ ] Remove in-process engine imports from API  
- [ ] Archive local `uploads/` volume  

## UI config example (Vite)

```typescript
proxy: {
  '/api': {
    target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:8000',
    changeOrigin: true,
  },
},
```

Production: set `VITE_DATASENTINEL_API_URL` to the ALB / custom domain.

## Success criteria

1. Operator completes upload → run → report without touching the monolith.  
2. No client code references engine hostnames or local upload paths.  
3. Rollback = flip API URL / feature flag only.
