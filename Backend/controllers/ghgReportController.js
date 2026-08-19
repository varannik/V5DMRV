/**
 * GHG Report Controller - Phase 8
 *
 * Exposes `/api/parity/ghg-statements/:id/report` to build a report for a
 * GHG statement and return a public URL that can be fed into Isometric's
 * `submit_ghg_statement` call as `report_url`.
 *
 * Also offers a combined "generate + submit" flow so the stepper can take
 * a single click from Draft → Submitted.
 */

import ghgReportService from '../service/ghgReportService.js';
import isometricClient from '../service/isometricApiClient.js';
import lifecycleService from '../service/lifecycleService.js';
import logger from '../logger.js';

// Renamed from generateReport to avoid symbol collisions with
// reportController.generateReport during wildcard/named imports.
export const generateGhgReport = async (req, res) => {
  try {
    const { statementId } = req.params;
    if (!statementId) return res.status(400).json({ success: false, message: 'statementId required' });
    const result = await ghgReportService.generateReport(req, statementId);
    res.json({ success: true, report: result });
  } catch (err) {
    logger.error(`generateGhgReport: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const generateAndSubmitGhg = async (req, res) => {
  try {
    const { statementId } = req.params;
    const { projectId, notes } = req.body || {};
    if (!statementId) return res.status(400).json({ success: false, message: 'statementId required' });

    const report = await ghgReportService.generateReport(req, statementId);
    const submission = await isometricClient.submitGhgStatement(statementId, {
      report_url: report.url,
      notes,
    });

    if (projectId) {
      const tenantId = req.headers['x-tenant-id'] || 'default';
      await lifecycleService.markTask({
        tenantId, projectId, stage: 'awaiting_verification',
        key: 'ghg_statement', status: 'complete',
        evidence: [{ type: 'report_url', url: report.url }],
      }).catch(() => null);
      await lifecycleService.recordEvent({
        tenantId, projectId,
        eventType: 'ghg_statement.submitted',
        payload: { statementId, reportUrl: report.url },
      }).catch(() => null);
    }

    res.json({ success: true, report, submission });
  } catch (err) {
    logger.error(`generateAndSubmitGhg: ${err.message}`);
    res.status(err.status || 500).json({ success: false, message: err.message, details: err.body });
  }
};

/**
 * DELETE /api/parity/ghg-statements/:statementId
 *
 * Isometric Certify OpenAPI exposes GET (+ POST create/submit) for
 * /ghg_statements/{id} — there is no DELETE method. Calling DELETE returns 405.
 * Draft GHG entries can still be deleted via DELETE /ghg_entries/{id}.
 */
export const deleteGhgStatement = async (req, res) => {
  const { statementId } = req.params;
  if (!statementId) {
    return res.status(400).json({ success: false, message: 'statementId required' });
  }
  logger.warn(
    `deleteGhgStatement ${statementId}: Isometric has no DELETE /ghg_statements/{id} endpoint`,
  );
  return res.status(501).json({
    success: false,
    status: 501,
    message:
      'Isometric Certify does not support deleting GHG statements via API (DELETE /ghg_statements/{id} is not available). ' +
      'Delete draft GHG entries from Monitoring instead, or ask Isometric support to remove a statement.',
    statementId,
  });
};

// Backwards-compatible default export so any callers that imported the default
// object and used .generateReport / .generateAndSubmit keep working.
export default {
  generateGhgReport,
  generateAndSubmitGhg,
  generateReport: generateGhgReport,
  generateAndSubmit: generateAndSubmitGhg,
  deleteGhgStatement,
};
