/**
 * Write batch aggregates onto the GHG entry as Certify datapoints, then sync
 * each component whose full input set is present.
 *
 * Server-side port of Frontend importEntryComponentsFromCsv.ts, preserving its
 * two hard-won rules:
 *   1. `measured_at` is dropped unless clearly in the past — Isometric rejects
 *      anything ahead of their clock.
 *   2. A component PATCH must carry the *complete* input set with
 *      `__typename: "CreateComponentScalarInput"`, because Certify overwrites
 *      rather than merges. Partial sets silently drop inputs.
 *
 * Idempotent: an aggregate whose `computation_hash` is already recorded in
 * `monitoring_applied_inputs` reuses its datapoint instead of creating another.
 *
 * @see docs/monitoring-raw-data-dqa-plan.md
 */

import { query } from '../../config/dbConnection.js';
import logger from '../../logger.js';
import isometricClient from '../isometricApiClient.js';
import { buildAggregatePreview } from './batchAggregateService.js';
import { getBatchFile, updateBatch } from './rawIngestService.js';
import { getLatestBatchDqRun } from './batchDqService.js';

function refId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Create a Certify datapoint and mirror it locally, mirroring
 * isometricController.createCertifyDatapoint so audit and library views agree.
 */
async function createDatapoint({
  tenantId,
  localProjectId,
  isometricProjectId,
  componentLabel,
  inputKey,
  displayName,
  magnitude,
  unit,
  sourceIds,
}) {
  const body = {
    project_id: isometricProjectId,
    quantity: { magnitude, unit },
    display_name: `${componentLabel} — ${displayName}`,
    description: `${displayName} derived from raw monitoring data`,
    type: 'REPORTED',
    source_ids: Array.isArray(sourceIds) ? sourceIds : [],
    supplier_reference_id: refId(`dp_${inputKey}`),
  };

  const created = await isometricClient.createDatapoint(body);
  const datapointId = created?.id || created?.data?.id;
  if (!datapointId) throw new Error(`Isometric returned no datapoint id for ${inputKey}`);

  try {
    const existing = await query(
      `SELECT id FROM isometric_datapoints WHERE isometric_datapoint_id = $1 LIMIT 1`,
      [datapointId],
    );
    if (!existing.rows[0]) {
      await query(
        `INSERT INTO isometric_datapoints
           (tenant_id, local_project_id, local_parameter_name, isometric_datapoint_id,
            quantity_kind, unit, value, standard_deviation, source_ids, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,NULL,$8,$9)`,
        [
          tenantId,
          localProjectId,
          body.display_name,
          datapointId,
          inputKey,
          unit,
          magnitude,
          body.source_ids,
          JSON.stringify(created),
        ],
      );
    }
  } catch (persistErr) {
    logger.warn(`applyService datapoint mirror skipped: ${persistErr.message}`);
  }

  return String(datapointId);
}

/** Datapoint ids already recorded for this batch, keyed by computation hash. */
async function loadAppliedByHash(batchId) {
  const res = await query(
    `SELECT component_id, input_key, datapoint_id, computation_hash
     FROM monitoring_applied_inputs
     WHERE batch_id = $1 AND datapoint_id IS NOT NULL`,
    [batchId],
  );
  const map = new Map();
  for (const row of res.rows) {
    if (row.computation_hash) map.set(row.computation_hash, row.datapoint_id);
  }
  return map;
}

/**
 * @returns {Promise<{datapointsCreated, datapointsReused, componentsSynced,
 *                    incompleteComponents, errors}>}
 */
