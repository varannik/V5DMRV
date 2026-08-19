# Monitoring: raw data → DQA → aggregated GHG entry inputs

**Status:** implemented. Sections 1–11 are the original design; §0 records what actually shipped and where it diverged.

**Problem:** Monitoring today only accepts a **period total per component input**. Operators actually hold **raw readings for a duration** (sensor exports, lab sheets, logs). They need to upload that raw data, have **DQA validate it**, and only then have MinRV **compute the totals** that fill GHG entry component inputs.

---

## 0. As built

The five-stage pipeline lives at `…/monitoring/{entryId}?view=raw-data` and runs end to end without DataSentinel credentials.

### 0.1 Modules

| Layer | Files |
|-------|-------|
| Migration | `Backend/db/migrations/createMonitoringBatchTables.js` (registered in `db/initDB.js`) |
| Ingest | `Backend/service/monitoring/{rawFileParser,rawIngestService}.js` |
| Mapping | `Backend/service/monitoring/mappingService.js` |
| DQ | `Backend/service/monitoring/{localDqEngine,batchDqService}.js` |
| Aggregation | `Backend/service/monitoring/{unitConversion,aggregationEngine,batchAggregateService}.js` |
| Apply | `Backend/service/monitoring/applyService.js`, targets from `entryTargetsService.js` |
| API | `Backend/controllers/monitoringBatchController.js`, routes in `Backend/routes/mrvRoutes.js` |
| UI | `Frontend/src/app/v3/monitoring-data/` — `RawDataTab.tsx` plus `components/{BatchPipeline,UploadStage,PeriodFitBar,MappingStage,ValidationStage,DqResultPanel,ViolationRowsDrawer,AggregateReviewStage,Sparkline,ApplyStage,ProvenanceChip}.tsx` |
| Client | `Frontend/src/app/services/api/monitoringBatchAPI.ts` |

### 0.2 Deviations from the plan

| Plan said | Shipped | Why |
|-----------|---------|-----|
| DataSentinel validates raw rows | **two lanes**: `localDqEngine` (always on) and DataSentinel when configured, both emitting the `preflightService.mapRow()` shape | Platform credentials are still empty; the feature had to work today, and the local engine doubles as the fallback when the Platform is down |
| `storage_key` pointing at S3 | `monitoring_batch_files` table holding the original bytes | mapping re-parses the file and evidence sync re-uploads it; a table avoids standing up object storage for this release |
| Aggregation reads stored long rows | mapping normalizes the wide grid into `monitoring_readings`, aggregation reads only those | keeps the DQ dataset and the aggregation input identical, so a passing gate provably describes the numbers that get applied |
| Apply reuses the frontend importer | `applyService` is a server-side port of `importEntryComponentsFromCsv.ts` | the gate check, audit write, and idempotency lookup all need to be server-authoritative |

### 0.3 Gate and provenance

`getSubmitGate` counts rows in `monitoring_applied_inputs` whose `dq_run_id` does not resolve to `gate_passed = true`. Untraced inputs hard-block submit; inputs carrying an `override_reason` warn and are listed. `useSubmissionGate` mirrors both and adds a *Raw data traceability* readiness row. `ProvenanceChip` surfaces batch, rule, row count, and gate verdict on the Components and Datapoints tabs; the totals CSV is collapsed behind *Enter totals manually*.

### 0.4 Tests

`Backend/tests/monitoring/` (`npx vitest run tests/monitoring`): `rawFileParser`, `unitConversion`, `aggregationEngine` (including a spreadsheet-checked trapezoidal integration), `localDqEngine` (golden defective fixture asserting scores and severities), and `applyService` (gate refusal, full-set PATCH, double-apply idempotency).

---

## 1. Where we are today

### 1.1 What the UI accepts (period totals only)

| Path | Input shape | File |
|------|-------------|------|
| Manual input modal | one `magnitude` + `unit` per blueprint `input_key` | `Frontend/src/app/v3/ghg-entries/components/ComponentDetailDrawer.tsx` |
| Entry-level CSV | `component_id,input_key,value,unit` — one row per input, no timestamp | `Frontend/src/app/v3/ghg-entries/utils/parseComponentInputsCsv.ts` |
| Bulk import | creates datapoints, then PATCHes each component | `Frontend/src/app/v3/ghg-entries/utils/importEntryComponentsFromCsv.ts` |

Certify datapoints are created as scalars (`quantity: { magnitude, unit }`), `measured_at` deliberately omitted. Components are PATCHed with the **full** input set using `__typename: "CreateComponentScalarInput"`.

