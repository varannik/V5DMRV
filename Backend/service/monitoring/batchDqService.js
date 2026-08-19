/**
 * Run data-quality checks on a batch's normalized readings and persist the
 * result into `preflight_runs` with `scope = 'monitoring_batch'`.
 *
 * Two interchangeable lanes behind one response shape:
 *   - local     — localDqEngine, always available
 *   - datasentinel — canonical readings CSV through the Platform API
 *
 * @see docs/monitoring-raw-data-dqa-plan.md
 */

import { query } from '../../config/dbConnection.js';
import logger from '../../logger.js';
import { getDatasentinelConfig } from '../datasentinel/datasentinelConfig.js';
import * as ds from '../datasentinel/datasentinelClient.js';
import { ensureProjectLinked } from '../datasentinel/preflightService.js';
import { buildReadingsCsv } from '../datasentinel/preflightDatasetExport.js';
import { evaluateReadings } from './localDqEngine.js';
import { updateBatch } from './rawIngestService.js';

const TERMINAL = new Set(['completed', 'failed']);

export function mapDqRun(row) {
  if (!row) return null;
  return {
    id: row.id,
    localProjectId: row.local_project_id,
    periodKey: row.period_key,
    status: row.status,
    scope: row.scope,
    batchId: row.batch_id,
    datasetKind: row.dataset_kind,
    datasentinelProjectId: row.datasentinel_project_id,
    datasetId: row.dataset_id,
    runId: row.run_id,
    gatePassed: row.gate_passed,
    readinessScore: row.readiness_score,
    dimensionScores: row.dimension_scores || {},
    highViolationCount: row.high_violation_count ?? 0,
    criticalViolationCount: row.critical_violation_count ?? 0,
    totalViolations: row.total_violations ?? 0,
    report: row.report_json,
    violations: row.violations_json,
    errorMessage: row.error_message,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    updatedAt: row.updated_at,
    source: row.source || 'local',
  };
}

/** Load normalized readings for the engine, oldest first. */
export async function loadReadings(batchId) {
  const res = await query(
    `SELECT measured_at, parameter, value, unit, quality_flag, row_number, in_period, raw
     FROM monitoring_readings
     WHERE batch_id = $1
     ORDER BY parameter, measured_at, row_number`,
    [batchId],
  );
  return res.rows.map((r) => ({
    measuredAt: new Date(r.measured_at),
    parameter: r.parameter,
    value: r.value === null ? null : Number(r.value),
    unit: r.unit,
    qualityFlag: r.quality_flag,
    rowNumber: r.row_number,
    inPeriod: r.in_period,
    raw: r.raw || {},
  }));
}

async function insertRun({ batch, source, status }) {
  const res = await query(
    `INSERT INTO preflight_runs
       (tenant_id, local_project_id, period_key, status, scope, batch_id, dataset_kind, source)
     VALUES ($1,$2,$3,$4,'monitoring_batch',$5,'raw_readings',$6)
     RETURNING *`,
    [
      batch.tenantId,
      batch.localProjectId,
      batch.periodStart && batch.periodEnd
        ? `${String(batch.periodStart).slice(0, 10)}_${String(batch.periodEnd).slice(0, 10)}`
        : 'current',
      status,
      batch.id,
      source,
    ],
  );
  return res.rows[0];
}

async function updateRun(id, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sets = keys.map((k, i) => `${k} = $${i + 2}`);
  sets.push('updated_at = NOW()');
  await query(`UPDATE preflight_runs SET ${sets.join(', ')} WHERE id = $1`, [
    id,
    ...keys.map((k) => fields[k]),
  ]);
}

async function persistResult(runId, result, source) {
  await updateRun(runId, {
    status: 'completed',
    source,
    gate_passed: result.gatePassed,
    readiness_score: result.readinessScore,
    dimension_scores: result.dimensionScores,
    high_violation_count: result.highViolationCount,
    critical_violation_count: result.criticalViolationCount,
    total_violations: result.totalViolations,
    report_json: result.report,
    violations_json: JSON.stringify(result.violations),
    completed_at: new Date().toISOString(),
    error_message: null,
  });
}

