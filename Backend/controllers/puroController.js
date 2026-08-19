/**
 * Puro dMRV Connect controller — thin HTTP wrappers around puroService.
 */

import puroService from '../service/puroService.js';
import logger from '../logger.js';
import { query as dbQuery } from '../config/dbConnection.js';

const DEFAULT_TENANT_UUID = '00000000-0000-0000-0000-000000000000';

const resolveTenantId = (req, explicitTenantId = null) => {
  const fromAuth = req.tenantId || req.user?.tenantId || req.user?.tenant_id;
  const candidate = explicitTenantId || fromAuth || req.body?.tenantId || req.params?.tenantId;
  if (candidate && candidate !== 'default' && candidate !== 'null' && candidate !== 'undefined') {
    return candidate;
  }
  return DEFAULT_TENANT_UUID;
};

const logAudit = async (req, action, entityType, entityId, details = {}) => {
  try {
    const tenantId = resolveTenantId(req);
    const userId = req.user?.sub || req.user?.userId || req.user?.email || 'unknown';
    const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '';
    await dbQuery(
      `INSERT INTO audit_logs (tenant_id, user_id, action, entity_type, entity_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [tenantId, userId, action, entityType, entityId, JSON.stringify(details), ip],
    );
  } catch (err) {
    logger.warn(`Puro audit log failed: ${err.message}`);
  }
};

const sendError = (res, err, fallback = 'Puro request failed') => {
  const status = err.status || err.statusCode || 500;
  logger.error(`Puro error: ${err.message}`);
  return res.status(status).json({
    success: false,
    message: err.message || fallback,
    detail: err.body || undefined,
  });
};

// --------------------------------------------------------------------------
// Auth / credentials
// --------------------------------------------------------------------------

export const getStatus = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const live = String(req.query.live ?? 'true').toLowerCase() !== 'false';
    const data = await puroService.getStatus(tenantId, { live });
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

/**
 * Explicit "test connection" action — always hits the real Puro API and
 * reports the outcome as data (never a transport error) so the UI can render
 * the exact reason a connection is not live.
 */
export const testConnection = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.getStatus(tenantId, { live: true });
    await logAudit(req, 'puro.connection.test', 'puro_credentials', tenantId, {
      reason: data.reason,
      connected: data.connected,
      httpStatus: data.httpStatus,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err, 'Puro connection test failed');
  }
};

export const savePartnerSecret = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { partnerClientSecret } = req.body || {};
    const data = await puroService.savePartnerSecret(tenantId, partnerClientSecret);
    await logAudit(req, 'puro.credentials.partner_secret', 'puro_credentials', tenantId, {});
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const redeemAccessToken = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { authorizationCode } = req.body || {};
    const data = await puroService.redeemAccessToken(tenantId, authorizationCode);
    await logAudit(req, 'puro.credentials.redeem', 'puro_credentials', tenantId, {});
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const saveAccessToken = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { accessToken } = req.body || {};
    const data = await puroService.saveAccessToken(tenantId, accessToken);
    await logAudit(req, 'puro.credentials.access_token', 'puro_credentials', tenantId, {
      facilityCount: data.facilityCount,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

// --------------------------------------------------------------------------
// Facilities
// --------------------------------------------------------------------------

export const listFacilities = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listFacilities(tenantId);
    await logAudit(req, 'puro.facilities.list', 'puro_facility', null, { count: data.length });
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const getFacility = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.getFacility(tenantId, req.params.id);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

// --------------------------------------------------------------------------
// Monitoring periods
// --------------------------------------------------------------------------

export const listMonitoringPeriods = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listMonitoringPeriods(tenantId, req.query);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const getMonitoringPeriod = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.getMonitoringPeriod(tenantId, req.params.id);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const createMonitoringPeriod = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.createMonitoringPeriod(tenantId, req.body);
    await logAudit(req, 'puro.period.create', 'monitoring_period', data?.id, {});
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const updateMonitoringPeriod = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.updateMonitoringPeriod(tenantId, req.params.id, req.body);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const deleteMonitoringPeriod = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    await puroService.deleteMonitoringPeriod(tenantId, req.params.id);
    return res.json({ success: true });
  } catch (err) {
    return sendError(res, err);
  }
};

export const duplicateMonitoringPeriod = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.duplicateMonitoringPeriod(tenantId, req.params.id, req.body);
    await logAudit(req, 'puro.period.duplicate', 'monitoring_period', req.params.id, {});
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const ensurePeriodSetup = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const methodologyCode = req.body?.methodologyCode || req.query?.methodologyCode;
    const data = await puroService.ensurePeriodSetup(tenantId, req.params.id, methodologyCode);
    await logAudit(req, 'puro.period.ensure_setup', 'monitoring_period', req.params.id, {
      methodologyCode,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

// --------------------------------------------------------------------------
// Frameworks / documents / fields / models
// --------------------------------------------------------------------------

export const listFrameworks = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listFrameworks(tenantId, req.query);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const createFrameworkInstance = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.createFrameworkInstance(
      tenantId,
      req.params.periodId,
      req.body,
    );
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const listFrameworkInstances = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listFrameworkInstances(tenantId, req.query);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const listDocuments = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listDocuments(tenantId, req.query);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const createDocumentInstance = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.createDocumentInstance(tenantId, req.body);
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const listDocumentInstances = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listDocumentInstances(tenantId, req.query);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const createExpectedField = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.createExpectedField(tenantId, req.body);
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const listExpectedFields = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listExpectedFields(tenantId, req.query);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const listModelTemplates = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listModelTemplates(tenantId, req.query);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const createModel = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.createModel(tenantId, req.params.periodId, req.body);
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const listModels = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listModels(tenantId, req.params.periodId);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

// --------------------------------------------------------------------------
// Evidence
// --------------------------------------------------------------------------

export const createEvidenceRequest = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.createEvidenceRequest(tenantId, req.body);
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const listEvidenceRequests = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listEvidenceRequests(tenantId, req.query);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const getEvidenceRequest = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.getEvidenceRequest(tenantId, req.params.id);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const updateEvidenceRequest = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.updateEvidenceRequest(tenantId, req.params.id, req.body);
    await logAudit(req, 'puro.evidence_request.update', 'evidence_request', req.params.id, {
      status: req.body?.status,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const uploadEvidence = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'file is required' });
    }
    const data = await puroService.uploadEvidence(tenantId, req.params.id, req.file, {
      localDocId: req.body?.localDocId,
    });
    await logAudit(req, 'puro.evidence.upload', 'evidence_request', req.params.id, {});
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const createExpectedFieldValue = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.createExpectedFieldValue(
      tenantId,
      req.params.id,
      req.body,
      { localMeasurementId: req.body?.localMeasurementId },
    );
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const updateExpectedFieldValue = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.updateExpectedFieldValue(tenantId, req.params.id, req.body);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const listExpectedFieldValues = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listExpectedFieldValues(tenantId, req.query);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const createBatch = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.createBatch(tenantId, req.params.periodId);
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const listBatchItems = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listBatchItems(tenantId, req.params.id);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

// --------------------------------------------------------------------------
// Preflight + audit packages
// --------------------------------------------------------------------------

export const getReadiness = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.getReadiness(tenantId, {
      facilityId: req.query.facilityId || req.params.facilityId,
      monitoringPeriodId: req.query.monitoringPeriodId || req.query.periodId,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const createAuditPackage = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.createAuditPackage(tenantId, req.params.id, req.body);
    await logAudit(req, 'puro.audit_package.create', 'audit_package', data?.puro?.id, {
      facilityId: req.params.id,
    });
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const getAuditPackage = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.getAuditPackage(tenantId, req.params.id);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const listAuditPackages = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listAuditPackages(tenantId, req.query);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};

export const listLocalSubmissions = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const data = await puroService.listLocalSubmissions(tenantId, req.query.facilityId);
    return res.json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
};
