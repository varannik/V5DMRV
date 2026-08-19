/**
 * DQA Routes
 * API endpoints for ML-based anomaly detection
 */

import express from 'express';
import { detectAnomalies, checkHealth, getStatistics, getCacheStats, clearCache } from '../controllers/dqaController.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

// Tenant-scoped anomaly detection: enforce auth on every route.
router.use(authMiddleware);

/**
 * @route   POST /api/dqa/detect-anomalies
 * @desc    Run anomaly detection using 3 ML models (with caching)
 * @access  Private
 * @body    { tenantId, projectId, subprojectId, csvData }
 */
router.post('/detect-anomalies', detectAnomalies);

/**
 * @route   GET /api/dqa/health
 * @desc    Check if DQA service is healthy
 * @access  Private
 */
router.get('/health', checkHealth);

/**
 * @route   GET /api/dqa/statistics
 * @desc    Get DQA service statistics
 * @access  Private
 */
router.get('/statistics', getStatistics);

/**
 * @route   GET /api/dqa/cache/stats
 * @desc    Get cache statistics
 * @access  Private
 */
router.get('/cache/stats', getCacheStats);

/**
 * @route   DELETE /api/dqa/cache/clear
 * @desc    Clear the DQA cache
 * @access  Private
 */
router.delete('/cache/clear', clearCache);

export default router;

