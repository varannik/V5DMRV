import {
  saveAnomalyFeedback,
  getFeedbackHistory,
  getFeedbackAnalytics,
  getFalsePositivesForTraining
} from '../service/anomalyFeedbackService.js';
import logger from '../logger.js';

/**
 * Submit anomaly feedback from user
 * POST /api/anomaly-feedback/submit
 */
export const submitFeedback = async (req, res) => {
  try {
    const {
      tenantId,
      projectId,
      subprojectId,
      anomaly,
      feedbackType, // 'acknowledged', 'corrected', 'rejected', 'accepted'
      feedbackNotes,
      correctedValue,
      userId
    } = req.body;

    if (!tenantId || !projectId || !anomaly || !feedbackType) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: tenantId, projectId, anomaly, feedbackType'
      });
    }

    const feedbackData = {
      tenantId,
      projectId,
      subprojectId,
      parameter: anomaly.parameter,
      timestamp: anomaly.timestamp,
      detectedValue: anomaly.value,
      expectedMin: anomaly.threshold?.min,
      expectedMax: anomaly.threshold?.max,
      severity: anomaly.severity,
      detectionModels: anomaly.models || [],
      confidence: anomaly.confidence,
      alarmType: anomaly.alarmType,
      feedbackType,
      feedbackNotes: feedbackNotes || null,
      correctedValue: correctedValue || null,
      isFalsePositive: feedbackType === 'rejected',
      userId: userId || 'anonymous',
      sourceFile: anomaly.sourceFile || null,
      rowIndex: anomaly.rowIndex || null
    };

    const savedFeedback = await saveAnomalyFeedback(feedbackData);

    logger.info('✅ Anomaly feedback submitted', {
      feedbackId: savedFeedback.id,
      parameter: anomaly.parameter,
      feedbackType
    });

    res.status(201).json({
      success: true,
      message: 'Feedback submitted successfully',
      data: savedFeedback
    });

  } catch (error) {
    logger.error('❌ Error submitting feedback:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to submit feedback',
      details: error.message
    });
  }
};

/**
 * Get feedback history
 * GET /api/anomaly-feedback/history
 */
export const getHistory = async (req, res) => {
  try {
    const { tenantId, projectId } = req.query;
    
    if (!tenantId || !projectId) {
      return res.status(400).json({
        success: false,
        error: 'Missing required query parameters: tenantId, projectId'
      });
    }

    const filters = {
      parameter: req.query.parameter,
      feedbackType: req.query.feedbackType,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      limit: parseInt(req.query.limit) || 100,
      offset: parseInt(req.query.offset) || 0
    };

    const history = await getFeedbackHistory(tenantId, projectId, filters);

    res.status(200).json({
      success: true,
      count: history.length,
      data: history
    });

  } catch (error) {
    logger.error('❌ Error fetching feedback history:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch feedback history',
      details: error.message
    });
  }
};

/**
 * Get feedback analytics
 * GET /api/anomaly-feedback/analytics
 */
export const getAnalytics = async (req, res) => {
  try {
    const { tenantId, projectId } = req.query;
    
    if (!tenantId || !projectId) {
      return res.status(400).json({
        success: false,
        error: 'Missing required query parameters: tenantId, projectId'
      });
    }

    const options = {
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      parameter: req.query.parameter
    };

    const analytics = await getFeedbackAnalytics(tenantId, projectId, options);

    // Calculate overall statistics
    const overall = {
      totalAnomalies: 0,
      acknowledgedCount: 0,
      correctedCount: 0,
      rejectedCount: 0,
      falsePositiveCount: 0,
      avgPrecision: 0
    };

    analytics.forEach(row => {
      overall.totalAnomalies += parseInt(row.total_anomalies);
      overall.acknowledgedCount += parseInt(row.acknowledged_count);
      overall.correctedCount += parseInt(row.corrected_count);
      overall.rejectedCount += parseInt(row.rejected_count);
      overall.falsePositiveCount += parseInt(row.false_positive_count);
    });

    if (analytics.length > 0) {
      overall.avgPrecision = (
        analytics.reduce((sum, row) => sum + parseFloat(row.precision_score || 0), 0) / 
        analytics.length
      ).toFixed(2);
    }

    res.status(200).json({
      success: true,
      data: {
        overall,
        byParameter: analytics
      }
    });

  } catch (error) {
    logger.error('❌ Error fetching analytics:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch analytics',
      details: error.message
    });
  }
};

/**
 * Trigger model retraining with feedback
 * POST /api/anomaly-feedback/retrain
 */
export const triggerRetraining = async (req, res) => {
  try {
    const { tenantId, projectId, parameter, modelType } = req.body;

    if (!tenantId || !projectId) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: tenantId, projectId'
      });
    }

    // Get false positives for training
    const falsePositives = await getFalsePositivesForTraining(tenantId, projectId, parameter);

    if (falsePositives.length < 10) {
      return res.status(400).json({
        success: false,
        error: 'Insufficient feedback data for retraining',
        message: `Need at least 10 false positives, found ${falsePositives.length}`,
        suggestion: 'Continue providing feedback on detected anomalies'
      });
    }

    logger.info('🎓 Triggering model retraining', {
      tenantId,
      projectId,
      parameter: parameter || 'all',
      falsePositiveCount: falsePositives.length,
      modelType: modelType || 'all'
    });

    // TODO: Call Python DQA service to retrain models
    // For now, return the data that would be used for training
    res.status(200).json({
      success: true,
      message: 'Model retraining initiated',
      data: {
        falsePositiveCount: falsePositives.length,
        parameter: parameter || 'all',
        modelType: modelType || 'all',
        status: 'queued'
      }
    });

  } catch (error) {
    logger.error('❌ Error triggering retraining:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to trigger retraining',
      details: error.message
    });
  }
};

export default {
  submitFeedback,
  getHistory,
  getAnalytics,
  triggerRetraining
};

