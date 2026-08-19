/**
 * Credits Mirror Controller
 *
 * Read endpoints that serve the local mirror tables populated by the
 * issuance poller. The frontend Registry Hub and Credit Lifecycle Tracker
 * read from here instead of hitting Certify on every page render so that
 * the UI stays fast and works offline / during Certify outages.
 */

import { query } from '../config/dbConnection.js';
import logger from '../logger.js';

const resolveTenant = (req) =>
  req.tenantId || req.user?.tenantId || req.user?.tenant_id || req.body?.tenantId || req.query?.tenantId || 'default';

/** GET /api/parity/credits/issuances?projectId=... */
export const listMirroredIssuances = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.query;
    if (!projectId) return res.status(400).json({ success: false, message: 'projectId is required' });
    const r = await query(
      `SELECT id, certify_issuance_id, tonnes, vintage_year, issued_at, raw, first_seen_at, last_seen_at
       FROM isometric_issuances_mirror
       WHERE tenant_id = $1 AND project_id = $2
       ORDER BY issued_at DESC NULLS LAST, first_seen_at DESC`,
      [tenantId, String(projectId)]
    );
    res.json({ success: true, issuances: r.rows });
  } catch (err) {
    logger.error(`listMirroredIssuances: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

/** GET /api/parity/credits/batches?projectId=... */
export const listMirroredBatches = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.query;
    if (!projectId) return res.status(400).json({ success: false, message: 'projectId is required' });
    const r = await query(
      `SELECT id, certify_issuance_id, certify_batch_id, credits, vintage_year, status, url, raw, first_seen_at, last_seen_at
       FROM isometric_credit_batches_mirror
       WHERE tenant_id = $1 AND project_id = $2
       ORDER BY first_seen_at DESC`,
      [tenantId, String(projectId)]
    );
    res.json({ success: true, batches: r.rows });
  } catch (err) {
    logger.error(`listMirroredBatches: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

/** GET /api/parity/lifecycle/timeline?projectId=... */
export const getLifecycleTimeline = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.query;
    const limit = Number(req.query?.limit || 200);
    if (!projectId) return res.status(400).json({ success: false, message: 'projectId is required' });

    const r = await query(
      `SELECT id, event_type, actor, stage_from, stage_to, task_key, payload, created_at
       FROM lifecycle_event_log
       WHERE tenant_id = $1 AND project_id = $2
       ORDER BY created_at DESC
       LIMIT $3`,
      [tenantId, String(projectId), limit]
    );
    res.json({ success: true, events: r.rows });
  } catch (err) {
    logger.error(`getLifecycleTimeline: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export default {
  listMirroredIssuances,
  listMirroredBatches,
  getLifecycleTimeline,
};
