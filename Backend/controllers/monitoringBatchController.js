/**
 * Monitoring raw-data batches BFF: upload → map → validate → aggregate → apply.
 *
 * `:projectId` is the MinRV local project id (same convention as preflight);
 * the Isometric project id is resolved from `isometric_project_mapping`.
 *
 * @see docs/monitoring-raw-data-dqa-plan.md
 */

import { query } from '../config/dbConnection.js';
import logger from '../logger.js';
import isometricClient from '../service/isometricApiClient.js';
import {
  createBatchFromUpload,
  getBatch,
  listBatches,
  getBatchGrid,
  deleteBatch,
  updateBatch,
  MAX_PREVIEW_ROWS,
} from '../service/monitoring/rawIngestService.js';
import {
  getMappingContext,
  saveMapping,
} from '../service/monitoring/mappingService.js';
import {
  startBatchDqRun,
  getBatchDqRun as fetchBatchDqRun,
  getLatestBatchDqRun,
  getViolationRows,
} from '../service/monitoring/batchDqService.js';
import { buildAggregatePreview } from '../service/monitoring/batchAggregateService.js';
import {
  applyBatch,
  syncBatchEvidence,
  listEntryProvenance,
} from '../service/monitoring/applyService.js';

const PERIOD_POLICIES = new Set(['exclude', 'include', 'clamp']);

export const resolveTenantId = (req) =>
  req.tenantId ||
  req.user?.tenantId ||
  req.user?.tenant_id ||
  req.body?.tenantId ||
  req.query?.tenantId ||
  'default';

export async function resolveIsometricProjectId(tenantId, localProjectId, explicit) {
  if (explicit) return String(explicit);
  try {
    const res = await query(
      `SELECT isometric_project_id FROM isometric_project_mapping
       WHERE tenant_id = $1 AND local_project_id = $2 LIMIT 1`,
      [tenantId, localProjectId],
    );
    return res.rows[0]?.isometric_project_id || null;
  } catch (err) {
    logger.warn(`resolveIsometricProjectId: ${err.message}`);
    return null;
  }
}

/** Read `started_on` / `completed_on` off the Certify GHG entry. */
async function resolveEntryPeriod(entryId, tenantId) {
  try {
    const res = await isometricClient.getRemoval(entryId, { tenantId });
    const node = res?.data || res || {};
    const start = node.started_on || node.started_at || null;
    const end = node.completed_on || node.completed_at || null;
    return {
      periodStart: start ? String(start).slice(0, 10) : null,
      periodEnd: end ? String(end).slice(0, 10) : null,
    };
  } catch (err) {
    logger.warn(`resolveEntryPeriod ${entryId}: ${err.message}`);
    return { periodStart: null, periodEnd: null };
  }
}

export const postBatchUpload = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId, entryId } = req.params;
    if (!projectId || !entryId) {
      return res
        .status(400)
        .json({ success: false, message: 'projectId and entryId required' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'file is required' });
    }

    const isometricProjectId = await resolveIsometricProjectId(
      tenantId,
      projectId,
      req.body?.isometricProjectId,
    );

    let periodStart = req.body?.periodStart || null;
    let periodEnd = req.body?.periodEnd || null;
    if (!periodStart || !periodEnd) {
      const period = await resolveEntryPeriod(entryId, tenantId);
      periodStart = periodStart || period.periodStart;
      periodEnd = periodEnd || period.periodEnd;
    }

    const result = await createBatchFromUpload({
      tenantId,
      localProjectId: projectId,
      isometricProjectId,
      entryId,
      periodStart,
      periodEnd,
      file: req.file,
      createdBy: req.user?.email || req.user?.username || null,
    });

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    logger.error(`postBatchUpload: ${err.message}`);
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

