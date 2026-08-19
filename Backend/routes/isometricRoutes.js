/**
 * Isometric API Routes
 * 
 * Exposes endpoints for the frontend to interact with Isometric's
 * Certify API (dMRV submission) and Registry API (credit management).
 */

import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import creditRoleGuard from '../middleware/creditRoleGuard.js';
import {
  validateDelivery,
  validateTransfer,
  validateRetirement,
  validateStripeCheckout,
} from '../middleware/creditValidation.js';
import {
  testConnection,
  getConnectionStatus,
  getRegistryProjects,
  getRegistryProject,
  getRegistryProjectDocuments,
  getCurrentSupplier,
  getSupplierProjects,
  getIssuances,
  getIssuance,
  getIssuanceCreditBatches,
  getCreditBalance,
  getCreditBatches,
  getOrders,
  getDeliveries,
  createDelivery,
  getRetirements,
  createRetirement,
  getTransferees,
  getBeneficiaries,
  getTransfers,
  getRegistryTransfer,
  getRegistryTransferCreditBatches,
  getCreditBatchById,
  getRegistryDeliveryCreditBatches,
  getRegistryRetirementCreditBatches,
  createRegistryTransfer,
  getStripeConfig,
  createStripeCheckout,
  getCertifySources,
  createCertifySource,
  deleteCertifySource,
  getCertifyDatapoints,
  createCertifyDatapoint,
  updateCertifyDatapoint,
  deleteCertifyDatapoint,
  getComponentBlueprints,
  getComponentBlueprint,
  getCertifyComponents,
  getCertifyComponent,
  createCertifyComponent,
  updateCertifyComponent,
  deleteCertifyComponent,
  getRemovalTemplates,
  getRemovalTemplateDetail,
  getCertifyRemovals,
  getCertifyRemoval,
  getCertifyRemovalCalculation,
  getCertifyRemovalComponentAttributions,
  createCertifyRemoval,
  deleteCertifyRemoval,
  updateRemovalComponents,
  getGhgStatements,
  getCertifyGhgStatement,
  createGhgStatement,
  submitGhgStatement,
  createGhgStatementComponent,
  getCertifyProjects,
  getCertifyProject,
  getStorageLocations,
  createStorageLocation,
  getMeasurementLocations,
  createMeasurementLocation,
  getSensors,
  createSensor,
  getMonitoringRequirements,
  createMonitoringSubmission,
  createDataUploadSubmission,
  getDataUploadSubmissions,
  getSourceUploadUrl,
  getFeedstockTypes,
  createFeedstockBatch,
  getIsometricDashboard,
  submitFullFlow,
  saveCredentials,
  mapProject,
  autoLinkPendingProject,
  manualLinkPendingProject,
  getProjectMappings,
  syncCreditBatches,
  syncProjectData,
  syncLCAToIsometric,
  deleteSyncedLCAEntry,
  getLCASyncStatus,
  pullLCATemplate,
  ensureProjectLcaInitialized,
  syncLCABidirectional,
  syncLCAInputs,
  listProjectEmissionBlueprints,
  pullExistingProjectEmissions,
  addProjectEmissionComponent,
  deleteProjectEmissionComponent,
  getUserState,
  saveUserState,
  getAuditLogs,
  getWebhookSubscriptions,
  createWebhookSubscription,
  deleteWebhookSubscription,
  testWebhook,
  getGeochemistrySamples,
  createGeochemistrySample,
  getAIPreCheck,
} from '../controllers/isometricController.js';

import isometricCertifyService from '../service/isometricCertifyService.js';

const router = express.Router();

// Auth first so req.tenantId is set, then overlay per-tenant DB credentials (if saved in UI).
router.use(authMiddleware);
router.use(async (req, _res, next) => {
  try {
    const tenantId = req.tenantId || req.user?.tenantId || req.user?.tenant_id || req.body?.tenantId;
    const environment = req.query?.environment || req.body?.environment || 'sandbox';
    if (tenantId) {
      await isometricCertifyService.resolveAndApplyCredentials(tenantId, environment);
    }
  } catch { /* non-fatal — fall back to ISOMETRIC_* env vars from ECS */ }
  next();
});

// ============================================================================
// Connection & Auth
// ============================================================================
router.post('/connect', testConnection);
router.get('/status', getConnectionStatus);
router.get('/dashboard',  getIsometricDashboard);

// ============================================================================
// Registry API - Projects
// ============================================================================
router.get('/registry/projects',  getRegistryProjects);
router.get('/registry/projects/:projectId',  getRegistryProject);
router.get('/registry/projects/:projectId/documents',  getRegistryProjectDocuments);

