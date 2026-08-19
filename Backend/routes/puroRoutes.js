/**
 * Puro.earth dMRV Connect routes — mounted at /api/puro
 */

import express from 'express';
import multer from 'multer';
import authMiddleware from '../middleware/authMiddleware.js';
import puroService from '../service/puroService.js';
import * as ctrl from '../controllers/puroController.js';

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

router.use(authMiddleware);

router.use(async (req, _res, next) => {
  try {
    const tenantId =
      req.tenantId || req.user?.tenantId || req.user?.tenant_id || req.body?.tenantId;
    if (tenantId && tenantId !== 'default') {
      await puroService.resolveAndApplyCredentials(tenantId);
    }
  } catch {
    /* non-fatal */
  }
  next();
});

/** Diagnostics stay reachable when the flag is off so the UI can explain why. */
const ALWAYS_ALLOWED = new Set(['/status', '/connection/test']);

/** Block all routes when feature flag off (status still allowed for UI). */
const requireEnabled = (req, res, next) => {
  if (ALWAYS_ALLOWED.has(req.path)) return next();
  if (!puroService.isIntegrationEnabled()) {
    return res.status(503).json({
      success: false,
      message: 'Puro integration is disabled (ENABLE_PURO_INTEGRATION≠true)',
    });
  }
  return next();
};

router.use(requireEnabled);

// Auth / credentials
router.get('/status', ctrl.getStatus);
router.get('/connection/test', ctrl.testConnection);
router.post('/connection/test', ctrl.testConnection);
router.post('/credentials/partner-secret', ctrl.savePartnerSecret);
router.post('/credentials/redeem', ctrl.redeemAccessToken);
router.post('/credentials/access-token', ctrl.saveAccessToken);

// Facilities
router.get('/facilities', ctrl.listFacilities);
router.get('/facilities/:id', ctrl.getFacility);
router.post('/facilities/:id/audit-packages', ctrl.createAuditPackage);

// Monitoring periods
router.get('/monitoring-periods', ctrl.listMonitoringPeriods);
router.post('/monitoring-periods', ctrl.createMonitoringPeriod);
router.get('/monitoring-periods/:id', ctrl.getMonitoringPeriod);
router.patch('/monitoring-periods/:id', ctrl.updateMonitoringPeriod);
router.delete('/monitoring-periods/:id', ctrl.deleteMonitoringPeriod);
router.post('/monitoring-periods/:id/duplicate', ctrl.duplicateMonitoringPeriod);
router.post('/monitoring-periods/:id/ensure-setup', ctrl.ensurePeriodSetup);
router.post('/monitoring-periods/:periodId/framework-instances', ctrl.createFrameworkInstance);
router.post('/monitoring-periods/:periodId/models', ctrl.createModel);
router.get('/monitoring-periods/:periodId/models', ctrl.listModels);
router.post('/monitoring-periods/:periodId/batches', ctrl.createBatch);

// Frameworks / documents / fields / models
router.get('/frameworks', ctrl.listFrameworks);
router.get('/framework-instances', ctrl.listFrameworkInstances);
router.get('/documents', ctrl.listDocuments);
router.post('/document-instances', ctrl.createDocumentInstance);
router.get('/document-instances', ctrl.listDocumentInstances);
router.post('/expected-fields', ctrl.createExpectedField);
router.get('/expected-fields', ctrl.listExpectedFields);
router.get('/model-templates', ctrl.listModelTemplates);

// Evidence
router.post('/evidence-requests', ctrl.createEvidenceRequest);
router.get('/evidence-requests', ctrl.listEvidenceRequests);
router.get('/evidence-requests/:id', ctrl.getEvidenceRequest);
router.patch('/evidence-requests/:id', ctrl.updateEvidenceRequest);
router.post('/evidence-requests/:id/evidence', upload.single('file'), ctrl.uploadEvidence);
router.post('/evidence-requests/:id/values', ctrl.createExpectedFieldValue);
router.get('/evidence-requests/:id/batch-items', ctrl.listBatchItems);
router.patch('/expected-field-values/:id', ctrl.updateExpectedFieldValue);
router.get('/expected-field-values', ctrl.listExpectedFieldValues);

// Preflight + submissions
router.get('/readiness', ctrl.getReadiness);
router.get('/audit-packages', ctrl.listAuditPackages);
router.get('/audit-packages/:id', ctrl.getAuditPackage);
router.get('/submissions', ctrl.listLocalSubmissions);

export default router;
