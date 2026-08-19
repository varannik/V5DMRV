import * as fileUploadService from "../service/fileUploadService.js";
import db from "../config/db.js";
import logger from "../logger.js";
import { MethodologyJSONValidator } from "../service/validationService.js";
import { correctMeasurementsFromYAML } from "../service/yamlUnitCorrectionService.js";

/**
 * Controller: File Upload Measurements
 * Handles HTTP requests for file upload operations
 */

/**
 * POST /api/file-upload/measurements
 * Save bulk file upload measurements
 * ✅ AUTO-CORRECTS units and data types from YAML before saving
 */
export const saveFileUploadMeasurements = async (req, res) => {
  try {
    const { measurements, methodology_code } = req.body;
    
    if (!measurements || !Array.isArray(measurements) || measurements.length === 0) {
      return res.status(400).json({ 
        success: false, 
        message: "Invalid request: measurements array is required" 
      });
    }

    console.log(`📤 Received ${measurements.length} file upload measurements to save`);
    
    // ✅ AUTO-CORRECT units and data types from YAML schema
    let correctedMeasurements = measurements;
    if (methodology_code) {
      console.log(`🔧 Auto-correcting measurements using YAML schema: ${methodology_code}`);
      correctedMeasurements = correctMeasurementsFromYAML(measurements, methodology_code);
    } else {
      console.warn('⚠️ No methodology_code provided, skipping auto-correction');
    }
    
    const result = await fileUploadService.saveFileUploadMeasurements(correctedMeasurements);
    
    res.status(200).json({ success: true, ...result });
  } catch (error) {
    console.error("❌ Error in saveFileUploadMeasurements controller:", error);
    res.status(500).json({ 
      success: false, 
      message: error.message || "Failed to save file upload measurements" 
    });
  }
};

/**
 * GET /api/file-upload/measurements/:subprojectId
 * Get all file upload measurements for a subproject
 */
export const getFileUploadMeasurements = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    
    if (!subprojectId) {
      return res.status(400).json({ 
        success: false, 
        message: "Subproject ID is required" 
      });
    }

    const data = await fileUploadService.getFileUploadMeasurements(subprojectId);
    
    res.status(200).json({ 
      success: true, 
      data, 
      count: data.length 
    });
  } catch (error) {
    console.error("❌ Error in getFileUploadMeasurements controller:", error);
    res.status(500).json({ 
      success: false, 
      message: error.message || "Failed to retrieve file upload measurements" 
    });
  }
};

/**
 * DELETE /api/file-upload/measurements/:subprojectId
 * Delete all file upload measurements for a subproject
 */
export const deleteFileUploadMeasurements = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    
    if (!subprojectId) {
      return res.status(400).json({ 
        success: false, 
        message: "Subproject ID is required" 
      });
    }

    const result = await fileUploadService.deleteFileUploadMeasurements(subprojectId);
    
    res.status(200).json({ success: true, ...result });
  } catch (error) {
    console.error("❌ Error in deleteFileUploadMeasurements controller:", error);
    res.status(500).json({ 
      success: false, 
      message: error.message || "Failed to delete file upload measurements" 
    });
  }
};

/**
 * PATCH /api/file-upload/measurements/:uploadId
 * Update a single file upload measurement
 */
export const updateFileUploadMeasurement = async (req, res) => {
  try {
    const { uploadId } = req.params;
    const updates = req.body;
    
    if (!uploadId) {
      return res.status(400).json({ 
        success: false, 
        message: "Upload ID is required" 
      });
    }

    const updated = await fileUploadService.updateFileUploadMeasurement(uploadId, updates);
    
    res.status(200).json({ 
      success: true, 
      data: updated, 
      message: "Measurement updated successfully" 
    });
  } catch (error) {
    console.error("❌ Error in updateFileUploadMeasurement controller:", error);
    res.status(500).json({ 
      success: false, 
      message: error.message || "Failed to update file upload measurement" 
    });
  }
};

/**
 * GET /api/file-upload/validate/:subprojectId
 * Validate file upload measurements for a subproject
 */
export const validateFileUploadMeasurements = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    const { methodology_code } = req.query;
    const tenantId = req.user?.tenant_id || null; // Optional - may not have auth
    
    console.log("🔍 ===== FILE UPLOAD VALIDATION =====");
    console.log("🔍 Subproject ID:", subprojectId);
    console.log("🔍 Methodology:", methodology_code);
    console.log("🔍 Tenant ID:", tenantId);
    
    if (!subprojectId) {
      return res.status(400).json({ 
        success: false, 
        message: "Subproject ID is required" 
      });
    }

    // Fetch file upload measurements from file_upload_measurements table
    const result = await db.query(
      `SELECT 
        upload_id,
        subproject_id,
        timestamp,
        parameter,
        value,
        unit,
        data_type,
        frequency,
        measurement_method,
        validation_rules,
        uncertainty,
        metadata
      FROM file_upload_measurements 
      WHERE subproject_id = $1 
      ORDER BY parameter, timestamp`,
      [subprojectId]
    );
    
    const measurements = result.rows;
    
    console.log(`📊 Found ${measurements.length} file upload measurements`);
    
    if (!measurements.length) {
      return res.status(404).json({
        success: false,
        message: "No file upload measurements found for given subproject_id",
      });
    }

    // Get methodology code from query or first measurement's metadata
    let detectedMethodology = methodology_code;
    if (!detectedMethodology && measurements[0].metadata) {
      const metadata = typeof measurements[0].metadata === 'string' 
        ? JSON.parse(measurements[0].metadata)
        : measurements[0].metadata;
      detectedMethodology = metadata.methodology_code;
    }
    
    console.log("🔍 Detected methodology:", detectedMethodology);
    
    if (!detectedMethodology) {
      return res.status(400).json({
        success: false,
        message: "methodology_code missing in data or query",
      });
    }

    // Transform file_upload_measurements to match expected format
    const transformedMeasurements = measurements.map(m => ({
      subproject_id: m.subproject_id,
      timestamp: m.timestamp,
      parameter: m.parameter,
      value: m.value,
      unit: m.unit,
      data_type: m.data_type,
      frequency: m.frequency,
      measurement_method: m.measurement_method,
      validation_rules: m.validation_rules,
      uncertainty: m.uncertainty,
      metadata: m.metadata,
      methodology_code: detectedMethodology
    }));

    console.log("🔍 First measurement:", transformedMeasurements[0]);

    // Use the same validator as manual input (tenantId is optional)
    const validator = new MethodologyJSONValidator(tenantId, db);
    const validationResult = await validator.validateMethodologyMeasurementsJSON(
      transformedMeasurements,
      detectedMethodology
    );

    console.log("✅ Validation result:", {
      isValid: validationResult.isValid,
      totalRows: validationResult.summary?.totalRows,
      validRows: validationResult.summary?.validRows,
      invalidRows: validationResult.summary?.invalidRows
    });

    res.json({
      success: validationResult.isValid,
      message: validationResult.isValid ? "All file upload data valid" : "Validation errors found in file upload",
      summary: validationResult.summary,
      errors: validationResult.errors,
      warnings: validationResult.warnings,
      scope: validationResult.scope,
    });
  } catch (error) {
    console.error("❌ Error validating file upload measurements:", error);
    logger.error("File upload validation failed:", error);
    res.status(500).json({
      success: false,
      message: "Server error during file upload validation",
      error: error.message,
    });
  }
};


