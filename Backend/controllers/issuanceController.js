/**
 * Issuance / Retirement / Transfer Controller - Phase 9
 *
 * Registry endpoints routed through isometricProvider (mock or real).
 */

import { isometricProvider } from '../service/isometric/isometricProviderRegistry.js';
import isometricCertifyService from '../service/isometricCertifyService.js';
import logger from '../logger.js';

const resolveTenant = (req) =>
  req.tenantId || req.user?.tenantId || req.user?.tenant_id || req.body?.tenantId || req.query?.tenantId || 'default';

const ensureCreds = async (req) => {
  if (isometricProvider.isMock) return;
  const tenantId = resolveTenant(req);
  const env = req.query?.environment || req.body?.environment || 'sandbox';
  try { await isometricCertifyService.resolveAndApplyCredentials(tenantId, env); } catch {}
};

export const createTransfer = async (req, res) => {
  try {
    await ensureCreds(req);
    const result = await isometricProvider.createTransfer(req.body || {});
    res.json({ success: true, transfer: result });
  } catch (err) {
    logger.error(`createTransfer: ${err.message}`);
    res.status(err.status || 500).json({ success: false, message: err.message, detail: err.body });
  }
};

export const getTransfer = async (req, res) => {
  try {
    await ensureCreds(req);
    const result = await isometricProvider.getTransfer(req.params.id);
    res.json({ success: true, transfer: result });
  } catch (err) {
    logger.error(`getTransfer: ${err.message}`);
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

export const getTransferCreditBatches = async (req, res) => {
  try {
    await ensureCreds(req);
    const result = await isometricProvider.getTransferCreditBatches(req.params.id);
    res.json({ success: true, ...result });
  } catch (err) {
    logger.error(`getTransferCreditBatches: ${err.message}`);
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

export const retireFromOldest = async (req, res) => {
  try {
    await ensureCreds(req);
    const result = await isometricProvider.createRetirementFromOldest(req.body || {});
    res.json({ success: true, retirement: result });
  } catch (err) {
    logger.error(`retireFromOldest: ${err.message}`);
    res.status(err.status || 500).json({ success: false, message: err.message, detail: err.body });
  }
};

export const getDeliveryCreditBatches = async (req, res) => {
  try {
    await ensureCreds(req);
    const result = await isometricProvider.getDeliveryCreditBatches(req.params.id);
    res.json({ success: true, ...result });
  } catch (err) {
    logger.error(`getDeliveryCreditBatches: ${err.message}`);
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

export const getRetirementCreditBatches = async (req, res) => {
  try {
    await ensureCreds(req);
    const result = await isometricProvider.getRetirementCreditBatches(req.params.id);
    res.json({ success: true, ...result });
  } catch (err) {
    logger.error(`getRetirementCreditBatches: ${err.message}`);
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

export default {
  createTransfer,
  getTransfer,
  getTransferCreditBatches,
  retireFromOldest,
  getDeliveryCreditBatches,
  getRetirementCreditBatches,
};