/** Run the local engine synchronously — it is in-process and fast. */
async function runLocalLane(batch, localRunId) {
  const readings = await loadReadings(batch.id);
  const expectedParameters = [
    ...new Set((batch.mappingRules || []).map((r) => r.parameter).filter(Boolean)),
  ];

  const result = evaluateReadings(readings, {
    periodStart: batch.periodStart ? String(batch.periodStart).slice(0, 10) : null,
    periodEnd: batch.periodEnd ? String(batch.periodEnd).slice(0, 10) : null,
    periodPolicy: batch.periodPolicy || 'exclude',
    timestampColumn: batch.timestampColumn,
    hasEvidenceSource: Boolean(batch.isometricSourceId),
    expectedParameters,
  });

  await persistResult(localRunId, result, 'local');
  await updateBatch(batch.id, {
    status: 'validated',
    dq_run_id: localRunId,
    error_message: null,
  });
  return result;
}

/** Upload the canonical readings CSV and poll the Platform run. */
async function runDatasentinelLane(batch, localRunId) {
  await updateRun(localRunId, { status: 'preparing' });
  const dsProjectId = await ensureProjectLinked(batch.tenantId, batch.localProjectId);
  await updateRun(localRunId, {
    datasentinel_project_id: dsProjectId,
    status: 'uploading',
  });

  const { csv, rowCount } = await buildReadingsCsv(batch);
  logger.info(`Batch DQ ${localRunId}: uploading ${rowCount} reading rows`);

  const dataset = await ds.uploadDataset(
    dsProjectId,
    csv,
    `readings-${batch.id}.csv`,
  );
  const datasetId = dataset?.id;
  if (!datasetId) throw new Error('Dataset upload returned no id');

  await updateRun(localRunId, { dataset_id: datasetId, status: 'queued' });

  const run = await ds.createRun({ datasetId, projectId: dsProjectId });
  const runId = run?.id;
  if (!runId) throw new Error('Create run returned no id');

  await updateRun(localRunId, {
    run_id: runId,
    status: String(run.status || 'queued').toLowerCase(),
  });

  const finalRun = await ds.pollRunUntilDone(runId, {
    onProgress: async (r) => {
      const st = String(r?.status || '').toLowerCase();
      if (st && !TERMINAL.has(st)) {
        await updateRun(localRunId, { status: st === 'queued' ? 'queued' : 'running' });
      }
    },
  });

  if (String(finalRun.status).toLowerCase() === 'failed') {
    throw new Error(finalRun.error_message || 'DataSentinel run failed');
  }

  let report = finalRun;
  let violations = [];
  try {
    report = await ds.getRunReport(runId);
  } catch (err) {
    logger.warn(`batch DQ report fetch: ${err.message}`);
  }
  try {
    const raw = await ds.getRunViolations(runId);
    violations = Array.isArray(raw) ? raw : raw?.items || raw?.data || [];
  } catch (err) {
    logger.warn(`batch DQ violations fetch: ${err.message}`);
  }

  let critical = 0;
  let high = 0;
  for (const v of violations) {
    const sev = String(v.severity || '').toLowerCase();
    if (sev === 'critical') critical += 1;
    else if (sev === 'high' || sev === 'error') high += 1;
  }

  const gatePassed =
    typeof finalRun.gate_passed === 'boolean'
      ? finalRun.gate_passed
      : typeof report?.gate_passed === 'boolean'
        ? report.gate_passed
        : critical + high === 0;

  await updateRun(localRunId, {
    status: 'completed',
    source: 'datasentinel',
    gate_passed: gatePassed,
    readiness_score: finalRun.readiness_score ?? report?.readiness_score ?? null,
    dimension_scores: finalRun.dimension_scores || report?.dimension_scores || {},
    high_violation_count: high,
    critical_violation_count: critical,
    total_violations: finalRun.total_violations ?? violations.length,
    report_json: report || finalRun,
    violations_json: JSON.stringify(violations),
    completed_at: new Date().toISOString(),
    error_message: null,
  });

  await updateBatch(batch.id, {
    status: 'validated',
    dq_run_id: localRunId,
    error_message: null,
  });
}

