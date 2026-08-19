import express from 'express';
import {
  submitFeedback,
  getHistory,
  getAnalytics,
  triggerRetraining
} from '../controllers/anomalyFeedbackController.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

// Anomaly feedback writes are tenant-scoped and must be authenticated.
router.use(authMiddleware);

/**
 * @route   POST /api/anomaly-feedback/submit
 * @desc    Submit user feedback on an anomaly
 * @access  Private
 */
router.post('/submit', submitFeedback);

/**
 * @route   GET /api/anomaly-feedback/history
 * @desc    Get feedback history for a project
 * @access  Private
 * @query   tenantId, projectId, parameter?, feedbackType?, startDate?, endDate?, limit?, offset?
 */
router.get('/history', getHistory);

/**
 * @route   GET /api/anomaly-feedback/analytics
 * @desc    Get feedback analytics and model performance metrics
 * @access  Private
 * @query   tenantId, projectId, parameter?, startDate?, endDate?
 */
router.get('/analytics', getAnalytics);

/**
 * @route   POST /api/anomaly-feedback/retrain
 * @desc    Trigger ML model retraining with feedback data
 * @access  Private
 */
router.post('/retrain', triggerRetraining);

export default router;

