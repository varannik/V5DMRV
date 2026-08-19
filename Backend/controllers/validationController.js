import db from "../config/db.js";
import logger from "../logger.js";
import { MethodologyJSONValidator } from "../service/validationService.js";

export const validateMeasurementsFromDB = async (req, res) => {
  try {
    const { subproject_id, source } = req.query;
    const tenantId = req.user?.tenant_id || null;

    if (!subproject_id) {
      return res.status(400).json({
        success: false,
        message: "subproject_id is required",
      });
    }

    let query;
    let params = [subproject_id];
    
    if (source === 'manual') {
      query = `
        SELECT DISTINCT ON (m.parameter)
          m.*,
          'measurements' as source_table
        FROM measurements m
        WHERE m.subproject_id = $1
        ORDER BY m.parameter, m.updated_at DESC NULLS LAST, m.timestamp DESC
      `;
    } else if (source === 'file_upload') {
      query = `
        SELECT DISTINCT ON (f.parameter)
          f.*,
          'file_upload_measurements' as source_table
        FROM file_upload_measurements f
        WHERE f.subproject_id = $1
        ORDER BY f.parameter, f.updated_at DESC NULLS LAST, f.timestamp DESC
      `;
    } else {
      query = `
        SELECT DISTINCT ON (parameter, source_table)
          *
        FROM (
          SELECT *, 'measurements' as source_table FROM measurements WHERE subproject_id = $1
          UNION ALL
          SELECT *, 'file_upload_measurements' as source_table FROM file_upload_measurements WHERE subproject_id = $1
        ) combined
        ORDER BY parameter, source_table, updated_at DESC NULLS LAST, timestamp DESC
      `;
    }
    
    logger.info(`🔍 Validation query for subproject ${subproject_id}, source: ${source || 'all'}`);
    
    const result = await db.query(query, params);
    const measurements = result.rows;

    logger.info(`✅ Loaded ${measurements.length} LATEST measurements (one per parameter) for validation`);

    if (!measurements.length) {
      return res.status(404).json({
        success: false,
        message: "No measurements found for given subproject_id",
      });
    }

    const methodology_code = measurements[0].methodology_code || req.query.methodology_code;
    logger.info("Detected methodology_code:", { methodology_code, source: source || 'all', count: measurements.length });
    if (!methodology_code) {
      return res.status(400).json({
        success: false,
        message: "methodology_code missing in data or query",
      });
    }

    const validator = new MethodologyJSONValidator(tenantId, db);
    const validationResult = await validator.validateMethodologyMeasurementsJSON(
      measurements,
      methodology_code
    );

    res.json({
      success: validationResult.isValid,
      message: validationResult.isValid ? "All data valid" : "Validation errors found",
      ...validationResult,
    });
  } catch (err) {
    logger.error("Validation error:", err);
    res.status(500).json({
      success: false,
      message: "Validation failed",
      error: err.message,
    });
  }
};

// ✅ NEW: Validate measurements sent directly (not from DB)
export const validateMeasurementsDirect = async (req, res) => {
  try {
    const { measurements, methodology_code } = req.body;
    const tenantId = req.user?.tenant_id || null;

    logger.info(`✅ Direct validation: Received ${measurements?.length || 0} measurements for ${methodology_code}`);

    if (!measurements || !Array.isArray(measurements) || measurements.length === 0) {
      return res.status(400).json({
        success: false,
        message: "measurements array is required",
      });
    }

    if (!methodology_code) {
      return res.status(400).json({
        success: false,
        message: "methodology_code is required",
      });
    }

    const validator = new MethodologyJSONValidator(tenantId, db);
    const validationResult = await validator.validateMethodologyMeasurementsJSON(
      measurements,
      methodology_code
    );

    res.json({
      success: validationResult.isValid,
      message: validationResult.isValid ? "All data valid" : "Validation errors found",
      ...validationResult,
    });
  } catch (err) {
    logger.error("Direct validation error:", err);
    res.status(500).json({
      success: false,
      message: "Validation failed",
      error: err.message,
    });
  }
};