There is **no** V3 surface that accepts per-timestamp rows.

### 1.2 What DQA does today

Pre-flight runs against a **server-generated snapshot of Certify records**, not user data.

```mermaid
sequenceDiagram
  participant FE as Pre-flight UI
  participant BFF as MinRV /api/mrv
  participant ISO as Isometric Certify
  participant DS as DataSentinel Platform

  FE->>BFF: POST /projects/:id/preflight/run { periodKey }
  BFF->>ISO: GET /removals, GET /datapoints
  BFF->>BFF: buildPreflightCsv() → 10 fixed columns
  BFF->>DS: POST /datasets/upload → POST /runs/ → poll
  BFF->>DS: GET /runs/:id/report + /violations
  BFF-->>FE: readiness, dimension scores, gate_passed
```

Key files: `Backend/service/datasentinel/{datasentinelAuth,datasentinelClient,preflightService,preflightDatasetExport}.js`, `Backend/controllers/preflightController.js`, routes in `Backend/routes/mrvRoutes.js`, table `preflight_runs`.

Current CSV columns (`docs/preflight-dataset-schema.md`):

```
record_id, record_type, project_id, local_project_id, period_key,
timestamp, co2e_net_removed_kg, co2e_gross_removed_kg, status, source_id
```

### 1.3 Gaps blocking the desired flow

| Gap | Detail |
|-----|--------|
| No user file upload into DQA | `POST .../preflight/run` takes `{ periodKey }` only; CSV is built server-side |
| No raw-row storage scoped to a GHG entry | legacy `measurements` / `file_upload_measurements` are **subproject**-scoped, not `rmv_…` / `cmp_…` scoped |
| No aggregation into blueprint inputs | legacy `validationService._calculateTotals` and `CalculationEngine` aggregate to **methodology parameters**, not Certify `input_key`s |
| `period_key` is metadata only | it is stamped on rows but never filters Isometric data |
| DQA gate is project-level | no per-upload-batch run, so "is this file clean?" cannot be answered |
| Evidence linking is coarse | entry CSV import attaches **all** project sources to every datapoint |

### 1.4 Reusable building blocks