export async function applyBatch({ tenantId, batch, overrideReason = null, appliedBy = null }) {
  if (!batch.isometricProjectId) {
    const err = new Error(
      'This project is not linked to an Isometric project, so datapoints cannot be created.',
    );
    err.status = 400;
    throw err;
  }

  const dqRun = await getLatestBatchDqRun(tenantId, batch.id);
  if (!dqRun || dqRun.status !== 'completed') {
    const err = new Error('Run the data quality check before applying this batch.');
    err.status = 409;
    throw err;
  }
  if (!dqRun.gatePassed && !overrideReason) {
    const err = new Error(
      'The data quality gate did not pass. Fix the findings, or apply with a recorded override reason.',
    );
    err.status = 409;
    err.code = 'DQ_GATE_BLOCKED';
    throw err;
  }

  const { results, components } = await buildAggregatePreview({ tenantId, batch });
  const ready = results.filter((r) => r.status === 'ready' && r.value !== null);

  if (!ready.length) {
    const err = new Error('No inputs could be computed from this batch.');
    err.status = 400;
    throw err;
  }

  const appliedByHash = await loadAppliedByHash(batch.id);
  const componentById = new Map(components.map((c) => [c.componentId, c]));
  const sourceIds = batch.isometricSourceId ? [batch.isometricSourceId] : [];

  const outcome = {
    datapointsCreated: 0,
    datapointsReused: 0,
    componentsSynced: 0,
    incompleteComponents: [],
    errors: [],
  };

  // Group by component so each one is PATCHed exactly once, with its full set.
  const byComponent = new Map();
  for (const r of ready) {
    if (!byComponent.has(r.componentId)) byComponent.set(r.componentId, []);
    byComponent.get(r.componentId).push(r);
  }

  for (const [componentId, aggregates] of byComponent) {
    const component = componentById.get(componentId);
    if (!component || !/^cmp_/i.test(componentId)) {
      outcome.errors.push({
        componentId,
        inputKey: '*',
        message: 'Component is no longer on this GHG entry.',
      });
      continue;
    }

    // Seed with the component's current datapoints so manually entered
    // constants survive the full-set PATCH.
    const datapointByKey = await loadExistingDatapointIds(componentId);

    for (const agg of aggregates) {
      try {
        const cached = agg.computationHash ? appliedByHash.get(agg.computationHash) : null;
        let datapointId = cached;

        if (datapointId) {
          outcome.datapointsReused += 1;
        } else {
          datapointId = await createDatapoint({
            tenantId,
            localProjectId: batch.localProjectId,
            isometricProjectId: batch.isometricProjectId,
            componentLabel: component.componentName,
            inputKey: agg.inputKey,
            displayName: agg.displayName,
            magnitude: agg.value,
            unit: agg.unit || 'kg',
            sourceIds,
          });
          outcome.datapointsCreated += 1;
        }

        datapointByKey.set(agg.inputKey, datapointId);

        await query(
          `INSERT INTO monitoring_applied_inputs
             (tenant_id, local_project_id, batch_id, dq_run_id, isometric_removal_id,
              component_id, input_key, datapoint_id, value, unit, aggregation,
              rows_used, computation_hash, override_reason, applied_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
           ON CONFLICT (batch_id, component_id, input_key, computation_hash)
           DO UPDATE SET datapoint_id = EXCLUDED.datapoint_id, applied_at = NOW()`,
          [
            tenantId,
            batch.localProjectId,
            batch.id,
            dqRun.id,
            batch.entryId,
            componentId,
            agg.inputKey,
            datapointId,
            agg.value,
            agg.unit,
            agg.aggregation,
            agg.rowsUsed,
            agg.computationHash,
            overrideReason,
            appliedBy,
          ],
        );
      } catch (err) {
        logger.error(`applyBatch ${componentId}:${agg.inputKey}: ${err.message}`);
        outcome.errors.push({
          componentId,
          inputKey: agg.inputKey,
          message: err.message,
        });
      }
    }

    const requiredKeys = component.inputs.map((i) => i.inputKey);
    const filledKeys = requiredKeys.filter((k) => Boolean(datapointByKey.get(k)));

    if (requiredKeys.length > 0 && filledKeys.length === requiredKeys.length) {
      try {
        // Certify overwrites the input set, so send every key in one PATCH.
        await isometricClient.updateComponent(componentId, {
          inputs: requiredKeys.map((input_key) => ({
            __typename: 'CreateComponentScalarInput',
            input_key,
            datapoint_id: datapointByKey.get(input_key),
          })),
        });
        outcome.componentsSynced += 1;
      } catch (err) {
        logger.error(`applyBatch PATCH ${componentId}: ${err.message}`);
        outcome.errors.push({ componentId, inputKey: '*', message: err.message });
      }
    } else {
      outcome.incompleteComponents.push({
        componentId,
        componentName: component.componentName,
        filled: filledKeys.length,
        required: requiredKeys.length,
      });
    }
  }

  await updateBatch(batch.id, {
    status: outcome.errors.length && outcome.componentsSynced === 0 ? 'failed' : 'applied',
    error_message: outcome.errors.length ? outcome.errors[0].message : null,
  });

  return outcome;
}

