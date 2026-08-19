/**
 * Lifecycle Controller
 *
 * REST endpoints backing the unified Certify parity lifecycle.
 */

import lifecycleService from '../service/lifecycleService.js';
import logger from '../logger.js';

const resolveTenantId = (req) =>
  req.tenantId ||
  req.user?.tenantId ||
  req.user?.tenant_id ||
  req.body?.tenantId ||
  req.query?.tenantId ||
  req.params?.tenantId ||
  'default';

export const getLifecycle = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId } = req.params;
    if (!projectId) return res.status(400).json({ success: false, message: 'projectId is required' });
    const data = await lifecycleService.getLifecycle(tenantId, projectId);
    res.json({ success: true, ...data });
  } catch (err) {
    logger.error(`getLifecycle error: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const initializeLifecycle = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId } = req.params;
    const { registry, methodology } = req.body || {};
    const result = await lifecycleService.ensureLifecycleInitialized(tenantId, projectId, { registry, methodology });
    res.json({ success: true, ...result });
  } catch (err) {
    logger.error(`initializeLifecycle error: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const updateLifecycleTask = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId, stage, key } = req.params;
    const actor = req.user?.email || req.user?.sub || null;
    const { status, progressCurrent, blockedReason, evidence, deepLink } = req.body || {};
    const row = await lifecycleService.markTask({
      tenantId, projectId, stage, key,
      status: status || 'complete',
      progressCurrent,
      blockedReason,
      evidence,
      deepLink,
      actor,
    });
    res.json({ success: true, task: row });
  } catch (err) {
    logger.error(`updateLifecycleTask error: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const recomputeLifecycle = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId } = req.params;
    const result = await lifecycleService.computeStage(tenantId, projectId);
    res.json({ success: true, ...result });
  } catch (err) {
    logger.error(`recomputeLifecycle error: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const listLifecycleEvents = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId } = req.params;
    const limit = Number(req.query?.limit || 100);
    const events = await lifecycleService.listEvents(tenantId, projectId, { limit });
    res.json({ success: true, events });
  } catch (err) {
    logger.error(`listLifecycleEvents error: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export default {
  getLifecycle,
  initializeLifecycle,
  updateLifecycleTask,
  recomputeLifecycle,
  listLifecycleEvents,
};
