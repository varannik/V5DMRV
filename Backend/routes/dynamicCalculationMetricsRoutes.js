/**
 * Dynamic Calculation Metrics Routes
 * Routes for methodology-specific calculation steps
 */

import express from 'express';
import { getMethodologyMetrics, calculateMethodologyMetrics, getMethodologyConfig } from '../controllers/dynamicCalculationMetricsController.js';

const router = express.Router();

// GET /api/calculation-metrics/:methodologyCode/config
// Get complete calculation configuration for frontend diagnostics (BEFORE the generic route)
router.get('/:methodologyCode/config', getMethodologyConfig);

// GET /api/calculation-metrics/:methodologyCode
// Get calculation structure for a methodology
router.get('/:methodologyCode', getMethodologyMetrics);

// POST /api/calculation-metrics/:methodologyCode/calculate
// Calculate actual values for metrics
router.post('/:methodologyCode/calculate', calculateMethodologyMetrics);

export default router;

