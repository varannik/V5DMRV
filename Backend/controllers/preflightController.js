/**
 * Certify Pre-flight BFF — DataSentinel Platform runs.
 */

import {
  startPreflightRun,
  getPreflightRun,
  getLatestPreflight,
  getPreflightHealth,
  ensureProjectLinked,
} from '../service/datasentinel/preflightService.js';
import { isDatasentinelEnabled } from '../service/datasentinel/datasentinelConfig.js';
import logger from '../logger.js';

const resolveTenantId = (req) =>
  req.tenantId ||
  req.user?.tenantId ||
  req.user?.tenant_id ||
  req.body?.tenantId ||
  req.query?.tenantId ||
  'default';

export const getPreflightConfig = async (req, res) => {
  try {
    const health = await getPreflightHealth();
    res.json({
      success: true,
      data: {
        enabled: health.enabled && health.configured && health.healthy,
        featureFlag: isDatasentinelEnabled(),
        ...health,
      },
    });
  } catch (err) {
    logger.error(`getPreflightConfig: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const postPreflightRun = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId } = req.params;
    const periodKey = String(req.body?.periodKey || req.body?.period || 'current');

    if (!projectId) {
      return res.status(400).json({ success: false, message: 'projectId required' });
    }

    const run = await startPreflightRun({
      tenantId,
      localProjectId: projectId,
      periodKey,
    });

    res.status(202).json({
      success: true,
      data: {
        runId: run.id,
        status: run.status || 'queued',
        periodKey: run.periodKey,
      },
    });
  } catch (err) {
    if (err.code === 'DATASENTINEL_DISABLED' || err.code === 'DATASENTINEL_NOT_CONFIGURED') {
      return res.status(503).json({
        success: false,
        code: err.code,
        message: err.message,
        fallback: 'heuristic',
      });
    }
    logger.error(`postPreflightRun: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getPreflightStatus = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId, runId } = req.params;
    if (!projectId || !runId) {
      return res.status(400).json({ success: false, message: 'projectId and runId required' });
    }

    const run = await getPreflightRun(tenantId, projectId, runId);
    if (!run) {
      return res.status(404).json({ success: false, message: 'Run not found' });
    }

    res.json({ success: true, data: run });
  } catch (err) {
    logger.error(`getPreflightStatus: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getPreflightLatest = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId } = req.params;
    const periodKey = req.query.periodKey || req.query.period || undefined;

    if (!projectId) {
      return res.status(400).json({ success: false, message: 'projectId required' });
    }

    const run = await getLatestPreflight({
      tenantId,
      localProjectId: projectId,
      periodKey: periodKey ? String(periodKey) : undefined,
    });

    res.json({ success: true, data: run });
  } catch (err) {
    logger.error(`getPreflightLatest: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

/** Admin/manual: ensure DQ project link + seed (idempotent). */
export const postEnsureDatasentinelLink = async (req, res) => {
  try {
    if (!isDatasentinelEnabled()) {
      return res.status(503).json({
        success: false,
        message: 'DataSentinel disabled',
        fallback: 'heuristic',
      });
    }
    const tenantId = resolveTenantId(req);
    const { projectId } = req.params;
    const dsProjectId = await ensureProjectLinked(tenantId, projectId);
    res.json({
      success: true,
      data: { datasentinelProjectId: dsProjectId, localProjectId: projectId },
    });
  } catch (err) {
    logger.error(`postEnsureDatasentinelLink: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};
