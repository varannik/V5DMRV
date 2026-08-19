import pool from '../config/db.js';
import logger from '../logger.js';

/**
 * Save anomaly feedback from user
 * @param {Object} feedbackData - Anomaly feedback data
 * @returns {Promise<Object>} Saved feedback record
 */
export const saveAnomalyFeedback = async (feedbackData) => {
  const client = await pool.connect();
  try {
    const {
      tenantId,
      projectId,
      subprojectId,
      parameter,
      timestamp,
      detectedValue,
      expectedMin,
      expectedMax,
      severity,
      detectionModels,
      confidence,
      alarmType,
      feedbackType,
      feedbackNotes,
      correctedValue,
      isFalsePositive,
      userId,
      sourceFile,
      rowIndex
    } = feedbackData;

    const query = `
      INSERT INTO anomaly_feedback (
        tenant_id, project_id, subproject_id,
        parameter, timestamp, detected_value, expected_min, expected_max, severity,
        detection_models, confidence, alarm_type,
        feedback_type, feedback_notes, corrected_value, is_false_positive,
        user_id, source_file, row_index
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
      RETURNING *
    `;

    const values = [
      tenantId, projectId, subprojectId,
      parameter, timestamp, detectedValue, expectedMin, expectedMax, severity,
      detectionModels, confidence, alarmType,
      feedbackType, feedbackNotes, correctedValue, isFalsePositive,
      userId, sourceFile, rowIndex
    ];

    const result = await client.query(query, values);
    
    logger.info('💾 Anomaly feedback saved', {
      feedbackId: result.rows[0].id,
      parameter,
      feedbackType,
      isFalsePositive
    });

    return result.rows[0];
  } catch (error) {
    logger.error('❌ Failed to save anomaly feedback:', error.message);
    throw error;
  } finally {
    client.release();
  }
};

/**
 * Get feedback history for a project
 * @param {String} tenantId 
 * @param {String} projectId 
 * @param {Object} filters - Optional filters (parameter, feedbackType, startDate, endDate)
 * @returns {Promise<Array>} Feedback history
 */
