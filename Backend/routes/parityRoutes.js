/**
 * Certify Parity Routes
 *
 * Wires Phase 1-9 controllers behind a unified `/api/parity` prefix.
 * Kept separate from `isometricRoutes.js` so the Certify-parity layer can
 * evolve independently of the raw Isometric proxy layer.
 */

import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';

import lifecycleController from '../controllers/lifecycleController.js';
import feedstockController from '../controllers/feedstockController.js';
import projectDesignController from '../controllers/projectDesignController.js';
import vvbController from '../controllers/vvbController.js';
import issuesController from '../controllers/issuesController.js';
import complianceController from '../controllers/parityComplianceController.js';
import lifecycleStreamController from '../controllers/lifecycleStreamController.js';
import issuanceController from '../controllers/issuanceController.js';
import certifyWebhookController from '../controllers/certifyWebhookController.js';
import ghgReportController from '../controllers/ghgReportController.js';
import sandboxController from '../controllers/sandboxController.js';
import creditsMirrorController from '../controllers/creditsMirrorController.js';
import protocolCatalogController from '../controllers/protocolCatalogController.js';
import { createWithCertify } from '../controllers/projectController.js';

// Guard: refuse sandbox-flag and sandbox-advance writes in production unless
// ALLOW_SANDBOX_IN_PROD=true is explicitly set. Prevents accidental sandbox
// state leaking into live environments while leaving staging/dev free.
const sandboxProdGuard = (req, res, next) => {
  const env = (process.env.NODE_ENV || '').toLowerCase();
  const allowed = String(process.env.ALLOW_SANDBOX_IN_PROD || '').toLowerCase() === 'true';
  if (env === 'production' && !allowed) {
    return res.status(403).json({
      success: false,
      message: 'Sandbox routes are disabled in production. Set ALLOW_SANDBOX_IN_PROD=true to override.',
    });
  }
  next();
};

const router = express.Router();

// ----------------------------------------------------------------------------
// Protocol catalog — pathways, protocols, modules, countries used by the
// Isometric-mirrored "Create new project" wizard.
// ----------------------------------------------------------------------------
router.get('/protocol-catalog', authMiddleware, protocolCatalogController.getProtocolCatalog);

// ----------------------------------------------------------------------------
// Project create with Certify handoff — captures Isometric-shaped fields
// locally, returns a deep link + clipboard payload so the user can finish
// creation on Isometric Certify (which lacks a public POST projects today).
// ----------------------------------------------------------------------------
router.post('/projects/create-with-certify', authMiddleware, createWithCertify);

// ----------------------------------------------------------------------------
// Lifecycle (Phase 1)
// ----------------------------------------------------------------------------
router.get('/lifecycle/:projectId', authMiddleware, lifecycleController.getLifecycle);
router.post('/lifecycle/:projectId/initialize', authMiddleware, lifecycleController.initializeLifecycle);
router.post('/lifecycle/:projectId/recompute', authMiddleware, lifecycleController.recomputeLifecycle);
router.patch('/lifecycle/:projectId/tasks/:stage/:key', authMiddleware, lifecycleController.updateLifecycleTask);
router.get('/lifecycle/:projectId/events', authMiddleware, lifecycleController.listLifecycleEvents);

// SSE: ApplicationSettings-style realtime stream (Phase 7)
router.get('/lifecycle/:projectId/stream', lifecycleStreamController.streamLifecycle);

// ----------------------------------------------------------------------------
// Feedstock (Phase 2)
// ----------------------------------------------------------------------------
router.get('/feedstock/types', authMiddleware, feedstockController.getFeedstockTypes);
router.get('/feedstock/batches', authMiddleware, feedstockController.listFeedstockBatches);
router.post('/feedstock/batches', authMiddleware, feedstockController.createFeedstockBatch);
router.delete('/feedstock/batches/:id', authMiddleware, feedstockController.deleteFeedstockBatch);

// ----------------------------------------------------------------------------
// Project Design (Phase 3)
// ----------------------------------------------------------------------------
router.get('/project-design/template', authMiddleware, projectDesignController.getProjectDesignTemplate);
router.get('/project-design/:projectId', authMiddleware, projectDesignController.getProjectDesignAnswers);
router.get('/project-design/:projectId/export.csv', authMiddleware, projectDesignController.exportProjectDesignCSV);
router.put('/project-design/:projectId/answer', authMiddleware, projectDesignController.upsertProjectDesignAnswer);
router.post('/project-design/:projectId/bulk', authMiddleware, projectDesignController.bulkUpsertProjectDesignAnswers);
router.post('/project-design/:projectId/prefill', authMiddleware, projectDesignController.prefillProjectDesign);
router.post('/project-design/:projectId/approve/:questionKey', authMiddleware, projectDesignController.approveProjectDesignAnswer);
router.post('/project-design/:projectId/approve-all', authMiddleware, projectDesignController.approveAllProjectDesignAnswers);
router.post('/project-design/:projectId/request-changes/:questionKey', authMiddleware, projectDesignController.requestProjectDesignChanges);

