import express from 'express';
import visualizationController from '../controllers/visualizationController.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

router.get(
  '/visualization/:tenantId/:projectId/all-flow-metrics',authMiddleware,
  visualizationController.getAllFlowMetrics.bind(visualizationController)
);

router.get(
  '/visualization/:tenantId/:projectId/all-pressure-metrics',authMiddleware,
  visualizationController.getAllPressureMetrics.bind(visualizationController)
);

router.get(
  '/visualization/:tenantId/:projectId/record-statistics',
  authMiddleware,
  visualizationController.getRecordStatistics.bind(visualizationController)
);


export default router;