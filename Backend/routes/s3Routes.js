import express from 'express';
import s3Controller from '../controllers/s3Controller.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

router.get(
  '/s3data/:tenantId/:projectId/fetch',
  authMiddleware,
  s3Controller.fetchAndSyncData.bind(s3Controller)
);

router.post(
  '/s3data/:tenantId/:projectId/update',
  authMiddleware,
  s3Controller.updateData.bind(s3Controller)
);

// 🧠 New route for fetching S3 data for dynamic calculation.
// Tenant-scoped read — enforce auth like the other s3data endpoints.
router.get(
  '/s3data/:projectId/calculation-data',
  authMiddleware,
  s3Controller.getCalculationData.bind(s3Controller)
);

export default router;