// ============================================================================
// Registry API - Supplier
// ============================================================================
router.get('/registry/supplier',  getCurrentSupplier);
router.get('/registry/supplier/projects',  getSupplierProjects);

// ============================================================================
// Registry API - Issuances
// ============================================================================
router.get('/registry/issuances',  getIssuances);
router.get('/registry/issuances/:issuanceId',  getIssuance);
router.get('/registry/issuances/:issuanceId/credit-batches',  getIssuanceCreditBatches);

// ============================================================================
// Registry API - Credits
// ============================================================================
router.get('/registry/credit-balance',  getCreditBalance);
router.get('/registry/credit-batches',  getCreditBatches);
router.get('/registry/credit-batches/:batchId',  getCreditBatchById);

// ============================================================================
// Registry API - Orders
// ============================================================================
router.get('/registry/orders',  getOrders);

// ============================================================================
// Registry API - Deliveries
// ============================================================================
router.get('/registry/deliveries',  getDeliveries);
router.post('/registry/deliveries',  creditRoleGuard, validateDelivery, createDelivery);
router.get('/registry/deliveries/:deliveryId/credit-batches',  getRegistryDeliveryCreditBatches);

// ============================================================================
// Registry API - Retirements
// ============================================================================
router.get('/registry/retirements',  getRetirements);
router.post('/registry/retirements',  creditRoleGuard, validateRetirement, createRetirement);
router.get('/registry/retirements/:retirementId/credit-batches',  getRegistryRetirementCreditBatches);

// ============================================================================
// Registry API - Transfers & reference data
// ============================================================================
router.get('/registry/transferees',  getTransferees);
router.get('/registry/beneficiaries',  getBeneficiaries);
router.get('/registry/transfers',  getTransfers);
router.get('/registry/transfers/:transferId',  getRegistryTransfer);
router.get('/registry/transfers/:transferId/credit-batches',  getRegistryTransferCreditBatches);
router.post('/registry/transfers',  creditRoleGuard, validateTransfer, createRegistryTransfer);

// ============================================================================
// Registry API - Stripe
// ============================================================================
router.get('/registry/stripe/config',  getStripeConfig);
router.post('/registry/stripe/checkout',  creditRoleGuard, validateStripeCheckout, createStripeCheckout);

// ============================================================================
// Certify API - Sources (moved below registry block)
// ============================================================================
router.get('/certify/sources',  getCertifySources);
router.post('/certify/sources',  createCertifySource);
router.delete('/certify/sources/:sourceId',  deleteCertifySource);
router.post('/certify/sources/:sourceId/upload-url',  getSourceUploadUrl);

// ============================================================================
// Certify API - Datapoints
// ============================================================================
router.get('/certify/datapoints',  getCertifyDatapoints);
router.post('/certify/datapoints',  createCertifyDatapoint);
router.patch('/certify/datapoints/:datapointId',  updateCertifyDatapoint);
router.delete('/certify/datapoints/:datapointId',  deleteCertifyDatapoint);

// ============================================================================
// Certify API - Component Blueprints
// ============================================================================
router.get('/certify/component-blueprints',  getComponentBlueprints);
router.get('/certify/component-blueprints/:key',  getComponentBlueprint);

// ============================================================================
// Certify API - Components
// ============================================================================
router.get('/certify/components',  getCertifyComponents);
router.get('/certify/components/:componentId',  getCertifyComponent);
router.post('/certify/components',  createCertifyComponent);
router.patch('/certify/components/:componentId',  updateCertifyComponent);
router.delete('/certify/components/:componentId',  deleteCertifyComponent);

// ============================================================================
// Certify API - Removal Templates
// ============================================================================
router.get('/certify/projects/:projectId/removal-templates',  getRemovalTemplates);
router.get('/certify/projects/:projectId/removal-templates/:templateId',  getRemovalTemplateDetail);

// ============================================================================
// Certify API - Removals
// ============================================================================
router.get('/certify/removals',  getCertifyRemovals);
router.get('/certify/removals/:removalId/calculation',  getCertifyRemovalCalculation);
router.get('/certify/removals/:removalId',  getCertifyRemoval);
router.get('/certify/removals/:removalId/component-attributions',  getCertifyRemovalComponentAttributions);
router.post('/certify/removals',  createCertifyRemoval);
router.delete('/certify/removals/:removalId',  deleteCertifyRemoval);
router.patch('/certify/removals/:removalId/components',  updateRemovalComponents);