// ----------------------------------------------------------------------------
// VVB (Phase 4)
// ----------------------------------------------------------------------------
router.get('/vvb/directory', authMiddleware, vvbController.listVVBDirectory);
router.get('/vvb/engagements', authMiddleware, vvbController.listEngagements);
router.post('/vvb/engagements', authMiddleware, vvbController.requestEngagement);
router.patch('/vvb/engagements/:id', authMiddleware, vvbController.updateEngagement);
router.post('/vvb/self-attest', authMiddleware, vvbController.selfAttestEngagement);
router.post('/vvb/engagements/:id/push-certify', authMiddleware, vvbController.pushEngagementToCertify);
router.get('/vvb/readiness', authMiddleware, vvbController.getVVBReadiness);

// ----------------------------------------------------------------------------
// Sandbox (admin-only lifecycle self-approval for test projects)
// ----------------------------------------------------------------------------
router.get('/sandbox/status', authMiddleware, sandboxController.getSandboxStatus);
router.post('/sandbox/mark', authMiddleware, sandboxProdGuard, sandboxController.markSandbox);
router.post('/sandbox/advance', authMiddleware, sandboxProdGuard, sandboxController.advanceStage);
router.post('/sandbox/queue-attribution', authMiddleware, sandboxProdGuard, sandboxController.queueAttribution);
router.get('/sandbox/pending-attributions', authMiddleware, sandboxController.listPendingAttributions);

// ----------------------------------------------------------------------------
// Credits / Issuance Mirror (read-only local mirror fed by issuance poller)
// ----------------------------------------------------------------------------
router.get('/credits/issuances', authMiddleware, creditsMirrorController.listMirroredIssuances);
router.get('/credits/batches', authMiddleware, creditsMirrorController.listMirroredBatches);
router.get('/lifecycle-timeline', authMiddleware, creditsMirrorController.getLifecycleTimeline);

// ----------------------------------------------------------------------------
// Issues (Phase 5)
// ----------------------------------------------------------------------------
router.get('/issues', authMiddleware, issuesController.listIssues);
router.post('/issues', authMiddleware, issuesController.createIssue);
router.post('/issues/:id/reply', authMiddleware, issuesController.replyToIssue);
router.post('/issues/:id/resolve', authMiddleware, issuesController.resolveIssue);

// ----------------------------------------------------------------------------
// Compliance (Phase 6)
// ----------------------------------------------------------------------------
router.post('/compliance/:projectId/evaluate', authMiddleware, complianceController.evaluateProjectCompliance);
router.get('/compliance/:projectId/latest', authMiddleware, complianceController.latestProjectReport);
router.get('/compliance/:projectId/history', authMiddleware, complianceController.listProjectReports);

// ----------------------------------------------------------------------------
// Issuance / Registry (Phase 9)
// ----------------------------------------------------------------------------
router.post('/registry/transfers', authMiddleware, issuanceController.createTransfer);
router.get('/registry/transfers/:id', authMiddleware, issuanceController.getTransfer);
router.get('/registry/transfers/:id/credit-batches', authMiddleware, issuanceController.getTransferCreditBatches);
router.post('/registry/retirements/from-oldest', authMiddleware, issuanceController.retireFromOldest);
router.get('/registry/deliveries/:id/credit-batches', authMiddleware, issuanceController.getDeliveryCreditBatches);
router.get('/registry/retirements/:id/credit-batches', authMiddleware, issuanceController.getRetirementCreditBatches);

// ----------------------------------------------------------------------------
// GHG Statement reports (Phase 8)
// ----------------------------------------------------------------------------
router.post('/ghg-statements/:statementId/report', authMiddleware, ghgReportController.generateReport);
router.post('/ghg-statements/:statementId/generate-and-submit', authMiddleware, ghgReportController.generateAndSubmit);
router.delete('/ghg-statements/:statementId', authMiddleware, ghgReportController.deleteGhgStatement);

// ----------------------------------------------------------------------------
// Webhooks (Phase 7) - inbound from Isometric, not gated by auth
// ----------------------------------------------------------------------------
router.post('/webhooks/certify', certifyWebhookController.handleCertifyWebhook);

export default router;