/** Datapoint ids currently attached to a component, keyed by input_key. */
async function loadExistingDatapointIds(componentId) {
  const map = new Map();
  try {
    const res = await isometricClient.getComponent(componentId);
    const node = res?.data || res || {};
    const inputs = Array.isArray(node.inputs) ? node.inputs : [];
    for (const inp of inputs) {
      const key = inp?.input_key || inp?.inputKey;
      const id =
        inp?.datapoint_id ||
        inp?.datapointId ||
        inp?.datapoint?.id ||
        inp?.current_value?.datapoint_id;
      if (key && id) map.set(String(key), String(id));
    }
  } catch (err) {
    logger.warn(`loadExistingDatapointIds ${componentId}: ${err.message}`);
  }
  return map;
}

/**
 * Push the raw file to Isometric as an evidence source, then attach it to every
 * datapoint this batch has already produced.
 */
export async function syncBatchEvidence({ tenantId, batch }) {
  if (!batch.isometricProjectId) {
    const err = new Error('This project is not linked to an Isometric project.');
    err.status = 400;
    throw err;
  }
  if (batch.isometricSourceId) {
    return { sourceId: batch.isometricSourceId, reused: true };
  }

  const file = await getBatchFile(batch.id);
  if (!file) {
    const err = new Error('The original file is no longer stored for this batch.');
    err.status = 404;
    throw err;
  }

  const source = await isometricClient.createSource({
    project_id: batch.isometricProjectId,
    display_name: batch.filename || `Raw monitoring data ${batch.id.slice(0, 8)}`,
    description: `Raw monitoring readings for GHG entry ${batch.entryId}`,
    supplier_reference_id: refId('src_batch'),
  });
  const sourceId = source?.id || source?.data?.id;
  if (!sourceId) throw new Error('Isometric returned no source id');

  const signed = await isometricClient.getSignedUploadUrl(sourceId);
  const uploadUrl = signed?.url || signed?.signed_url || signed?.data?.url;
  if (!uploadUrl) throw new Error('Isometric returned no signed upload URL');

  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.contentType || 'text/csv' },
    body: file.buffer,
  });
  if (!putRes.ok) {
    throw new Error(`Uploading the raw file failed: ${putRes.status} ${putRes.statusText}`);
  }

  await updateBatch(batch.id, { isometric_source_id: sourceId });

  // Backfill source_ids on datapoints this batch already created.
  const applied = await query(
    `SELECT DISTINCT datapoint_id FROM monitoring_applied_inputs
     WHERE batch_id = $1 AND datapoint_id IS NOT NULL`,
    [batch.id],
  );
  let attached = 0;
  for (const row of applied.rows) {
    try {
      await isometricClient.updateDatapoint(row.datapoint_id, { source_ids: [sourceId] });
      attached += 1;
    } catch (err) {
      logger.warn(`attach source to ${row.datapoint_id}: ${err.message}`);
    }
  }

  return { sourceId, reused: false, datapointsAttached: attached };
}

/** Provenance rows for an entry, used by the chips on the other tabs. */
export async function listEntryProvenance(tenantId, entryId) {
  const res = await query(
    `SELECT a.component_id, a.input_key, a.datapoint_id, a.batch_id, a.aggregation,
            a.rows_used, a.value, a.unit, a.override_reason, a.applied_at,
            b.filename, b.dq_run_id,
            r.gate_passed
     FROM monitoring_applied_inputs a
     LEFT JOIN monitoring_batches b ON b.id = a.batch_id
     LEFT JOIN preflight_runs r ON r.id = a.dq_run_id
     WHERE a.tenant_id = $1 AND a.isometric_removal_id = $2
     ORDER BY a.applied_at DESC`,
    [tenantId, entryId],
  );
  return res.rows.map((row) => ({
    componentId: row.component_id,
    inputKey: row.input_key,
    datapointId: row.datapoint_id,
    batchId: row.batch_id,
    batchFilename: row.filename,
    aggregation: row.aggregation,
    rowsUsed: row.rows_used ?? 0,
    value: row.value === null ? null : Number(row.value),
    unit: row.unit,
    overrideReason: row.override_reason,
    dqGatePassed: row.gate_passed,
    appliedAt: row.applied_at,
  }));
}

export default { applyBatch, syncBatchEvidence, listEntryProvenance };
