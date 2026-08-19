# Monitoring readings dataset schema

Canonical long-format CSV exported by `buildReadingsCsv()` in
[Backend/service/datasentinel/preflightDatasetExport.js](../Backend/service/datasentinel/preflightDatasetExport.js)
for **batch-scoped** DQA runs — one row per (parameter, timestamp) reading
normalized from an uploaded raw file.

This is the second of two dataset kinds MinRV sends to DataSentinel. The first,
the Certify monitoring snapshot, is documented in
[preflight-dataset-schema.md](./preflight-dataset-schema.md).

| Dataset kind | Scope | Builder | Grain |
|---|---|---|---|
| `certify_snapshot` | `project_snapshot` | `buildPreflightCsv()` | one row per removal / datapoint |
| `raw_readings` | `monitoring_batch` | `buildReadingsCsv()` | one row per raw reading |

## Columns

| Column | Type | Description |
|--------|------|-------------|
| `reading_id` | string | `monitoring_readings.id`, stable within a batch |
| `batch_id` | UUID | `monitoring_batches.id` this reading belongs to |
| `local_project_id` | string | MinRV local project id |
| `project_id` | string | Isometric project id when linked; else the local project id |
| `entry_id` | string | Isometric GHG entry (removal) id the batch is scoped to |
| `period_key` | string | `YYYY-MM-DD_YYYY-MM-DD` from the entry period, or `current` |
| `measured_at` | ISO-8601 | Reading timestamp, UTC |
| `parameter` | string | Canonical parameter name — the mapped `input_key` |
| `value` | number \| empty | Numeric reading; empty when the source cell was blank or unparseable |
| `unit` | string | Source unit as mapped, e.g. `kg`, `kg/h`, `kWh` |
| `quality_flag` | string | Operator/sensor flag from the file when a quality column was detected |
| `row_number` | integer | 1-based row in the uploaded file, counting the header as row 1 |
| `in_period` | `true` \| `false` | Whether the reading falls inside the entry period |
| `source_id` | string | Isometric source (`src_...`) once the raw file is synced as evidence |

`row_number` is what makes DQ findings actionable: violations carry the affected
row numbers, and the drill-down drawer resolves them straight back to the
spreadsheet rows the operator uploaded.

## Rule expectations on the Platform

DataSentinel rules are keyed to column names, so the readings dataset needs its
own rule set rather than reusing the snapshot rules. Either seed a second
template or use a separate DQ project per dataset kind.

Until that exists, batch validation runs on MinRV's local engine
([localDqEngine.js](../Backend/service/monitoring/localDqEngine.js)), which emits
the same response shape. The lane is recorded in `preflight_runs.source`
(`local` or `datasentinel`) and surfaced as a badge in the Raw data tab.

## Related tables

`preflight_runs` carries both dataset kinds, discriminated by:

- `scope` — `project_snapshot` or `monitoring_batch`
- `batch_id` — set for batch-scoped runs only
- `dataset_kind` — `certify_snapshot` or `raw_readings`
- `source` — `datasentinel` or `local`

See [Backend/db/migrations/createMonitoringBatchTables.js](../Backend/db/migrations/createMonitoringBatchTables.js).
