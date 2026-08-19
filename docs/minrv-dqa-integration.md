# MinRV ↔ DQA microservice integration

**Purpose:** Show how MinRV integrates with Data Quality Assessment (DQA) — what runs where, how data flows, and what operators see in the product.

**Audience:** Partners, auditors, and engineers onboarding to MinRV or the DataSentinel DQ platform.

**Related:** [`dq-microservice-migration/`](../dq-microservice-migration/) (Platform API contract) · [`monitoring-raw-data-dqa-plan.md`](./monitoring-raw-data-dqa-plan.md) (raw-data pipeline) · [`preflight-dataset-schema.md`](./preflight-dataset-schema.md) · [`monitoring-readings-dataset-schema.md`](./monitoring-readings-dataset-schema.md)

---

## Summary

MinRV does **not** embed DQA logic in the browser. All quality checks go through the **MinRV Backend (BFF)**, which orchestrates one of two DQA backends:

| DQA backend | Role | When MinRV uses it |
|-------------|------|--------------------|
| **DataSentinel Platform API** | Enterprise DQA — 28 rules, 8 dimensions, readiness score, gate pass/fail | Pre-flight (project snapshot) and raw monitoring batch validation |
| **ML Anomaly Detection service** (`DQA new/`) | Heuristic + statistical + LSTM models on sensor CSV rows | Legacy Process / Monitoring sensor workflow |

The browser only talks to MinRV (`/api/mrv`, `/api/dqa`). **Credentials for DataSentinel never reach the frontend.**

---

## Architecture

```mermaid
flowchart TB
  subgraph Client["MinRV Frontend (Next.js)"]
    PF[Pre-flight UI]
    RD[Raw data wizard]
    LEG[Process / sensor DQA UI]
  end

  subgraph BFF["MinRV Backend (Express BFF)"]
    MRV["/api/mrv — preflight & monitoring batches"]
    DQA["/api/dqa — ML anomaly detection"]
    DB[(PostgreSQL<br/>preflight_runs, monitoring_batches)]
  end

  subgraph DQAPlatform["DataSentinel Platform API"]
    API["/api/v1 — upload, runs, report"]
    ENG[DQA Engine worker<br/>private SQS]
  end

  subgraph ML["ML DQA microservice (FastAPI)"]
    MLAPI["/detect, /health"]
  end

  PF --> MRV
  RD --> MRV
  LEG --> DQA
  MRV --> DB
  MRV -->|"Mode B client credentials"| API
  API --> ENG
  DQA --> MLAPI
```

**Hard rule (same as DataSentinel docs):** MinRV calls only the **Platform API**. DQA, Correction, and AI engines are private workers — never HTTP targets for UIs or partners.

---

## Integration path 1 — DataSentinel Platform (primary)

Used for **Certify Pre-flight** and the **Raw data → DQA → aggregate → apply** monitoring pipeline.

### What MinRV sends

Two stable CSV dataset kinds, built server-side:

| Dataset kind | Scope | When | Schema doc |
|--------------|-------|------|------------|
| `certify_snapshot` | `project_snapshot` | Pre-flight before registry submit | [preflight-dataset-schema.md](./preflight-dataset-schema.md) |
| `raw_readings` | `monitoring_batch` | After operator uploads & maps a raw file | [monitoring-readings-dataset-schema.md](./monitoring-readings-dataset-schema.md) |

### Pre-flight flow (project snapshot)

```mermaid
sequenceDiagram
  participant UI as MinRV Pre-flight UI
  participant BFF as MinRV /api/mrv
  participant ISO as Isometric Certify
  participant DS as DataSentinel Platform

  UI->>BFF: POST /projects/:id/preflight/run { periodKey }
  BFF->>ISO: GET removals, datapoints
  BFF->>BFF: buildPreflightCsv()
  BFF->>DS: POST /datasets/upload
  BFF->>DS: POST /runs/ → poll until completed
  BFF->>DS: GET /runs/:id/report + /violations
  BFF->>BFF: persist preflight_runs
  BFF-->>UI: readiness %, dimension scores, gate_passed
```

**Key backend modules:** `Backend/service/datasentinel/{preflightService,preflightDatasetExport,datasentinelClient,datasentinelAuth}.js` · `Backend/controllers/preflightController.js`