export const getBatchList = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId, entryId } = req.params;
    const batches = await listBatches({
      tenantId,
      localProjectId: projectId,
      entryId,
    });
    res.json({ success: true, data: batches });
  } catch (err) {
    logger.error(`getBatchList: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getBatchDetail = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { batchId } = req.params;
    const batch = await getBatch(tenantId, batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: 'Batch not found' });
    }

    let preview = [];
    let headers = [];
    if (req.query.preview !== 'false') {
      const grid = await getBatchGrid(batchId);
      if (grid) {
        headers = grid.headers;
        preview = grid.rows.slice(0, MAX_PREVIEW_ROWS).map((row) =>
          row.map((cell) => (cell instanceof Date ? cell.toISOString() : cell ?? '')),
        );
      }
    }

    res.json({ success: true, data: { ...batch, headers, preview } });
  } catch (err) {
    logger.error(`getBatchDetail: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const postPeriodPolicy = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { batchId } = req.params;
    const periodPolicy = String(req.body?.periodPolicy || '');
    if (!PERIOD_POLICIES.has(periodPolicy)) {
      return res.status(400).json({
        success: false,
        message: 'periodPolicy must be exclude, include or clamp',
      });
    }
    const batch = await getBatch(tenantId, batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: 'Batch not found' });
    }
    await updateBatch(batchId, { period_policy: periodPolicy });
    const updated = await getBatch(tenantId, batchId);
    res.json({ success: true, data: updated });
  } catch (err) {
    logger.error(`postPeriodPolicy: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getBatchMappingContext = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { batchId } = req.params;
    const batch = await getBatch(tenantId, batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: 'Batch not found' });
    }
    const context = await getMappingContext({ tenantId, batch });
    res.json({ success: true, data: context });
  } catch (err) {
    logger.error(`getBatchMappingContext: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const postBatchMapping = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { batchId } = req.params;
    const batch = await getBatch(tenantId, batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: 'Batch not found' });
    }
    const rules = Array.isArray(req.body?.rules) ? req.body.rules : [];
    const result = await saveMapping({
      tenantId,
      batch,
      rules,
      saveProfileName: req.body?.saveProfileName || null,
    });
    const updated = await getBatch(tenantId, batchId);
    res.json({
      success: true,
      data: {
        batch: updated,
        readingsWritten: result.readingsWritten,
        skippedNoTimestamp: result.skippedNoTimestamp,
      },
    });
  } catch (err) {
    logger.error(`postBatchMapping: ${err.message}`);
    res.status(err.status || 500).json({
      success: false,
      message: err.message,
      details: err.details,
    });
  }
};

export const postBatchDqRun = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { batchId } = req.params;
    const batch = await getBatch(tenantId, batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: 'Batch not found' });
    }
    if (!batch.mappingRules?.length) {
      return res.status(400).json({
        success: false,
        message: 'Map columns to component inputs before running data quality checks.',
      });
    }

    const lane = req.query?.lane === 'local' || req.body?.lane === 'local' ? 'local' : 'auto';
    const run = await startBatchDqRun({ batch, lane });
    res.status(202).json({
      success: true,
      data: { runId: run.id, status: run.status, source: run.source },
    });
  } catch (err) {
    logger.error(`postBatchDqRun: ${err.message}`);
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

export const getBatchDqRunStatus = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { batchId, runId } = req.params;
    const run =
      runId === 'latest'
        ? await getLatestBatchDqRun(tenantId, batchId)
        : await fetchBatchDqRun(tenantId, batchId, runId);
    if (!run) {
      return res.status(404).json({ success: false, message: 'Run not found' });
    }
    res.json({ success: true, data: run });
  } catch (err) {
    logger.error(`getBatchDqRunStatus: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getBatchViolationRows = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { batchId, violationId } = req.params;
    const batch = await getBatch(tenantId, batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: 'Batch not found' });
    }
    const result = await getViolationRows(batchId, violationId);
    res.json({ success: true, data: result });
  } catch (err) {
    logger.error(`getBatchViolationRows: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getBatchAggregates = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { batchId } = req.params;
    const batch = await getBatch(tenantId, batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: 'Batch not found' });
    }
    if (!batch.mappingRules?.length) {
      return res.status(400).json({
        success: false,
        message: 'Map columns to component inputs before computing totals.',
      });
    }
    const { results, componentReadiness } = await buildAggregatePreview({ tenantId, batch });
    res.json({ success: true, data: { results, componentReadiness } });
  } catch (err) {
    logger.error(`getBatchAggregates: ${err.message}`);
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

export const postBatchApply = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { batchId } = req.params;
    const batch = await getBatch(tenantId, batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: 'Batch not found' });
    }

    const overrideReason = req.body?.overrideReason
      ? String(req.body.overrideReason).slice(0, 1000)
      : null;

    const result = await applyBatch({
      tenantId,
      batch,
      overrideReason,
      appliedBy: req.user?.email || req.user?.username || null,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    logger.error(`postBatchApply: ${err.message}`);
    res.status(err.status || 500).json({
      success: false,
      code: err.code,
      message: err.message,
    });
  }
};

export const postSyncEvidence = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { batchId } = req.params;
    const batch = await getBatch(tenantId, batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: 'Batch not found' });
    }
    const result = await syncBatchEvidence({ tenantId, batch });
    res.json({ success: true, data: result });
  } catch (err) {
    logger.error(`postSyncEvidence: ${err.message}`);
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

export const getEntryProvenance = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { entryId } = req.params;
    const rows = await listEntryProvenance(tenantId, entryId);
    res.json({ success: true, data: rows });
  } catch (err) {
    logger.error(`getEntryProvenance: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteBatchHandler = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { batchId } = req.params;
    const batch = await getBatch(tenantId, batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: 'Batch not found' });
    }
    if (batch.status === 'applied') {
      return res.status(409).json({
        success: false,
        message:
          'This batch has already been applied to the GHG entry. Remove the derived datapoints first.',
      });
    }
    await deleteBatch(tenantId, batchId);
    res.json({ success: true, message: 'Batch deleted' });
  } catch (err) {
    logger.error(`deleteBatch: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};
