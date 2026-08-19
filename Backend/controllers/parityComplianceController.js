/**
 * Parity Compliance Controller - Phase 6
 *
 * Named `parityCompliance` to avoid collision with the pre-existing
 * `complianceController.js` (which handles reversal events, permits,
 * biomass, radiocarbon, uncertainty, embodied emissions).
 *
 * This controller exposes the methodology-level hard-rule evaluator built on
 * top of `complianceEngine.js` for gating Certify parity lifecycle tasks.
 */

import complianceEngine from '../service/complianceEngine.js';
import { query } from '../config/dbConnection.js';
import logger from '../logger.js';

const resolveTenant = (req) =>
  req.tenantId || req.user?.tenantId || req.user?.tenant_id || req.body?.tenantId || req.query?.tenantId || 'default';

export const evaluateProjectCompliance = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.params;
    const { methodology = 'ISO000000', scope = 'pre_screen' } = req.body || {};
    const actor = req.user?.email || null;
    const report = await complianceEngine.evaluateProject({ tenantId, projectId, methodology, scope, actor });
    res.json({ success: true, report });
  } catch (err) {
    logger.error(`evaluateProjectCompliance: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const latestProjectReport = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.params;
    const { scope } = req.query || {};
    const params = [tenantId, projectId];
    let sql = `SELECT * FROM compliance_reports WHERE tenant_id=$1 AND project_id=$2`;
    if (scope) { params.push(scope); sql += ` AND scope = $${params.length}`; }
    sql += ` ORDER BY evaluated_at DESC LIMIT 1`;
    const r = await query(sql, params);
    res.json({ success: true, report: r.rows[0] || null });
  } catch (err) {
    logger.error(`latestProjectReport: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const listProjectReports = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.params;
    const r = await query(
      `SELECT id, scope, passed, hard_fail_count, soft_warning_count, evaluated_at
       FROM compliance_reports WHERE tenant_id=$1 AND project_id=$2 ORDER BY evaluated_at DESC LIMIT 50`,
      [tenantId, projectId]
    );
    res.json({ success: true, reports: r.rows });
  } catch (err) {
    logger.error(`listProjectReports: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export default { evaluateProjectCompliance, latestProjectReport, listProjectReports };
