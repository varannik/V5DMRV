/**
 * Intelligent Parameter Controller
 * API endpoint for intelligent parameter calculation and prediction
 */

import logger from '../logger.js';
import { generateValidationParameters } from '../service/intelligentParameterService.js';
import s3Service from '../service/s3Service.js';
import pool from '../config/db.js';

/**
 * POST /api/intelligent-parameters/generate
 * Generate intelligent parameters with dynamic calculation and prediction
 */
export const generateIntelligentParameters = async (req, res) => {
  try {
    const { csvData, methodology, registry, projectDetails, skipDatabaseLCA, currentLcaParams } = req.body;
    
    logger.info(`📥 Intelligent parameter generation request`);
    logger.info(`📋 Methodology: ${methodology}, Registry: ${registry}`);
    
    // 🔥 CSV DATA DEBUG
    logger.info(`🔥🔥🔥 BACKEND CSV DATA DEBUG START 🔥🔥🔥`);
    logger.info(`🔥 csvData received: ${csvData ? 'YES' : 'NO'}`);
    logger.info(`🔥 csvData is array: ${Array.isArray(csvData)}`);
    logger.info(`🔥 csvData length: ${csvData?.length || 0}`);
    if (csvData && csvData.length > 0) {
      logger.info(`🔥 ✅ CSV DATA COLUMNS: ${Object.keys(csvData[0]).join(', ')}`);
      logger.info(`🔥 ✅ First CSV row: ${JSON.stringify(csvData[0])}`);
    } else {
      logger.info(`🔥 ⚠️ NO CSV DATA! m_fluid and other dynamic params cannot be calculated!`);
    }
    logger.info(`🔥🔥🔥 BACKEND CSV DATA DEBUG END 🔥🔥🔥`);
    
    // 🔥 LCA DEBUG
    logger.info(`🔥🔥🔥 BACKEND LCA DEBUG START 🔥🔥🔥`);
    logger.info(`🔥 skipDatabaseLCA: ${skipDatabaseLCA}`);
    logger.info(`🔥 currentLcaParams received: ${currentLcaParams ? 'YES' : 'NO'}`);
    logger.info(`🔥 currentLcaParams count: ${currentLcaParams?.length || 0}`);
    logger.info(`🔥 currentLcaParams type: ${typeof currentLcaParams}`);
    logger.info(`🔥 currentLcaParams is array: ${Array.isArray(currentLcaParams)}`);
    
    // 🔥 Log current LCA params passed from frontend
    if (currentLcaParams && currentLcaParams.length > 0) {
      logger.info(`🔥 ✅ Current LCA params from frontend:`);
      currentLcaParams.forEach(p => {
        logger.info(`   📌 ${p.parameter}: ${p.value} ${p.unit || ''}`);
      });
    } else {
      logger.info(`🔥 ⚠️ NO LCA params received from frontend!`);
    }
    logger.info(`🔥🔥🔥 BACKEND LCA DEBUG END 🔥🔥🔥`);
    
    // Validate input
    if (!methodology || !registry) {
      return res.status(400).json({
        success: false,
        error: 'Methodology and registry are required'
      });
    }
    
    // ... existing logic to get actualCsvData ...
    let cachedRecordCount = csvData?.length || 0;
    let actualCsvData = csvData || [];
    
    if (projectDetails?.project_id && projectDetails?.subproject_id) {
      try {
        const tenantId = projectDetails.tenant_id;
        const projectId = projectDetails.project_id;
        const subprojectId = projectDetails.subproject_id;
        
        const cached = await s3Service.getCachedVisualizationData(tenantId, projectId, subprojectId);
        
        if (cached && cached.record_count) {
          cachedRecordCount = cached.record_count;
          if (!csvData || csvData.length === 0) {
            if (cached.data && Array.isArray(cached.data) && cached.data.length > 0) {
              actualCsvData = cached.data;
            }
          }
        }
      } catch (error) {
        logger.warn(`⚠️  Failed to fetch cache: ${error.message}`);
      }
    }
    
    const enrichedProjectDetails = {
      ...projectDetails,
      cachedRecordCount
    };
    
    // 🔥 NEW: Pass skipDatabaseLCA and currentLcaParams to the service
    const options = {
      skipDatabaseLCA: skipDatabaseLCA || false,
      currentLcaParams: currentLcaParams || []
    };
    
    // Generate parameters
    const result = await generateValidationParameters(
      actualCsvData,
      methodology,
      registry,
      enrichedProjectDetails,
      options // 🔥 Pass options to skip database LCA loading
    );
    
    res.json(result);
    
  } catch (error) {
    logger.error(`❌ Error in generateIntelligentParameters: ${error.message}`);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

/**
 * POST /api/intelligent-parameters/save
 * Save intelligent parameters to database
 */
export const saveIntelligentParameters = async (req, res) => {
  const client = await pool.connect();
  try {
    const { subprojectId, projectId, methodologyCode, parameters } = req.body;

    if (!subprojectId || !parameters || !Array.isArray(parameters)) {
      return res.status(400).json({ error: 'subprojectId and parameters are required' });
    }

    await client.query('BEGIN');

    for (const param of parameters) {
      await client.query(
        `INSERT INTO intelligent_parameters (
          subproject_id, project_id, methodology_code, parameter, value, unit, category, source, confidence, calculation_method, metadata
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        ON CONFLICT (subproject_id, parameter, methodology_code) DO UPDATE SET
        value = EXCLUDED.value,
        unit = EXCLUDED.unit,
        category = EXCLUDED.category,
        source = EXCLUDED.source,
        confidence = EXCLUDED.confidence,
        calculation_method = EXCLUDED.calculation_method,
        metadata = EXCLUDED.metadata,
        updated_at = CURRENT_TIMESTAMP`,
        [
          subprojectId, projectId, methodologyCode,
          param.parameter || param.PARAMETER,
          param.value !== undefined ? param.value.toString() : (param.VALUE !== undefined ? param.VALUE.toString() : ''),
          param.unit || param.UNIT,
          param.category || param.DATA_CATEGORY,
          param.source || param.SOURCE,
          param.confidence || 0,
          param.calculationMethod || '',
          JSON.stringify(param.METADATA || {})
        ]
      );
    }

    await client.query('COMMIT');
    res.json({ success: true, message: `Saved ${parameters.length} parameters` });
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error(`Error saving intelligent parameters: ${error.message}`);
    res.status(500).json({ error: 'Failed to save parameters' });
  } finally {
    client.release();
  }
};

/**
 * GET /api/intelligent-parameters/:subprojectId
 * Get saved intelligent parameters for a subproject
 */
export const getIntelligentParameters = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    const { methodologyCode } = req.query;

    let query = 'SELECT * FROM intelligent_parameters WHERE subproject_id = $1';
    let values = [subprojectId];

    if (methodologyCode) {
      query += ' AND methodology_code = $2';
      values.push(methodologyCode);
    }

    const result = await pool.query(query, values);

    // Transform to frontend format if needed
    const parameters = result.rows.map(row => ({
      PARAMETER: row.parameter,
      VALUE: row.value,
      UNIT: row.unit,
      DATA_CATEGORY: row.category,
      SOURCE: row.source,
      confidence: parseFloat(row.confidence),
      METADATA: row.metadata,
      TIMESTAMP: row.updated_at
    }));

    res.json({ success: true, parameters });
  } catch (error) {
    logger.error(`Error getting intelligent parameters: ${error.message}`);
    res.status(500).json({ error: 'Failed to get parameters' });
  }
};

export default {
  generateIntelligentParameters,
  saveIntelligentParameters,
  getIntelligentParameters
};

