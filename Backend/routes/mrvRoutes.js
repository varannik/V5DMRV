import express from 'express';
import multer from 'multer';
import authMiddleware from '../middleware/authMiddleware.js';
import {
  getPortfolio,
  getProjectOverview,
  getSubmitGate,
} from '../controllers/mrvController.js';
import {
  getPreflightConfig,
  postPreflightRun,
  getPreflightStatus,
  getPreflightLatest,
  postEnsureDatasentinelLink,
} from '../controllers/preflightController.js';
import {
  postBatchUpload,
  getBatchList,
  getBatchDetail,
  postPeriodPolicy,
  getBatchMappingContext,
  postBatchMapping,
  postBatchDqRun,
  getBatchDqRunStatus,
  getBatchViolationRows,
  getBatchAggregates,
  postBatchApply,
  postSyncEvidence,
  getEntryProvenance,
  deleteBatchHandler,
} from '../controllers/monitoringBatchController.js';

const router = express.Router();

const MAX_UPLOAD_BYTES = Number(process.env.MONITORING_MAX_UPLOAD_BYTES || 50 * 1024 * 1024);
const rawDataUpload = multer({ limits: { fileSize: MAX_UPLOAD_BYTES } });

router.get('/portfolio', authMiddleware, getPortfolio);
router.get('/projects/:projectId/overview', authMiddleware, getProjectOverview);
router.get('/projects/:projectId/submit-gate', authMiddleware, getSubmitGate);

// DataSentinel Pre-flight BFF
router.get('/preflight/health', authMiddleware, getPreflightConfig);
router.get('/projects/:projectId/preflight/config', authMiddleware, getPreflightConfig);
router.post('/projects/:projectId/preflight/run', authMiddleware, postPreflightRun);
router.get('/projects/:projectId/preflight/status/:runId', authMiddleware, getPreflightStatus);
router.get('/projects/:projectId/preflight/latest', authMiddleware, getPreflightLatest);
router.post(
  '/projects/:projectId/preflight/ensure-link',
  authMiddleware,
  postEnsureDatasentinelLink,
);

// Monitoring raw-data batches (per GHG entry)
router.post(
  '/projects/:projectId/monitoring/entries/:entryId/batches',
  authMiddleware,
  rawDataUpload.single('file'),
  postBatchUpload,
);
router.get(
  '/projects/:projectId/monitoring/entries/:entryId/batches',
  authMiddleware,
  getBatchList,
);
router.get('/projects/:projectId/monitoring/batches/:batchId', authMiddleware, getBatchDetail);
router.post(
  '/projects/:projectId/monitoring/batches/:batchId/period-policy',
  authMiddleware,
  postPeriodPolicy,
);
router.get(
  '/projects/:projectId/monitoring/batches/:batchId/mapping-context',
  authMiddleware,
  getBatchMappingContext,
);
router.post(
  '/projects/:projectId/monitoring/batches/:batchId/mapping',
  authMiddleware,
  postBatchMapping,
);
router.post(
  '/projects/:projectId/monitoring/batches/:batchId/dq-run',
  authMiddleware,
  postBatchDqRun,
);
router.get(
  '/projects/:projectId/monitoring/batches/:batchId/dq-run/:runId',
  authMiddleware,
  getBatchDqRunStatus,
);
router.get(
  '/projects/:projectId/monitoring/batches/:batchId/violations/:violationId/rows',
  authMiddleware,
  getBatchViolationRows,
);
router.get(
  '/projects/:projectId/monitoring/batches/:batchId/aggregates',
  authMiddleware,
  getBatchAggregates,
);
router.post(
  '/projects/:projectId/monitoring/batches/:batchId/apply',
  authMiddleware,
  postBatchApply,
);
router.post(
  '/projects/:projectId/monitoring/batches/:batchId/sync-evidence',
  authMiddleware,
  postSyncEvidence,
);
router.get(
  '/projects/:projectId/monitoring/entries/:entryId/provenance',
  authMiddleware,
  getEntryProvenance,
);
router.delete(
  '/projects/:projectId/monitoring/batches/:batchId',
  authMiddleware,
  deleteBatchHandler,
);

export default router;
