/**
 * Dynamic Calculation Metrics Controller
 * API endpoint for fetching methodology-specific calculation steps
 */

import logger from '../logger.js';
import { getCalculationMetrics, calculateMetricsWithValues, getCalculationConfig } from '../service/dynamicCalculationMetricsService.js';

/**
 * GET /api/calculation-metrics/:methodologyCode/config
 * Get complete calculation configuration for frontend diagnostics
 */
export const getMethodologyConfig = async (req, res) => {
  try {
    const { methodologyCode } = req.params;
    const { registry } = req.query;
    
    logger.info(`🎯 Fetching calculation config for ${registry}/${methodologyCode}`);
    
    const result = await getCalculationConfig(methodologyCode, registry || 'PURO');
    
    if (result.success) {
      res.json(result);
    } else {
      res.status(404).json({
        success: false,
        error: result.error
      });
    }
    
  } catch (error) {
    logger.error(`❌ Error fetching calculation config: ${error.message}`);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

/**
 * GET /api/calculation-metrics/:methodologyCode
 * Get dynamic calculation steps for a methodology
 */
export const getMethodologyMetrics = async (req, res) => {
  try {
    const { methodologyCode } = req.params;
    const { registry } = req.query;
    
    logger.info(`📊 Fetching calculation metrics for ${registry}/${methodologyCode}`);
    
    const result = await getCalculationMetrics(methodologyCode, registry || 'PURO');
    
    if (result.success) {
      res.json({
        success: true,
        methodology: methodologyCode,
        registry: registry || 'PURO',
        ...result
      });
    } else {
      res.status(404).json({
        success: false,
        error: result.error
      });
    }
    
  } catch (error) {
    logger.error(`❌ Error fetching calculation metrics: ${error.message}`);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

/**
 * POST /api/calculation-metrics/:methodologyCode/calculate
 * Calculate actual metric values based on generated parameters
 */
export const calculateMethodologyMetrics = async (req, res) => {
  try {
    const { methodologyCode } = req.params;
    const { parameters } = req.body;
    
    logger.info(`🧮 Calculating metrics for ${methodologyCode} with ${parameters?.length || 0} parameters`);
    
    if (!parameters || !Array.isArray(parameters)) {
      return res.status(400).json({
        success: false,
        error: 'Parameters array is required'
      });
    }
    
    // Get calculation structure
    const structure = await getCalculationMetrics(methodologyCode, req.query.registry);
    
    // Calculate values
    const calculated = calculateMetricsWithValues(methodologyCode, parameters);
    
    res.json({
      success: true,
      methodology: methodologyCode,
      structure: structure.steps,
      calculated: calculated.results,
      metadata: structure.metadata
    });
    
  } catch (error) {
    logger.error(`❌ Error calculating metrics: ${error.message}`);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

export default {
  getMethodologyMetrics,
  calculateMethodologyMetrics
};