export const getFeedbackHistory = async (tenantId, projectId, filters = {}) => {
  const client = await pool.connect();
  try {
    const { parameter, feedbackType, startDate, endDate, limit = 100, offset = 0 } = filters;

    let query = `
      SELECT 
        id, tenant_id, project_id, subproject_id,
        parameter, timestamp, detected_value, expected_min, expected_max, severity,
        detection_models, confidence, alarm_type,
        feedback_type, feedback_notes, corrected_value, is_false_positive,
        user_id, feedback_timestamp, source_file, row_index,
        used_for_training, training_timestamp, model_version,
        created_at, updated_at
      FROM anomaly_feedback
      WHERE tenant_id = $1 AND project_id = $2
    `;

    const values = [tenantId, projectId];
    let paramIndex = 3;

    if (parameter) {
      query += ` AND parameter = $${paramIndex}`;
      values.push(parameter);
      paramIndex++;
    }

    if (feedbackType) {
      query += ` AND feedback_type = $${paramIndex}`;
      values.push(feedbackType);
      paramIndex++;
    }

    if (startDate) {
      query += ` AND timestamp >= $${paramIndex}`;
      values.push(startDate);
      paramIndex++;
    }

    if (endDate) {
      query += ` AND timestamp <= $${paramIndex}`;
      values.push(endDate);
      paramIndex++;
    }

    query += ` ORDER BY feedback_timestamp DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    values.push(limit, offset);

    const result = await client.query(query, values);

    logger.info('📊 Fetched feedback history', {
      count: result.rows.length,
      tenantId,
      projectId
    });

    return result.rows;
  } catch (error) {
    logger.error('❌ Failed to fetch feedback history:', error.message);
    throw error;
  } finally {
    client.release();
  }
};

/**
 * Get feedback analytics and statistics
 * @param {String} tenantId 
 * @param {String} projectId 
 * @param {Object} options - Date range and parameters
 * @returns {Promise<Object>} Analytics data
 */
export const getFeedbackAnalytics = async (tenantId, projectId, options = {}) => {
  const client = await pool.connect();
  try {
    const { startDate, endDate, parameter } = options;

    let query = `
      SELECT 
        parameter,
        COUNT(*) as total_anomalies,
        COUNT(*) FILTER (WHERE feedback_type = 'acknowledged') as acknowledged_count,
        COUNT(*) FILTER (WHERE feedback_type = 'corrected') as corrected_count,
        COUNT(*) FILTER (WHERE feedback_type = 'rejected') as rejected_count,
        COUNT(*) FILTER (WHERE is_false_positive = true) as false_positive_count,
        AVG(confidence) as avg_confidence,
        ROUND(
          (COUNT(*) FILTER (WHERE is_false_positive = false)::decimal / 
          NULLIF(COUNT(*), 0)) * 100, 
          2
        ) as precision_score
      FROM anomaly_feedback
      WHERE tenant_id = $1 AND project_id = $2
    `;

    const values = [tenantId, projectId];
    let paramIndex = 3;

    if (startDate) {
      query += ` AND timestamp >= $${paramIndex}`;
      values.push(startDate);
      paramIndex++;
    }

    if (endDate) {
      query += ` AND timestamp <= $${paramIndex}`;
      values.push(endDate);
      paramIndex++;
    }

    if (parameter) {
      query += ` AND parameter = $${paramIndex}`;
      values.push(parameter);
      paramIndex++;
    }

    query += ` GROUP BY parameter`;

    const result = await client.query(query, values);

    logger.info('📈 Fetched feedback analytics', {
      parameterCount: result.rows.length,
      tenantId,
      projectId
    });

    return result.rows;
  } catch (error) {
    logger.error('❌ Failed to fetch feedback analytics:', error.message);
    throw error;
  } finally {
    client.release();
  }
};

/**
 * Get false positives for model retraining
 * @param {String} tenantId 
 * @param {String} projectId 
 * @param {String} parameter - Optional specific parameter
 * @returns {Promise<Array>} False positive feedback data
 */
export const getFalsePositivesForTraining = async (tenantId, projectId, parameter = null) => {
  const client = await pool.connect();
  try {
    let query = `
      SELECT 
        parameter, timestamp, detected_value, 
        detection_models, confidence, alarm_type,
        feedback_notes, corrected_value
      FROM anomaly_feedback
      WHERE tenant_id = $1 
        AND project_id = $2 
        AND is_false_positive = true
        AND used_for_training = false
    `;

    const values = [tenantId, projectId];

    if (parameter) {
      query += ` AND parameter = $3`;
      values.push(parameter);
    }

    query += ` ORDER BY timestamp DESC LIMIT 1000`;

    const result = await client.query(query, values);

    logger.info('🎓 Fetched false positives for training', {
      count: result.rows.length,
      parameter: parameter || 'all'
    });

    return result.rows;
  } catch (error) {
    logger.error('❌ Failed to fetch false positives:', error.message);
    throw error;
  } finally {
    client.release();
  }
};

/**
 * Mark feedback as used for training
 * @param {Array<Number>} feedbackIds - Array of feedback IDs
 * @param {String} modelVersion - Model version used
 * @returns {Promise<Number>} Count of updated records
 */
export const markFeedbackAsUsedForTraining = async (feedbackIds, modelVersion) => {
  const client = await pool.connect();
  try {
    const query = `
      UPDATE anomaly_feedback
      SET used_for_training = true,
          training_timestamp = CURRENT_TIMESTAMP,
          model_version = $1
      WHERE id = ANY($2)
    `;

    const result = await client.query(query, [modelVersion, feedbackIds]);

    logger.info('✅ Marked feedback as used for training', {
      count: result.rowCount,
      modelVersion
    });

    return result.rowCount;
  } catch (error) {
    logger.error('❌ Failed to mark feedback as used:', error.message);
    throw error;
  } finally {
    client.release();
  }
};

/**
 * Log ML model training session
 * @param {Object} trainingLog - Training session data
 * @returns {Promise<Object>} Saved log record
 */
export const logModelTraining = async (trainingLog) => {
  const client = await pool.connect();
  try {
    const {
      modelName,
      modelVersion,
      trainingStartedAt,
      trainingCompletedAt,
      trainingStatus,
      feedbackCount,
      falsePositiveCount,
      truePositiveCount,
      accuracyBefore,
      accuracyAfter,
      improvementPercentage,
      trainingParameters,
      errorMessage
    } = trainingLog;

    const query = `
      INSERT INTO ml_model_training_log (
        model_name, model_version,
        training_started_at, training_completed_at, training_status,
        feedback_count, false_positive_count, true_positive_count,
        accuracy_before, accuracy_after, improvement_percentage,
        training_parameters, error_message
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING *
    `;

    const values = [
      modelName, modelVersion,
      trainingStartedAt, trainingCompletedAt, trainingStatus,
      feedbackCount, falsePositiveCount, truePositiveCount,
      accuracyBefore, accuracyAfter, improvementPercentage,
      JSON.stringify(trainingParameters), errorMessage
    ];

    const result = await client.query(query, values);

    logger.info('📝 Model training logged', {
      modelName,
      modelVersion,
      status: trainingStatus
    });

    return result.rows[0];
  } catch (error) {
    logger.error('❌ Failed to log model training:', error.message);
    throw error;
  } finally {
    client.release();
  }
};

export default {
  saveAnomalyFeedback,
  getFeedbackHistory,
  getFeedbackAnalytics,
  getFalsePositivesForTraining,
  markFeedbackAsUsedForTraining,
  logModelTraining
};

