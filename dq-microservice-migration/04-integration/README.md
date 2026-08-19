# 04 — Integration playbook

Copy this folder’s guidance into your host service’s runbook. Implementation details live in the sibling files.

| Doc | Contents |
|-----|----------|
| [`AUTH.md`](./AUTH.md) | User JWT vs client credentials, scopes |
| [`WORKFLOWS.md`](./WORKFLOWS.md) | Upload → seed → run → poll → corrections |
| [`WEBHOOKS.md`](./WEBHOOKS.md) | Push notifications + signature verify |
| [`CHECKLIST.md`](./CHECKLIST.md) | Go-live checklist for your repo |

---

## Configuration (host app)

```env
# Required
DATASENTINEL_API_URL=https://api.your-domain.com

# Mode A — interactive users (SPA / Admin UI)
# Obtain JWT via POST /api/v1/auth/token; store securely

# Mode B — server-to-server (BFF / ETL only — never in browser)
DATASENTINEL_CLIENT_ID=your-service
DATASENTINEL_CLIENT_SECRET=<from platform admin>

# Polling defaults
DATASENTINEL_RUN_POLL_INTERVAL_MS=2000
DATASENTINEL_RUN_POLL_MAX_ATTEMPTS=90
```

| Frontend env name examples | Value |
|----------------------------|-------|
| `VITE_DATASENTINEL_API_URL` | API origin (no trailing path) |
| `NEXT_PUBLIC_DATASENTINEL_API_URL` | Same |

**Mixed content:** HTTPS UI requires HTTPS API (or same-origin BFF proxy).

---

## Minimal happy path

1. Authenticate → Bearer token  
2. `GET /projects/` (or create)  
3. `POST /rules/seed/{project_id}` (once)  
4. `POST /datasets/upload`  
5. `POST /runs/` → expect **202**  
6. Poll `GET /runs/{id}` until `completed`  
7. `GET /runs/{id}/report`  
8. Optional: corrections generate → approve → apply → export  

Curl script: [`WORKFLOWS.md`](./WORKFLOWS.md).

---

## Architecture reminder

```mermaid
flowchart LR
    You[Your repo] -->|REST only| API[Platform API]
    API --> Workers[Private engines]
```

Never add engine hostnames, SQS URLs, or signing keys to client apps.