### Raw monitoring batch flow

Operators upload sensor/lab CSV at `…/monitoring/{entryId}?view=raw-data`. After column mapping, MinRV runs DQA on normalized readings.

```mermaid
sequenceDiagram
  participant UI as Raw data wizard
  participant BFF as MinRV /api/mrv
  participant Local as localDqEngine
  participant DS as DataSentinel Platform

  UI->>BFF: POST …/batches (upload)
  UI->>BFF: POST …/batches/:id/mapping
  UI->>BFF: POST …/batches/:id/dq-run
  alt DataSentinel configured
    BFF->>BFF: buildReadingsCsv()
    BFF->>DS: upload → run → poll
    BFF->>BFF: store run (source=datasentinel)
  else Local lane (always available)
    BFF->>Local: evaluateReadings()
    BFF->>BFF: store run (source=local)
  end
  BFF-->>UI: gate_passed, violations, dimension scores
  UI->>BFF: POST …/batches/:id/apply (only if gate passed or audited override)
```

**Two interchangeable lanes, one response shape:**

| Lane | Module | Availability |
|------|--------|--------------|
| **Local** | `Backend/service/monitoring/localDqEngine.js` | Always on; effective gate when Platform is down or unconfigured |
| **DataSentinel** | `Backend/service/monitoring/batchDqService.js` | When `DATASENTINEL_*` env vars are set and enabled |

Both lanes write to `preflight_runs` with `scope = 'monitoring_batch'` so the UI, submission gate, and provenance chips share one model.

**Key backend modules:** `Backend/service/monitoring/{batchDqService,localDqEngine,rawIngestService,mappingService,aggregationEngine,applyService}.js` · `Backend/controllers/monitoringBatchController.js`

### MinRV BFF endpoints (DataSentinel path)

All under `/api/mrv` — authenticated with MinRV JWT (Cognito).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/preflight/health` | DataSentinel config probe |
| `POST` | `/projects/:projectId/preflight/run` | Start project-snapshot DQA |
| `GET` | `/projects/:projectId/preflight/status/:runId` | Poll preflight run |
| `GET` | `/projects/:projectId/preflight/latest` | Latest preflight for project |
| `POST` | `/projects/:projectId/monitoring/batches` | Upload raw file |
| `POST` | `/projects/:projectId/monitoring/batches/:batchId/mapping` | Save mapping → normalize readings |
| `POST` | `/projects/:projectId/monitoring/batches/:batchId/dq-run` | Start batch DQA |
| `GET` | `/projects/:projectId/monitoring/batches/:batchId/dq-run/:runId` | Batch DQ status/report |
| `POST` | `/projects/:projectId/monitoring/batches/:batchId/apply` | Apply aggregates to GHG entry (gated) |

Frontend client: `Frontend/src/app/services/api/monitoringBatchAPI.ts` · UI: `Frontend/src/app/v3/monitoring-data/`

### Platform API calls (server-only)

MinRV Backend implements the standard DataSentinel workflow:

1. Authenticate — `POST /api/v1/auth/client-token` (Mode B client credentials)
2. Ensure linked project — create DataSentinel project once per MinRV project; seed rules once
3. Upload dataset — `POST /api/v1/datasets/upload`
4. Create run — `POST /api/v1/runs/` (expect **202** + async completion)
5. Poll — `GET /api/v1/runs/{id}` until `completed` or `failed`
6. Fetch results — `GET /api/v1/runs/{id}/report` and `/violations`

Full contract: [`dq-microservice-migration/03-api-contract/`](../dq-microservice-migration/03-api-contract/)

---

## Integration path 2 — ML Anomaly Detection service

Used by the **Process / Monitoring** sensor workflow for real-time anomaly scoring on uploaded CSV rows.

```mermaid
sequenceDiagram
  participant UI as Process DataQuality UI
  participant BFF as MinRV /api/dqa
  participant ML as DQA FastAPI (DQA new/)

  UI->>BFF: POST /api/dqa/detect-anomalies { csvData }
  BFF->>BFF: transformToDQAFormat()
  BFF->>ML: POST /detect (3 models)
  ML-->>BFF: anomalies, compliance rate
  BFF-->>UI: unified anomaly list
