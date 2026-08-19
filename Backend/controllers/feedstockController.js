/**
 * Feedstock Controller - Phase 2
 *
 * Owns the local feedstock batch store that mirrors what MinRV pushes to
 * Certify via `POST /mrv/v0/feedstock_batches`. MinRV is authoritative; the
 * Certify call is a replication attempt recorded on the row.
 */

import { query } from '../config/dbConnection.js';
import isometricClient from '../service/isometricApiClient.js';
import isometricCertifyService from '../service/isometricCertifyService.js';
import lifecycleService from '../service/lifecycleService.js';
import logger from '../logger.js';

const resolveTenant = (req) =>
  req.tenantId || req.user?.tenantId || req.user?.tenant_id || req.body?.tenantId || req.query?.tenantId || 'default';

export const listFeedstockBatches = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.query;
    const r = await query(
      `SELECT * FROM isometric_feedstock_batches WHERE tenant_id=$1 AND ($2::text IS NULL OR local_project_id=$2)
       ORDER BY created_at DESC`,
      [tenantId, projectId || null]
    );
    res.json({ success: true, batches: r.rows });
  } catch (err) {
    logger.error(`listFeedstockBatches: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Fallback catalog used when the Isometric Certify endpoint is unavailable
 * (422 / 401 / sandbox token without feedstock scope). Lets the UI render
 * and lets the user register batches against MinRV even before Certify can
 * confirm the type list.
 */
const FALLBACK_FEEDSTOCK_TYPES = [
  { key: 'basalt', name: 'Basalt (silicate rock)', category: 'Enhanced weathering' },
  { key: 'olivine', name: 'Olivine', category: 'Enhanced weathering' },
  { key: 'wollastonite', name: 'Wollastonite', category: 'Enhanced weathering' },
  { key: 'dunite', name: 'Dunite', category: 'Enhanced weathering' },
  { key: 'steel_slag', name: 'Steel slag', category: 'Industrial byproduct' },
  { key: 'biomass_wood', name: 'Wood biomass', category: 'Biochar feedstock' },
  { key: 'biomass_crop_residue', name: 'Crop residue', category: 'Biochar feedstock' },
  { key: 'kelp', name: 'Kelp / macroalgae', category: 'Ocean pathway' },
  { key: 'concrete_fines', name: 'Concrete fines', category: 'Mineralization' },
  { key: 'other', name: 'Other (specify in notes)', category: 'General' },
];

export const getFeedstockTypes = async (req, res) => {
  const environment = req.query?.environment || 'sandbox';
  const tenantId = resolveTenant(req);
  try { await isometricCertifyService.resolveAndApplyCredentials(tenantId, environment); } catch {}

  // Try a couple of page sizes because Certify's Relay pagination caps can
  // vary by scope; fall back progressively before giving up.
  const attempts = [{ first: 50 }, { first: 25 }, {}];
  for (const params of attempts) {
    try {
      const result = await isometricClient.getFeedstockTypes(params);
      const nodes = result?.nodes || result?.data || result || [];
      return res.json({
        success: true,
        nodes: Array.isArray(nodes) ? nodes : [],
        source: 'isometric',
      });
    } catch (err) {
      logger.warn(`getFeedstockTypes attempt failed (${JSON.stringify(params)}): ${err.message}`);
      // Retry only on 4xx validation / 429 — give up on 5xx or network.
      if (err.status && err.status !== 422 && err.status !== 400 && err.status !== 429) break;
    }
  }

  // Soft-fail: return the built-in catalog with a warning so the UI still
  // works instead of greeting the user with a red toast.
  logger.info('getFeedstockTypes: falling back to built-in catalog');
  res.json({
    success: true,
    nodes: FALLBACK_FEEDSTOCK_TYPES,
    source: 'fallback',
    warning: 'Certify feedstock catalog unavailable — showing MinRV built-in list. Batches still replicate to Certify on save if the project is mapped.',
  });
};

export const createFeedstockBatch = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const {
      projectId,
      isometricProjectId,
      feedstockTypeKey,
      feedstockTypeName,
      massKg,
      moistureContentPct,
      chainOfCustodySourceIds = [],
      provenance = {},
      environment = 'sandbox',
      syncNow = true,
    } = req.body || {};

    if (!projectId || !feedstockTypeKey) {
      return res.status(400).json({ success: false, message: 'projectId and feedstockTypeKey are required' });
    }

    const insert = await query(
      `INSERT INTO isometric_feedstock_batches
         (tenant_id, local_project_id, isometric_project_id, feedstock_type_key, feedstock_type_name,
          mass_kg, moisture_content_pct, chain_of_custody_source_ids, provenance, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft') RETURNING *`,
      [
        tenantId, projectId, isometricProjectId || null,
        feedstockTypeKey, feedstockTypeName || null,
        massKg || null, moistureContentPct || null,
        chainOfCustodySourceIds, JSON.stringify(provenance || {}),
      ]
    );
    let batch = insert.rows[0];

    if (syncNow && isometricProjectId) {
      try {
        await isometricCertifyService.resolveAndApplyCredentials(tenantId, environment);
        const body = {
          project_id: isometricProjectId,
          feedstock_type_key: feedstockTypeKey,
          mass_kg: massKg,
          moisture_content_pct: moistureContentPct,
          source_ids: chainOfCustodySourceIds,
          provenance,
        };
        const synced = await isometricClient.createFeedstockBatch(body);
        const upd = await query(
          `UPDATE isometric_feedstock_batches
           SET status='synced', isometric_batch_id=$1, last_synced_at=NOW(), updated_at=NOW()
           WHERE id=$2 RETURNING *`,
          [synced?.id || null, batch.id]
        );
        batch = upd.rows[0];
      } catch (syncErr) {
        const upd = await query(
          `UPDATE isometric_feedstock_batches
           SET status='draft', sync_error=$1, updated_at=NOW()
           WHERE id=$2 RETURNING *`,
          [syncErr.message?.slice(0, 500) || 'sync failed', batch.id]
        );
        batch = upd.rows[0];
      }
    }

    // Lifecycle: satisfy feedstock task as soon as at least one batch exists
    try {
      await lifecycleService.markTask({
        tenantId, projectId, stage: 'draft', key: 'feedstock',
        status: 'complete', progressCurrent: 1,
        evidence: [{ type: 'feedstock_batch', id: batch.id }],
        actor: req.user?.email || null,
      });
    } catch (e) { logger.warn(`feedstock lifecycle update: ${e.message}`); }

    res.json({ success: true, batch });
  } catch (err) {
    logger.error(`createFeedstockBatch: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteFeedstockBatch = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { id } = req.params;
    await query(`DELETE FROM isometric_feedstock_batches WHERE tenant_id=$1 AND id=$2`, [tenantId, id]);
    res.json({ success: true });
  } catch (err) {
    logger.error(`deleteFeedstockBatch: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export default {
  listFeedstockBatches,
  getFeedstockTypes,
  createFeedstockBatch,
  deleteFeedstockBatch,
};