/**
 * Start a DQ run. The local lane completes before returning; the DataSentinel
 * lane returns 202-style and continues in the background.
 */
export async function startBatchDqRun({ batch, lane = 'auto' }) {
  const cfg = getDatasentinelConfig();
  const wantRemote = lane !== 'local' && cfg.enabled && cfg.configured;
  const source = wantRemote ? 'datasentinel' : 'local';

  const row = await insertRun({
    batch,
    source,
    status: wantRemote ? 'queued' : 'running',
  });

  await updateBatch(batch.id, { status: 'validating', dq_run_id: row.id });

  if (!wantRemote) {
    try {
      await runLocalLane(batch, row.id);
    } catch (err) {
      logger.error(`local DQ run ${row.id} failed: ${err.message}`);
      await updateRun(row.id, {
        status: 'failed',
        error_message: err.message,
        completed_at: new Date().toISOString(),
      });
      await updateBatch(batch.id, { status: 'failed', error_message: err.message });
    }
    return mapDqRun((await query(`SELECT * FROM preflight_runs WHERE id = $1`, [row.id])).rows[0]);
  }

  setImmediate(() => {
    runDatasentinelLane(batch, row.id).catch(async (err) => {
      logger.error(`batch DQ pipeline ${row.id} failed: ${err.message}`);
      await updateRun(row.id, {
        status: 'failed',
        error_message: err.message,
        completed_at: new Date().toISOString(),
      }).catch(() => {});
      await updateBatch(batch.id, { status: 'failed', error_message: err.message }).catch(
        () => {},
      );
    });
  });

  return mapDqRun(row);
}

export async function getBatchDqRun(tenantId, batchId, runId) {
  const res = await query(
    `SELECT * FROM preflight_runs
     WHERE id = $1 AND tenant_id = $2 AND batch_id = $3
     LIMIT 1`,
    [runId, tenantId, batchId],
  );
  return mapDqRun(res.rows[0] || null);
}

export async function getLatestBatchDqRun(tenantId, batchId) {
  const res = await query(
    `SELECT * FROM preflight_runs
     WHERE tenant_id = $1 AND batch_id = $2
     ORDER BY created_at DESC LIMIT 1`,
    [tenantId, batchId],
  );
  return mapDqRun(res.rows[0] || null);
}

/** Rows behind a single violation, for the drill-down drawer. */
export async function getViolationRows(batchId, violationId) {
  const run = await query(
    `SELECT violations_json FROM preflight_runs
     WHERE batch_id = $1 AND violations_json IS NOT NULL
     ORDER BY created_at DESC LIMIT 1`,
    [batchId],
  );
  const violations = run.rows[0]?.violations_json || [];
  const violation = (Array.isArray(violations) ? violations : []).find(
    (v) => String(v.id) === String(violationId) || String(v.rule_id) === String(violationId),
  );
  if (!violation) return { rows: [], total: 0, violation: null };

  const rowNumbers = Array.isArray(violation.row_numbers) ? violation.row_numbers : [];
  if (!rowNumbers.length) return { rows: [], total: 0, violation };

  const res = await query(
    `SELECT measured_at, parameter, value, unit, quality_flag, row_number, in_period
     FROM monitoring_readings
     WHERE batch_id = $1 AND row_number = ANY($2::int[])
     ORDER BY row_number, parameter
     LIMIT 200`,
    [batchId, rowNumbers],
  );

  return {
    violation,
    total: rowNumbers.length,
    rows: res.rows.map((r) => ({
      rowNumber: r.row_number,
      measuredAt: r.measured_at,
      parameter: r.parameter,
      value: r.value === null ? null : Number(r.value),
      unit: r.unit,
      qualityFlag: r.quality_flag,
      inPeriod: r.in_period,
    })),
  };
}

export default {
  startBatchDqRun,
  getBatchDqRun,
  getLatestBatchDqRun,
  getViolationRows,
  loadReadings,
  mapDqRun,
};
