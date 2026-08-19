import { generateAIRecommendation, generateBatchRecommendations, getMethodologyDocumentRequirements } from '../service/aiRecommendationService.js';
import logger from '../logger.js';
import db from '../config/db.js';

/**
 * Get AI recommendation for a single validation error/warning
 * POST /api/ai/recommendation
 * Body: { severity, parameter, value, message }
 */
export const getAIRecommendation = async (req, res) => {
  try {
    const { severity, parameter, value, message } = req.body;

    if (!severity || !parameter || !message) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: severity, parameter, message'
      });
    }

    logger.info(`[AI Recommendation] Request for parameter: ${parameter}`);

    const recommendation = await generateAIRecommendation({
      severity,
      parameter,
      value,
      message
    });

    res.json({
      success: true,
      recommendation,
      parameter,
      severity
    });

  } catch (error) {
    logger.error('[AI Recommendation] Controller Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to generate AI recommendation',
      error: error.message
    });
  }
};

/**
 * Get AI recommendations for multiple validation errors/warnings
 * POST /api/ai/recommendations/batch
 * Body: { errors: [...], limit: 5 }
 */
export const getBatchAIRecommendations = async (req, res) => {
  try {
    const { errors, limit = 5 } = req.body;

    if (!errors || !Array.isArray(errors) || errors.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Missing or invalid errors array'
      });
    }

    logger.info(`[AI Recommendation Batch] Processing ${errors.length} errors, limit: ${limit}`);

    const recommendations = await generateBatchRecommendations(errors, limit);

    res.json({
      success: true,
      recommendations,
      total: recommendations.length
    });

  } catch (error) {
    logger.error('[AI Recommendation Batch] Controller Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to generate batch recommendations',
      error: error.message
    });
  }
};

/**
 * Get document requirements for a specific methodology
 * GET /api/ai/methodology-documents/:methodologyCode
 */
export const getMethodologyDocuments = async (req, res) => {
  try {
    const { methodologyCode } = req.params;

    if (!methodologyCode) {
      return res.status(400).json({
        success: false,
        message: 'Missing methodology code'
      });
    }

    logger.info(`[Methodology Documents] Request for: ${methodologyCode}`);

    const requirements = getMethodologyDocumentRequirements(methodologyCode);

    res.json({
      success: true,
      methodology_code: methodologyCode,
      requirements
    });

  } catch (error) {
    logger.error('[Methodology Documents] Controller Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch methodology documents',
      error: error.message
    });
  }
};

/**
 * Get document requirements for current subproject's methodology
 * GET /api/ai/methodology-documents/subproject/:subprojectId
 */
export const getSubprojectMethodologyDocuments = async (req, res) => {
  try {
    const { subprojectId } = req.params;

    if (!subprojectId) {
      return res.status(400).json({
        success: false,
        message: 'Missing subproject ID'
      });
    }

    logger.info(`[Subproject Methodology Documents] Request for subproject: ${subprojectId}`);

    // Since methodology_code is not stored in the database, we need it from the client
    // The frontend should call the direct methodology endpoint instead
    return res.status(400).json({
      success: false,
      message: 'Please use the methodology code endpoint directly. Methodology is not stored in database for subprojects.'
    });

  } catch (error) {
    logger.error('[Subproject Methodology Documents] Controller Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch subproject methodology documents',
      error: error.message
    });
  }
};

