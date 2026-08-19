/**
 * Certify Pre-flight orchestration against DataSentinel Platform API.
 */

import { query } from '../../config/dbConnection.js';
import logger from '../../logger.js';
import { getDatasentinelConfig, isDatasentinelEnabled } from './datasentinelConfig.js';
import * as ds from './datasentinelClient.js';
import { buildPreflightCsv } from './preflightDatasetExport.js';

const TERMINAL = new Set(['completed', 'failed']);
const IN_FLIGHT = new Set(['queued', 'preparing', 'running', 'uploading', 'seeding']);

function normalizeSeverity(s) {
  const v = String(s || '').toLowerCase();
  if (v === 'critical' || v === 'high' || v === 'error') return v === 'critical' ? 'critical' : 'high';
  if (v === 'medium' || v === 'warn' || v === 'warning') return 'medium';
  return 'low';
}

function countHighCritical(violations) {
  let high = 0;
  let critical = 0;
  for (const v of violations || []) {
    const sev = normalizeSeverity(v.severity);
    if (sev === 'critical') critical += 1;
    else if (sev === 'high') high += 1;
  }
  return { high, critical };
}

function mapRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    localProjectId: row.local_project_id,
    periodKey: row.period_key,
    status: row.status,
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
    scope: row.scope || 'project_snapshot',
    batchId: row.batch_id || null,
    datasetKind: row.dataset_kind || 'certify_snapshot',
    source: row.source || 'datasentinel',
  };
}

async function updateRun(id, fields) {
  const keys = Object.keys(fields);
  if (keys.length === 0) return;
  const sets = keys.map((k, i) => `${k} = $${i + 2}`);
  sets.push('updated_at = NOW()');
  await query(
    `UPDATE preflight_runs SET ${sets.join(', ')} WHERE id = $1`,
    [id, ...keys.map((k) => fields[k])],
  );
}

/**
 * Ensure MinRV project is linked to a DataSentinel project; seed rules once.
 */
export async function ensureProjectLinked(tenantId, localProjectId) {
  const proj = await query(
    `SELECT project_id, name, datasentinel_project_id, datasentinel_rules_seeded_at
     FROM projects WHERE tenant_id = $1 AND project_id = $2 LIMIT 1`,
    [tenantId, localProjectId],
  );
  const row = proj.rows[0];
  if (!row) {
    throw new Error(`Local project ${localProjectId} not found`);
  }

  let dsProjectId = row.datasentinel_project_id;

  if (!dsProjectId) {
    const created = await ds.createProject({
      name: `MinRV:${localProjectId}:${row.name || 'project'}`.slice(0, 200),
      description: `Linked from MinRV tenant=${tenantId} project=${localProjectId}`,
      domain: 'co2_sequestration',
      config: { minrv_tenant_id: tenantId, minrv_project_id: localProjectId },
    });
    dsProjectId = created?.id;
    if (!dsProjectId) throw new Error('DataSentinel createProject returned no id');
    await query(
      `UPDATE projects SET datasentinel_project_id = $1
       WHERE tenant_id = $2 AND project_id = $3`,
      [dsProjectId, tenantId, localProjectId],
    );
    logger.info(`Linked MinRV project ${localProjectId} → DataSentinel ${dsProjectId}`);
  }

  if (!row.datasentinel_rules_seeded_at) {
    await ds.seedRules(dsProjectId);
    await query(
      `UPDATE projects SET datasentinel_rules_seeded_at = NOW()
       WHERE tenant_id = $1 AND project_id = $2`,
      [tenantId, localProjectId],
    );
    logger.info(`Seeded DataSentinel rules for project ${dsProjectId}`);
  }

  return dsProjectId;
}

async function persistCompleted(localRunId, runOut, report, violations) {
  const list = Array.isArray(violations)
    ? violations
    : Array.isArray(violations?.items)
      ? violations.items
      : Array.isArray(violations?.data)
        ? violations.data
        : [];
  const { high, critical } = countHighCritical(list);
  const gatePassed =
    typeof runOut?.gate_passed === 'boolean'
      ? runOut.gate_passed
      : typeof report?.gate_passed === 'boolean'
        ? report.gate_passed
        : critical + high === 0;
  const readiness =
    runOut?.readiness_score ?? report?.readiness_score ?? null;
  const dimensions =
    runOut?.dimension_scores || report?.dimension_scores || {};

  await updateRun(localRunId, {
    status: String(runOut?.status || 'completed').toLowerCase() === 'failed' ? 'failed' : 'completed',
    gate_passed: gatePassed,
    readiness_score: readiness,
    dimension_scores: dimensions,
    high_violation_count: high,
    critical_violation_count: critical,
    total_violations: runOut?.total_violations ?? list.length,
    report_json: report || runOut || {},
    violations_json: list,
    error_message: runOut?.error_message || null,
    completed_at: new Date().toISOString(),
  });
}

/**
 * Background worker: export → upload → create run → poll → persist.
 */