// ============================================================================
// Certify API - GHG Statements
// ============================================================================
router.get('/certify/ghg-statements',  getGhgStatements);
router.get('/certify/ghg-statements/:statementId',  getCertifyGhgStatement);
router.post('/certify/ghg-statements',  createGhgStatement);
router.post('/certify/ghg-statements/:statementId/submit',  submitGhgStatement);

// ============================================================================
// Certify API - GHG Statement Components (create + auto-attribute)
// ============================================================================
router.post('/certify/ghg-statement-components',  createGhgStatementComponent);

// ============================================================================
// Certify API - Monitoring Requirements & Submissions
// ============================================================================
router.get('/certify/projects/:projectId/monitoring-requirements',  getMonitoringRequirements);
router.post('/certify/monitoring-submissions',  createMonitoringSubmission);

// ============================================================================
// Certify API - Data Upload Submissions
// ============================================================================
router.post('/certify/data-upload-submissions',  createDataUploadSubmission);
router.get('/certify/data-upload-submissions',  getDataUploadSubmissions);

// ============================================================================
// Certify API - Projects (Certify-side)
// ============================================================================
router.get('/certify/projects',  getCertifyProjects);
router.get('/certify/projects/:projectId/detail',  getCertifyProject);

// ============================================================================
// Certify API - Storage & Measurement Locations
// ============================================================================
router.get('/certify/projects/:projectId/storage-locations',  getStorageLocations);
router.post('/certify/projects/:projectId/storage-locations',  createStorageLocation);
router.get('/certify/projects/:projectId/measurement-locations',  getMeasurementLocations);
router.post('/certify/projects/:projectId/measurement-locations',  createMeasurementLocation);

// ============================================================================
// Certify API - Sensors
// ============================================================================
router.get('/certify/sensors',  getSensors);
router.post('/certify/sensors',  createSensor);

// ============================================================================
// Certify API - Feedstock
// ============================================================================
router.get('/certify/feedstock-types',  getFeedstockTypes);
router.post('/certify/feedstock-batches',  createFeedstockBatch);

// ============================================================================
// Full Certify Submission Flow
// ============================================================================
router.post('/certify/submit-flow',  submitFullFlow);

// ============================================================================
// Credential Management
// ============================================================================
router.post('/credentials/save',  saveCredentials);

// ============================================================================
// Project Mapping
// ============================================================================
router.post('/projects/map',  mapProject);
router.post('/projects/:localId/auto-link',  autoLinkPendingProject);
router.post('/projects/:localId/manual-link',  manualLinkPendingProject);
router.get('/projects/mappings/:tenantId',  getProjectMappings);

// ============================================================================
// Credit Sync
// ============================================================================
router.post('/registry/sync-credits',  syncCreditBatches);

// ============================================================================
// LCA → Isometric Sync
// ============================================================================
router.post('/sync/lca',  syncLCAToIsometric);
router.delete('/sync/lca',  deleteSyncedLCAEntry);
router.get('/sync/lca-status',  getLCASyncStatus);

// ============================================================================
// LCA Template Pull & Bidirectional Sync
// ============================================================================
router.get('/lca/template/:projectId',  pullLCATemplate);
router.post('/lca/ensure-initialized',  ensureProjectLcaInitialized);
router.post('/lca/sync',  syncLCABidirectional);
router.post('/lca/sync-inputs',  syncLCAInputs);

// ============================================================================
// Project Emissions (Certify "Project Emissions" tab)
// ============================================================================
router.get('/project-emissions/blueprints',  listProjectEmissionBlueprints);
router.get('/project-emissions/existing/:projectId',  pullExistingProjectEmissions);
router.post('/project-emissions/add-component',  addProjectEmissionComponent);
router.delete('/project-emissions/component/:componentId',  deleteProjectEmissionComponent);

// ============================================================================
// Unified Project Sync
// ============================================================================
router.post('/sync/project',  syncProjectData);

// ============================================================================
// User State Persistence
// ============================================================================
router.get('/state',  getUserState);
router.post('/state',  saveUserState);

// ============================================================================
// Audit Logs
// ============================================================================
router.get('/audit-logs',  getAuditLogs);

// ============================================================================
// Webhook Subscriptions
// ============================================================================
router.get('/webhooks',  getWebhookSubscriptions);
router.post('/webhooks',  createWebhookSubscription);
router.delete('/webhooks/:id',  deleteWebhookSubscription);
router.post('/webhooks/:id/test',  testWebhook);

// ============================================================================
// Geochemistry Samples
// ============================================================================
router.get('/geochemistry',  getGeochemistrySamples);
router.post('/geochemistry',  createGeochemistrySample);

// ============================================================================
// AI Verification Pre-Check
// ============================================================================
router.post('/ai-precheck',  getAIPreCheck);

export default router;
