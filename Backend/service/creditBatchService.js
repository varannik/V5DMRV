import { query } from '../config/dbConnection.js';
import logger from '../logger.js';
import { getLedgerAdapter } from './ledger/registryLedgerRouter.js';

function kgFromMirrorRow(row) {
  const raw = row.raw || {};
  if (raw.size?.credit_kgs != null) return Math.round(Number(raw.size.credit_kgs));
  if (row.credits != null) return Math.round(Number(row.credits) * 1000);
  return 0;
}

function mirrorRowToBatchNode(row) {
  const raw = row.raw || {};
  const creditKgs = kgFromMirrorRow(row);
  return {
    id: row.certify_batch_id,
    serial_number: raw.serial_number || row.certify_batch_id,
    status: String(row.status || raw.status || 'ACTIVE').toUpperCase(),
    size: { credit_kgs: creditKgs, credits: creditKgs / 1000 },
    project_id: raw.project_id || row.project_id,
    issued_at: raw.issued_at,
    sequestered_on: raw.sequestered_on,
  };
}

function cachedRowToBatchNode(row) {
  const creditKgs = Math.round(Number(row.credit_kgs || 0));
  return {
    id: row.isometric_credit_batch_id,
    serial_number: row.serial_number || row.isometric_credit_batch_id,
    status: String(row.status || 'ACTIVE').toUpperCase(),
    size: { credit_kgs: creditKgs, credits: Number(row.credits || creditKgs / 1000) },
    project_id: row.project_id,
    issued_at: row.issued_at,
    sequestered_on: row.sequestered_on,
  };
}

async function loadMirrorBatchNodes(tenantId, projectId) {
  const tenantKeys = [...new Set([String(tenantId), 'default'])];

  for (const key of tenantKeys) {
    try {
      const cached = await query(
        `SELECT * FROM isometric_credit_batches WHERE tenant_id = $1 ORDER BY issued_at DESC NULLS LAST LIMIT 500`,
        [key],
      );
      if (cached.rows.length > 0) {
        return { nodes: cached.rows.map(cachedRowToBatchNode), source: 'mirror' };
      }
    } catch (err) {
      logger.warn(`creditBatchService cache read(${key}): ${err.message}`);
    }
  }

  for (const key of tenantKeys) {
    try {
      const params = [key];
      let sql = `SELECT * FROM isometric_credit_batches_mirror WHERE tenant_id = $1`;
      if (projectId) {
        sql += ` AND project_id = $2`;
        params.push(String(projectId));
      }
      sql += ` ORDER BY first_seen_at DESC NULLS LAST LIMIT 500`;
      const mirror = await query(sql, params);
      if (mirror.rows.length > 0) {
        return { nodes: mirror.rows.map(mirrorRowToBatchNode), source: 'mirror' };
      }
    } catch (err) {
      logger.warn(`creditBatchService mirror read(${key}): ${err.message}`);
    }
  }

  return { nodes: [], source: 'mirror' };
}

function paginatedEnvelope(nodes, source) {
  return {
    nodes,
    total_count: nodes.length,
    page_info: {
      has_next_page: false,
      has_previous_page: false,
    },
    _source: source,
  };
}

/**
 * Unified credit batch read: live Registry API first, mirror/cache fallback in sandbox.
 */
export async function getCreditBatchesForTenant(
  tenantId,
  registry,
  environment,
  queryParams = {},
  { projectId } = {},
) {
  const adapter = getLedgerAdapter(registry);
  if (!adapter) {
    const err = new Error(`Registry not supported: ${registry}`);
    err.status = 404;
    throw err;
  }

  let adapterResult;
  try {
    adapterResult = await adapter.getCreditBatches(tenantId, environment, queryParams);
  } catch (error) {
    if (environment !== 'sandbox') throw error;
    adapterResult = { registry, data: { nodes: [] } };
  }

  const liveNodes = adapterResult?.data?.nodes || [];
  if (liveNodes.length > 0) {
    return {
      ...adapterResult,
      registry,
      source: 'live',
    };
  }

  if (environment === 'sandbox' && registry === 'isometric') {
    const { nodes, source } = await loadMirrorBatchNodes(tenantId, projectId);
    if (nodes.length > 0) {
      return {
        registry,
        organisation: adapterResult?.organisation,
        data: paginatedEnvelope(nodes, source),
        source,
      };
    }
  }

  return {
    ...adapterResult,
    registry,
    source: 'live',
  };
}

/** Active batches only — used by transaction wizards and batch selectors. */
export async function getActiveBatchesForTenant(
  tenantId,
  registry,
  environment,
  options = {},
) {
  const result = await getCreditBatchesForTenant(tenantId, registry, environment, { first: '500' }, options);
  const nodes = (result.data?.nodes || []).filter((b) => String(b.status).toUpperCase() === 'ACTIVE');
  return {
    registry,
    batches: nodes.map((node) => ({ registry, ...node })),
    source: result.source,
  };
}

export default {
  getCreditBatchesForTenant,
  getActiveBatchesForTenant,
};
