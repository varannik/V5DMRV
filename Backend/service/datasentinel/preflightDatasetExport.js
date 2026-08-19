/**
 * Stable CSVs for DataSentinel DQA runs.
 *
 * - buildPreflightCsv — Certify monitoring snapshot (scope `project_snapshot`)
 * - buildReadingsCsv  — raw monitoring readings (scope `monitoring_batch`)
 *
 * @see docs/preflight-dataset-schema.md
 * @see docs/monitoring-readings-dataset-schema.md
 */

import { stringify } from 'csv-stringify/sync';
import isometricClient from '../isometricApiClient.js';
import { query } from '../../config/dbConnection.js';
import logger from '../../logger.js';

const HEADERS = [
  'record_id',
  'record_type',
  'project_id',
  'local_project_id',
  'period_key',
  'timestamp',
  'co2e_net_removed_kg',
  'co2e_gross_removed_kg',
  'status',
  'source_id',
];

function asNodes(res) {
  if (!res) return [];
  if (Array.isArray(res)) return res;
  if (Array.isArray(res.data)) return res.data;
  if (Array.isArray(res.nodes)) return res.nodes;
  if (Array.isArray(res.data?.nodes)) return res.data.nodes;
  return [];
}

function pickTs(row) {
  return (
    row.completed_at ||
    row.started_at ||
    row.timestamp ||
    row.created_at ||
    row.updated_at ||
    null
  );
}

/**
 * @returns {Promise<{ csv: string, rowCount: number, isometricProjectId: string | null }>}
 */
export async function buildPreflightCsv({ tenantId, localProjectId, periodKey = 'current' }) {
  let isometricProjectId = null;
  try {
    const map = await query(
      `SELECT isometric_project_id FROM isometric_project_mapping
       WHERE tenant_id = $1 AND local_project_id = $2 LIMIT 1`,
      [tenantId, localProjectId],
    );
    isometricProjectId = map.rows[0]?.isometric_project_id || null;
  } catch (err) {
    logger.warn(`preflight CSV mapping lookup: ${err.message}`);
  }

  const rows = [];
  const nowIso = new Date().toISOString();

  if (isometricProjectId) {
    try {
      const removalsRes = await isometricClient.getRemovals(
        { project_id: isometricProjectId },
        { tenantId },
      );
      for (const n of asNodes(removalsRes)) {
        rows.push({
          record_id: String(n.id || n.removal_id || ''),
          record_type: 'removal',
          project_id: isometricProjectId,
          local_project_id: localProjectId,
          period_key: periodKey,
          timestamp: pickTs(n) || nowIso,
          co2e_net_removed_kg: n.co2e_net_removed_kg ?? n.net_removed_kg ?? '',
          co2e_gross_removed_kg: n.co2e_gross_removed_kg ?? n.gross_removed_kg ?? '',
          status: n.status || '',
          source_id: n.source_id || n.feedstock_batch_id || '',
        });
      }
    } catch (err) {
      logger.warn(`preflight CSV removals: ${err.message}`);
    }

    try {
      const dpRes = await isometricClient.getDatapoints(
        { project_id: isometricProjectId },
        { tenantId },
      );
      for (const n of asNodes(dpRes)) {
        rows.push({
          record_id: String(n.id || n.datapoint_id || ''),
          record_type: 'datapoint',
          project_id: isometricProjectId,
          local_project_id: localProjectId,
          period_key: periodKey,
          timestamp: pickTs(n) || nowIso,
          co2e_net_removed_kg: n.co2e_net_removed_kg ?? n.value ?? '',
          co2e_gross_removed_kg: '',
          status: n.status || '',
          source_id: n.source_id || '',
        });
      }
    } catch (err) {
      logger.warn(`preflight CSV datapoints: ${err.message}`);
    }
  }

  // Always emit at least a header + one placeholder when empty so upload is valid.
  // DQ rules will flag emptiness / completeness appropriately.
  if (rows.length === 0) {
    rows.push({
      record_id: `empty-${localProjectId}`,
      record_type: 'placeholder',
      project_id: isometricProjectId || localProjectId,
      local_project_id: localProjectId,
      period_key: periodKey,
      timestamp: nowIso,
      co2e_net_removed_kg: '',
      co2e_gross_removed_kg: '',
      status: 'empty',
      source_id: '',
    });
  }

  const csv = stringify(rows, { header: true, columns: HEADERS });
  return { csv, rowCount: rows.length, isometricProjectId };
}

export const PREFLIGHT_CSV_HEADERS = HEADERS;

/**
 * Canonical long-format columns for raw monitoring readings.
 * Stable for DataSentinel rules — see docs/monitoring-readings-dataset-schema.md.
 */
const READINGS_HEADERS = [
  'reading_id',
  'batch_id',
  'local_project_id',
  'project_id',
  'entry_id',
  'period_key',
  'measured_at',
  'parameter',
  'value',
  'unit',
  'quality_flag',
  'row_number',
  'in_period',
  'source_id',
];

/**
 * Build the readings CSV for a batch-scoped DQ run.
 * @param {object} batch mapped monitoring batch
 * @returns {Promise<{ csv: string, rowCount: number }>}
 */
export async function buildReadingsCsv(batch) {
  const periodKey =
    batch.periodStart && batch.periodEnd
      ? `${String(batch.periodStart).slice(0, 10)}_${String(batch.periodEnd).slice(0, 10)}`
      : 'current';

  const res = await query(
    `SELECT id, measured_at, parameter, value, unit, quality_flag, row_number, in_period
     FROM monitoring_readings
     WHERE batch_id = $1
     ORDER BY parameter, measured_at, row_number`,
    [batch.id],
  );

  const rows = res.rows.map((r) => ({
    reading_id: String(r.id),
    batch_id: batch.id,
    local_project_id: batch.localProjectId,
    project_id: batch.isometricProjectId || batch.localProjectId,
    entry_id: batch.entryId,
    period_key: periodKey,
    measured_at: r.measured_at ? new Date(r.measured_at).toISOString() : '',
    parameter: r.parameter,
    value: r.value === null ? '' : r.value,
    unit: r.unit || '',
    quality_flag: r.quality_flag || '',
    row_number: r.row_number,
    in_period: r.in_period ? 'true' : 'false',
    source_id: batch.isometricSourceId || '',
  }));

  // Mirror buildPreflightCsv: never upload a header-only file.
  if (rows.length === 0) {
    rows.push({
      reading_id: `empty-${batch.id}`,
      batch_id: batch.id,
      local_project_id: batch.localProjectId,
      project_id: batch.isometricProjectId || batch.localProjectId,
      entry_id: batch.entryId,
      period_key: periodKey,
      measured_at: new Date().toISOString(),
      parameter: '__empty__',
      value: '',
      unit: '',
      quality_flag: 'empty',
      row_number: 0,
      in_period: 'false',
      source_id: '',
    });
  }

  const csv = stringify(rows, { header: true, columns: READINGS_HEADERS });
  return { csv, rowCount: rows.length };
}

export const READINGS_CSV_HEADERS = READINGS_HEADERS;

export default {
  buildPreflightCsv,
  buildReadingsCsv,
  PREFLIGHT_CSV_HEADERS,
  READINGS_CSV_HEADERS,
};