- `transformCSVToStructuredFormat` (`Frontend/src/app/process/components/DataValidation.tsx`) — wide sensor CSV → long rows
- `validationService._calculateTotals` — sum when timestamps unique, else latest
- `CalculationEngine.groupMeasurementsByTimeBucket` — hour/day bucketing
- `importEntryComponentsFromCsv` — already does datapoint create + full-set component PATCH
- `preflightService.executePipeline` — upload → run → poll → persist (extend, don't fork)
- Blueprint metadata via `getIsometricComponentBlueprint` — required `input_key`s + `compatible_unit`

---

## 2. Target flow

```mermaid
flowchart LR
  A[1. Upload raw file<br/>for entry period] --> B[2. Map columns<br/>→ parameters]
  B --> C[3. DQA run<br/>DataSentinel]
  C -->|gate failed| C1[Fix / re-upload<br/>or request corrections]
  C -->|gate passed| D[4. Review aggregates<br/>per component input]
  D --> E[5. Apply to GHG entry<br/>datapoints + component PATCH]
  E --> F[Submit statement]
```

Design rules:

1. **Raw stays in MinRV.** Isometric accounting datapoints remain period totals. We never push per-timestamp rows into component inputs.
2. **DQA validates raw**, not just the Certify snapshot.
3. **Aggregation is explicit and auditable** — every applied total records the batch, rule, row count, and DQ run that produced it.
4. **Apply is gated** on DQ pass (with an audited override).
5. The uploaded file becomes an Isometric **source**, and derived datapoints carry its `source_ids`.

---

## 3. Proposed UX

### 3.1 Placement

Add a **Raw data** surface at the GHG entry level, alongside Components / Datapoints / Sources / Calculation:

```
/r/isometric/p/{projectId}/monitoring/{entryId}?view=raw-data
```

Rationale: aggregation windows must match `started_on`–`completed_on` of the entry. A project-level "Monitoring data" library can come later for cross-entry reuse.

Demote the current totals CSV to **"Enter totals manually"** (still needed for constants like emission factors).

### 3.2 Wizard (5 steps)

| Step | Screen | Key UI |
|------|--------|--------|
| 1. Upload | drop zone | CSV/XLSX, shows detected rows/columns, date range vs entry period, warning if rows fall outside period |
| 2. Map | mapping table | per raw column: parameter name, unit, target `component_id` + `input_key`, aggregation rule; auto-suggest by name/unit; save as reusable **mapping profile** per project/template |
| 3. Validate | DQ panel | Run DQA → readiness %, 8 dimension scores, violations grouped by severity, row-level drill-down; re-run after fix |
| 4. Review | aggregate table | per component input: computed value, unit, rows used, rule, min/max/mean, unit conversion applied; flag inputs with no data |
| 5. Apply | confirm | creates datapoints + PATCHes components; shows per-component "Complete" state; blocked unless gate passed or override |

### 3.3 States to design

- No mapping profile yet (first upload for a template)
- Rows partially outside entry period (include / exclude / clamp)
- DQ still running (202 → polling, cancellable)
- DQ failed vs DQ gate failed (infra error vs data quality)
- Partial coverage: some inputs derived, some still manual → component cannot sync until **all** blueprint inputs have datapoints
- Re-upload / new version of the same batch (supersede, keep audit)
- DataSentinel disabled → heuristic validation only, apply allowed with explicit warning

### 3.4 Cross-surface effects

| Surface | Change |
|---------|--------|
| Components tab | show which inputs are **derived from batch X** vs manual; keep totals CSV as secondary |
| Datapoints tab | show provenance chip (batch, rule, rows) |
| Sources tab / Evidence | raw file appears as a synced source |
| Pre-flight | list batch-scoped DQ runs plus the existing project snapshot run |
| Submissions | gate reads "all applied inputs came from a passing DQ run" |

---

## 4. Data model changes (backend)

### 4.1 New tables

**`monitoring_batches`** — one uploaded file / logical batch

| Column | Notes |
|--------|-------|
| `id` UUID PK | |
| `tenant_id`, `local_project_id` | |
| `isometric_project_id`, `isometric_removal_id` | entry scope (nullable for project-level batches) |
| `period_start`, `period_end` | DATE, defaults from entry |
| `filename`, `content_type`, `byte_size`, `row_count`, `column_count` | |
| `storage_key` | S3 / local path of original file |
| `isometric_source_id` | `src_…` once synced as evidence |
| `status` | `uploaded` → `mapped` → `validating` → `validated` → `applied` / `failed` |
| `mapping_profile_id` | nullable FK |
| `dq_run_id` | FK → `preflight_runs.id` |
| `superseded_by` | UUID, for re-uploads |
| `created_by`, `created_at`, `updated_at` | |

**`monitoring_readings`** — canonical long rows (partition/index by batch)

| Column | Notes |
|--------|-------|
| `id` BIGSERIAL PK | |
| `batch_id` FK | |
| `tenant_id`, `local_project_id` | |
| `measured_at` TIMESTAMPTZ | required |
| `parameter` TEXT | canonical parameter name from mapping |
| `value` NUMERIC | |
| `unit` TEXT | as uploaded |
| `quality_flag` TEXT | from file or DQA |
| `row_number` INT | for violation drill-down |
| `raw` JSONB | original row for traceability |

Index: `(batch_id, parameter, measured_at)`, unique `(batch_id, parameter, measured_at, row_number)`.

**`monitoring_mapping_profiles`** — reusable column → input mapping

| Column | Notes |
|--------|-------|
| `id`, `tenant_id`, `local_project_id` | |
| `name` | |
| `removal_template_id` / `blueprint_key` | scope for auto-suggest |
| `rules` JSONB | array of mapping rules (below) |

Mapping rule shape:

```json
{
  "source_column": "co2_flowrate_kg_hr",
  "parameter": "co2_injected",
  "source_unit": "kg/h",
  "component_id": "cmp_…",
  "input_key": "mass_co2_injected",
  "target_unit": "kg",
  "aggregation": "integrate_over_time",
  "time_basis": "hour",
  "filter": { "quality_flag_in": ["ok", ""] }
}
```

**`monitoring_applied_inputs`** — audit of what filled each input

| Column | Notes |
|--------|-------|
| `id`, `tenant_id` | |
| `batch_id`, `dq_run_id` | provenance |
| `isometric_removal_id`, `component_id`, `input_key` | target |
| `datapoint_id` | created `dp_…` |
| `value`, `unit`, `aggregation`, `rows_used` | computed result |
| `override_reason` | set when applied despite failing gate |
| `applied_by`, `applied_at` | |

### 4.2 Extend `preflight_runs`

Add, rather than creating a parallel table:

| Column | Values |
|--------|--------|
| `scope` | `project_snapshot` (today) \| `monitoring_batch` (new) |
| `batch_id` | nullable FK → `monitoring_batches.id` |
| `dataset_kind` | `certify_snapshot` \| `raw_readings` |

This keeps one pipeline, one status machine, one gate reader.

---

## 5. Aggregation engine

Supported rules (minimum viable set):

| Rule | Use |
|------|-----|
| `sum` | discrete masses/volumes per reading |
| `mean` / `median` | concentrations, temperatures |
| `min` / `max` | bounds, peak checks |
| `last` / `first` | totalizer snapshots |
| `delta` | totalizer end − start |
| `integrate_over_time` | rate columns (`kg/h` × hours) |
| `weighted_mean` | needs a weight column |
| `count` | row counts / sample counts |
| `constant` | manual value, no raw data |

Requirements:

1. **Unit conversion** with an explicit factor table (reuse the tonnes→kg logic in `isometricCertifyService.syncTemplateInputsToRemovalData` and blueprint `compatible_unit`); refuse ambiguous conversions.
2. **Period clipping** to `started_on`–`completed_on`; report excluded row count.
3. **Gap/duplicate handling** — surface, do not silently drop; duplicates default to "latest wins" like `_calculateTotals`.
4. **Deterministic output** — same batch + mapping + rule ⇒ same value (hash stored for re-apply detection).
5. **Preview before apply** — step 4 shows exactly the numbers step 5 will write.

---

## 6. Backend API additions

All under the existing `/api/mrv` BFF (no browser → DataSentinel calls).

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/projects/:projectId/monitoring/batches` | multipart upload; parse header + rows; create batch (`uploaded`) |
| `GET` | `/projects/:projectId/monitoring/batches` | list (filter by `entryId`, status) |
| `GET` | `/projects/:projectId/monitoring/batches/:batchId` | metadata + column profile + preview rows |
| `POST` | `/projects/:projectId/monitoring/batches/:batchId/mapping` | save/validate mapping rules; normalize into `monitoring_readings` |
| `POST` | `/projects/:projectId/monitoring/batches/:batchId/dq-run` | start DQA with `scope=monitoring_batch` |
| `GET` | `/projects/:projectId/monitoring/batches/:batchId/dq-run/:runId` | status/report (reuse preflight status shape) |
| `GET` | `/projects/:projectId/monitoring/batches/:batchId/aggregates?entryId=` | computed per-input preview |
| `POST` | `/projects/:projectId/monitoring/batches/:batchId/apply` | create datapoints + PATCH components; write `monitoring_applied_inputs` |
| `POST` | `/projects/:projectId/monitoring/batches/:batchId/sync-evidence` | upload original file as Isometric source |

Apply must reuse the existing Certify rules:

- create datapoints via the same path as `createCertifyDatapoint` (keeps `measured_at` stripping, local mirror in `isometric_datapoints`)
- PATCH each component with the **complete** input set and `__typename: "CreateComponentScalarInput"`
- only PATCH when every blueprint `input_key` has a datapoint

### 6.1 Canonical DQA dataset for raw readings

DataSentinel rules are seeded per project and keyed to **column names**, so raw customer columns must be normalized before upload. Proposed stable schema (new doc: `docs/monitoring-readings-dataset-schema.md`):

```
reading_id, batch_id, local_project_id, project_id, entry_id, period_key,
measured_at, parameter, value, unit, quality_flag, row_number, source_id
```

Open item: this needs a **matching rule set** on the DataSentinel side. Either
(a) seed a second rule template for `raw_readings`, or
(b) create a separate DataSentinel project per dataset kind.
Option (a) is preferred if the Platform supports rule scoping by dataset; otherwise (b).

---

## 7. Gating and audit

| Condition | Behaviour |
|-----------|-----------|
| DQ gate passed | Apply enabled |
| DQ gate failed (high/critical) | Apply blocked; offer corrections (`POST /api/v1/corrections/generate/{run_id}`) or re-upload |
| DQ run failed (infra) | Apply blocked; show retry, no data conclusion |
| DataSentinel disabled | Apply allowed with explicit "not validated" banner; recorded in audit |
| Override | requires reason; stored in `monitoring_applied_inputs.override_reason`; surfaced in Submissions |

Submissions gate (`mrvController.getSubmitGate`) gains a check: every applied input on the entry traces to a **passing** DQ run, otherwise a warning/block depending on policy.

---

## 8. Phased plan

| Phase | Scope | Exit criteria |
|-------|-------|---------------|
| **0. Decide** | answer §10 questions; write `monitoring-readings-dataset-schema.md`; agree DataSentinel rule strategy | schema + rules signed off |
| **1. Ingest** | tables, upload endpoint, parse + preview, batch list; UI steps 1–2 (upload + mapping, no DQA) | raw rows stored and previewable per entry |
| **2. Validate** | extend `preflight_runs` with `scope`/`batch_id`; canonical CSV export; batch DQ run + status; UI step 3 | readiness/violations shown for an uploaded file |
| **3. Aggregate** | aggregation engine + unit conversion + period clipping; `aggregates` endpoint; UI step 4 | preview matches manual spreadsheet check |
| **4. Apply** | apply endpoint (datapoints + full-set PATCH), evidence sync, audit table; UI step 5 | components turn Complete from raw data only |
| **5. Gate & polish** | Submissions/Pre-flight/Overview integration, mapping profiles, re-upload versioning, corrections loop | submit blocked on unvalidated inputs; profiles reused |

Frontend work per phase lands under a new `Frontend/src/app/v3/monitoring-data/` module, reusing `V3DataTable`, `V3StatusBadge`, and the existing preflight rendering components.

---

## 9. What existing code changes

| Area | Change |
|------|--------|
| `ComponentsTab.tsx` | add "Upload raw data" as primary action; keep totals CSV as secondary; show derived-vs-manual per component |
| `ComponentDetailDrawer.tsx` | show provenance for derived inputs; keep manual entry for constants |
| `importEntryComponentsFromCsv.ts` | generalize so the apply step can share datapoint-create + PATCH logic (or move that logic server-side) |
| `preflightService.js` | branch dataset builder by `scope`; no change to status machine |
| `preflightDatasetExport.js` | add `buildReadingsCsv()` next to `buildPreflightCsv()` |
| `preflightController.js` / `mrvRoutes.js` | new monitoring batch routes |
| `useSubmissionGate.ts` / `getSubmitGate` | add "inputs validated" condition |
| `docs/preflight-dataset-schema.md` | note two dataset kinds |

---

## 10. Open questions

Answered by the implementation:

1. **Scope of a batch** — per GHG entry. `monitoring_batches.isometric_removal_id` is `NOT NULL`; a re-upload for the same entry stamps `superseded_by` on the previous batch rather than deleting it. A project-level library can layer on later.
2. **Aggregation ownership** — MinRV computes the totals. DataSentinel only judges the raw rows, which keeps totals deterministic and removes the hard Platform dependency.
3. **Override policy** — allowed, but only with a typed reason of at least ten characters. It is stored on every input the batch fills and it downgrades submit readiness to a warning listed in Submissions.
4. **File size limits** — capped by `MONITORING_MAX_UPLOAD_BYTES` (50 MB default) and a row cap in `rawFileParser`; over-long files are truncated with a warning. Chunked/S3-direct upload is still open.

Still open:

5. **Entry granularity** — daily entries versus one entry per reporting period, which decides whether aggregation windows are per-day or per-period.
6. **DataSentinel rules for raw readings** — second rule template in the same project, or a separate DQ project per dataset kind. Until this lands, the DataSentinel lane runs against the schema in `monitoring-readings-dataset-schema.md` with no seeded rules, so the local lane is the effective gate.
7. **Sensor path** — do we eventually use Isometric `sensors` / `data_upload_submissions` for native time-series, or keep raw in MinRV only?
8. **Legacy bridge** — import existing `measurements` / `file_upload_measurements` rows into batches, or leave legacy untouched?
9. **Corrections loop** — expose DataSentinel correction suggestions/approvals in MinRV UI, or fix-and-re-upload only?
10. **Webhooks** — switch to `dqa.run.completed` push instead of polling for long runs?

---

## 11. Risks

| Risk | Mitigation |
|------|-----------|
| DQ rules break when columns change | canonical schema + versioned schema doc + contract check in CI |
| Wrong unit conversion silently changes results | explicit factor table; refuse unknown pairs; show conversion in review step |
| Large files stall the request thread | async batch parse with status, same pattern as `executePipeline` |
| Partial component fill blocks sync | show `filled/required` per component; Certify needs the full set in one PATCH |
| Re-apply creates duplicate datapoints | deterministic hash + `monitoring_applied_inputs` lookup; replace instead of append |
| Deprecated Certify `/removals` writes | use `/ghg_entries` paths for new work |
| Operators bypass DQA | gate + audited override, surfaced in Submissions |

---

## 12. Related docs

- [preflight-dataset-schema.md](./preflight-dataset-schema.md) — current DQA CSV contract
- [sources-datapoints-ux.md](./sources-datapoints-ux.md) — evidence ↔ datapoint rules
- [registry-submission-vs-ledger.md](./registry-submission-vs-ledger.md) — module boundaries
- `dq-microservice-migration/` — DataSentinel Platform API contract, auth (Mode B client credentials), workflows, OpenAPI
