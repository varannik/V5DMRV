# Pre-flight dataset schema (MinRV → DataSentinel)

Stable CSV columns exported by the Certify Pre-flight BFF when starting a DataSentinel DQA run.

This is the `certify_snapshot` dataset kind (`scope = 'project_snapshot'`). Raw
monitoring readings use a second, long-format dataset — see
[monitoring-readings-dataset-schema.md](./monitoring-readings-dataset-schema.md).

| Column | Type | Description |
|--------|------|-------------|
| `record_id` | string | Removal / datapoint id (or placeholder id when empty) |
| `record_type` | string | `removal` \| `datapoint` \| `placeholder` |
| `project_id` | string | Isometric project id when linked; else local project id |
| `local_project_id` | string | MinRV local project id |
| `period_key` | string | Reporting period key (`current`, `previous`, …) |
| `timestamp` | ISO-8601 | Best-effort event / completion time |
| `co2e_net_removed_kg` | number \| empty | Net CO₂e removed (kg) when available |
| `co2e_gross_removed_kg` | number \| empty | Gross CO₂e removed (kg) when available |
| `status` | string | Registry / entry status |
| `source_id` | string | Upstream source or feedstock reference |

## Notes

- One file per Pre-flight run; uploaded via `POST /api/v1/datasets/upload`.
- Empty monitoring still produces a single `placeholder` row so upload succeeds; DQ completeness / readiness rules should fail the gate.
- Prefer removals + datapoints already available via Isometric Certify for the linked project.
- Column names are stable for seeded CO₂ rules; do not rename without coordinating a Platform rule update.
- `preflight_runs` also stores batch-scoped runs. Filter on `scope = 'project_snapshot'` when reading Pre-flight history.

## Dataset kinds sharing `preflight_runs`

| `scope` | `dataset_kind` | `batch_id` | `source` | Built by |
|---------|----------------|------------|----------|----------|
| `project_snapshot` | `certify_snapshot` | null | `datasentinel` | `buildPreflightCsv()` |
| `monitoring_batch` | `raw_readings` | set | `datasentinel` \| `local` | `buildReadingsCsv()` |

Both kinds resolve to the same run shape (`gatePassed`, `readinessScore`,
`dimensionScores`, `highViolationCount`, `criticalViolationCount`,
`violations[]`), so the gate readers and the result panels are shared. A run with
`source = 'local'` came from `Backend/service/monitoring/localDqEngine.js` rather
than the Platform; it is a real gate verdict, not a placeholder.