```

| Layer | Location |
|-------|----------|
| Microservice | `DQA new/` — FastAPI, Docker (`docker-compose.yml`) |
| Backend proxy | `Backend/service/dqaAnomalyService.js` |
| Routes | `Backend/routes/dqaRoutes.js` → mounted at `/api/dqa` |
| Frontend | `Frontend/src/app/process/components/DataQuality.tsx` |
| Smoke test | `Backend/test-dqa-integration.js` |

**Models run in the microservice:**

1. Heuristic (threshold-based)
2. Statistical (IQR-based)
3. Deep learning (LSTM)

---

## Configuration

### DataSentinel Platform (Backend `.env`)

```env
DATASENTINEL_ENABLED=true
DATASENTINEL_API_URL=https://api.your-dq-domain.com
DATASENTINEL_CLIENT_ID=minrv-bff
DATASENTINEL_CLIENT_SECRET=<server-only secret>
DATASENTINEL_RUN_POLL_INTERVAL_MS=2000
DATASENTINEL_RUN_POLL_MAX_ATTEMPTS=90
```

When disabled or unconfigured, Pre-flight falls back to heuristic checks and monitoring batches use the **local DQ engine**.

### ML Anomaly service (Backend `.env`)

```env
DQA_SERVICE_URL=http://localhost:8000
DQA_TIMEOUT=30000
```

Run locally: `cd "DQA new" && docker-compose up -d`

---

## Persistence & audit

| Table | Purpose |
|-------|---------|
| `preflight_runs` | Every DQA run — project snapshot and monitoring batch; stores `gate_passed`, scores, violations JSON |
| `monitoring_batches` | Uploaded raw file metadata, status, link to `dq_run_id` |
| `monitoring_readings` | Normalized long-format rows sent to DQA / aggregation |
| `monitoring_applied_inputs` | Provenance: which component input came from which batch + DQ run |

**Submission gate:** `getSubmitGate` blocks or warns when applied inputs lack a passing DQ run (override allowed with audited reason). Provenance surfaces in the UI via `ProvenanceChip`.

---

## End-to-end product flows

### Flow A — Pre-flight before registry submit

```
Certify data in MinRV → Run Pre-flight → DQA on certify snapshot → Gate pass → Submit
```

### Flow B — Raw sensor data into GHG entry

```
Upload CSV → Map columns → DQA on raw readings → Review aggregates → Apply to components → Submit
```

Design rules (from implementation):

1. **Raw stays in MinRV** — Isometric datapoints remain period totals; per-timestamp rows are never pushed as component inputs.
2. **DQA validates raw** — not only the Certify snapshot.
3. **Aggregation is explicit** — every applied total records batch, rule, row count, and DQ run.
4. **Apply is gated** on DQ pass (with audited override).

---

## Security model

| Concern | How MinRV handles it |
|---------|----------------------|
| DataSentinel credentials | Server-only (`DATASENTINEL_CLIENT_*`); never exposed to browser |
| User auth | MinRV JWT (AWS Cognito) on all `/api/mrv` and `/api/dqa` routes |
| Tenant isolation | `tenant_id` on batches, runs, and readings; BFF enforces scope |
| Engine access | No direct engine HTTP; Platform API is the only public DQ surface |

See also: [`dq-microservice-migration/04-integration/AUTH.md`](../dq-microservice-migration/04-integration/AUTH.md)

---

## Verification

```bash
# ML DQA microservice + backend proxy
node Backend/test-dqa-integration.js

# Monitoring pipeline unit tests (includes localDqEngine)
cd Backend && npx vitest run tests/monitoring

# DataSentinel connectivity (when configured)
curl -H "Authorization: Bearer <minrv-jwt>" \
  http://localhost:4000/api/mrv/preflight/health
```

---

## Related documentation

| Doc | Contents |
|-----|----------|
| [`dq-microservice-migration/`](../dq-microservice-migration/) | Platform API OpenAPI, auth, workflows, webhooks |
| [`monitoring-raw-data-dqa-plan.md`](./monitoring-raw-data-dqa-plan.md) | Full raw-data pipeline design & as-built notes |
| [`preflight-dataset-schema.md`](./preflight-dataset-schema.md) | Certify snapshot CSV contract |
| [`monitoring-readings-dataset-schema.md`](./monitoring-readings-dataset-schema.md) | Raw readings CSV contract |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Overall MinRV architecture |