async function executePipeline(localRunId, tenantId, localProjectId, periodKey) {
  try {
    await updateRun(localRunId, { status: 'preparing' });
    const dsProjectId = await ensureProjectLinked(tenantId, localProjectId);
    await updateRun(localRunId, {
      datasentinel_project_id: dsProjectId,
      status: 'seeding',
    });

    await updateRun(localRunId, { status: 'uploading' });
    const { csv, rowCount } = await buildPreflightCsv({
      tenantId,
      localProjectId,
      periodKey,
    });
    logger.info(`Preflight ${localRunId}: uploading ${rowCount} CSV rows`);

    const dataset = await ds.uploadDataset(
      dsProjectId,
      csv,
      `preflight-${localProjectId}-${periodKey}.csv`,
    );
    const datasetId = dataset?.id;
    if (!datasetId) throw new Error('Dataset upload returned no id');

    await updateRun(localRunId, {
      dataset_id: datasetId,
      status: 'queued',
    });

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
      await updateRun(localRunId, {
        status: 'failed',
        error_message: finalRun.error_message || 'DataSentinel run failed',
        completed_at: new Date().toISOString(),
        report_json: finalRun,
      });
      return;
    }

    let report = finalRun;
    let violations = [];
    try {
      report = await ds.getRunReport(runId);
    } catch (err) {
      logger.warn(`preflight report fetch: ${err.message}`);
    }
    try {
      violations = await ds.getRunViolations(runId);
    } catch (err) {
      logger.warn(`preflight violations fetch: ${err.message}`);
    }

    await persistCompleted(localRunId, finalRun, report, violations);
  } catch (err) {
    logger.error(`Preflight pipeline ${localRunId} failed: ${err.message}`);
    await updateRun(localRunId, {
      status: 'failed',
      error_message: err.message,
      completed_at: new Date().toISOString(),
    }).catch(() => {});
  }
}

export async function startPreflightRun({ tenantId, localProjectId, periodKey = 'current' }) {
  const cfg = getDatasentinelConfig();
  if (!cfg.enabled) {
    const err = new Error('DataSentinel preflight is disabled');
    err.code = 'DATASENTINEL_DISABLED';
    throw err;
  }
  if (!cfg.configured) {
    const err = new Error('DataSentinel credentials are not configured');
    err.code = 'DATASENTINEL_NOT_CONFIGURED';
    throw err;
  }

  const inserted = await query(
    `INSERT INTO preflight_runs (tenant_id, local_project_id, period_key, status)
     VALUES ($1, $2, $3, 'queued')
     RETURNING *`,
    [tenantId, localProjectId, periodKey],
  );
  const row = inserted.rows[0];

  // Fire-and-forget; status endpoint / background poll update the row.
  setImmediate(() => {
    executePipeline(row.id, tenantId, localProjectId, periodKey).catch((err) => {
      logger.error(`Unhandled preflight pipeline error: ${err.message}`);
    });
  });

  return mapRow(row);
}

export async function getPreflightRun(tenantId, localProjectId, runLocalId) {
  const res = await query(
    `SELECT * FROM preflight_runs
     WHERE id = $1 AND tenant_id = $2 AND local_project_id = $3
     LIMIT 1`,
    [runLocalId, tenantId, localProjectId],
  );
  let row = res.rows[0];
  if (!row) return null;

  // Opportunistic sync if still in-flight and Platform run id exists
  if (row.run_id && IN_FLIGHT.has(String(row.status).toLowerCase()) && isDatasentinelEnabled()) {
    try {
      const remote = await ds.getRun(row.run_id);
      const st = String(remote?.status || '').toLowerCase();
      if (TERMINAL.has(st)) {
        if (st === 'failed') {
          await updateRun(row.id, {
            status: 'failed',
            error_message: remote.error_message || 'Run failed',
            completed_at: new Date().toISOString(),
            report_json: remote,
          });
        } else {
          let report = remote;
          let violations = [];
          try {
            report = await ds.getRunReport(row.run_id);
          } catch {
            /* keep remote */
          }
          try {
            violations = await ds.getRunViolations(row.run_id);
          } catch {
            /* empty */
          }
          await persistCompleted(row.id, remote, report, violations);
        }
        const refreshed = await query(`SELECT * FROM preflight_runs WHERE id = $1`, [row.id]);
        row = refreshed.rows[0];
      } else if (st && st !== row.status) {
        await updateRun(row.id, { status: st === 'queued' ? 'queued' : 'running' });
        row = { ...row, status: st === 'queued' ? 'queued' : 'running' };
      }
    } catch (err) {
      logger.warn(`preflight status sync: ${err.message}`);
    }
  }

  return mapRow(row);
}

export async function getLatestPreflight({ tenantId, localProjectId, periodKey }) {
  const params = [tenantId, localProjectId];
  // Batch-scoped runs live in the same table but belong to the Raw data tab.
  let sql = `
    SELECT * FROM preflight_runs
    WHERE tenant_id = $1 AND local_project_id = $2
      AND scope = 'project_snapshot'`;
  if (periodKey) {
    params.push(periodKey);
    sql += ` AND period_key = $${params.length}`;
  }
  sql += ` ORDER BY created_at DESC LIMIT 1`;
  const res = await query(sql, params);
  return mapRow(res.rows[0] || null);
}

export async function getPreflightHealth() {
  const cfg = getDatasentinelConfig();
  const base = {
    enabled: cfg.enabled,
    configured: cfg.configured,
    apiUrl: cfg.apiUrl || null,
  };
  if (!cfg.enabled) {
    return { ...base, healthy: false, mode: 'heuristic', message: 'Feature flag off — heuristic precheck' };
  }
  if (!cfg.configured) {
    return {
      ...base,
      healthy: false,
      mode: 'heuristic',
      message: 'Missing DATASENTINEL_API_URL or client credentials',
    };
  }
  const probe = await ds.probeHealth();
  return {
    ...base,
    healthy: probe.ok,
    mode: probe.ok ? 'datasentinel' : 'heuristic',
    message: probe.ok ? 'Platform API reachable' : probe.error || 'Platform unhealthy',
    platform: probe.raw || null,
  };
}

export default {
  ensureProjectLinked,
  startPreflightRun,
  getPreflightRun,
  getLatestPreflight,
  getPreflightHealth,
};
