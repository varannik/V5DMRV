import {
  upsertCSVToMeasurementsWithMethodologyCheck,
  upsertMeasurementsFromJSON
} from "../service/uploadService.js";
import { ManualInputTemplateGenerator } from '../service/uploadService.js';

import fileService from "../service/fileService.js";
import logger from "../logger.js";
import db from "../config/db.js";
import { v4 as uuidv4 } from "uuid";
import pgPool from "../config/db.js";

/**
 * Handle CSV upload
 */
export const handleCSVUpload = async (req, res) => {
  try {
    const { file } = req;
    const { methodology_code } = req.body;

    if (!file) {
      return res
        .status(400)
        .json({ success: false, message: "CSV file is required" });
    }

    if (!methodology_code) {
      return res
        .status(400)
        .json({ success: false, message: "methodology_code is required" });
    }

    const csvContent = file.buffer.toString("utf-8");

    let s3UploadStatus = false;
    let s3Message = "";
    try {
      const result = await fileService.uploadFileToS3(file);
      logger.info(`S3 file uploaded. Key: ${result.Key}, ETag: ${result.ETag}`);
      s3UploadStatus = true;
      s3Message = `S3 upload successful: ${result.Key}`;
    } catch (err) {
      logger.error("S3 upload failed:", err);
      s3Message = "S3 upload failed";
    }

    // Insert into DB after methodology check
    const insertResult = await upsertCSVToMeasurementsWithMethodologyCheck(
      csvContent,
      methodology_code
    );

    res.json({
      success: true,
      message: "CSV processed and upserted successfully",
      insertedRows: insertResult.rowCount,
      s3Upload: {
        success: s3UploadStatus,
        message: s3Message,
      },
    });
  } catch (err) {
    logger.error("CSV upload failed:", err);
    res.status(500).json({
      success: false,
      message: err.message || "Server error while processing CSV",
    });
  }
};

/**
 * Handle JSON upload
 */
export const handleJSONUpload = async (req, res) => {
  try {
    const { measurements } = req.body;
    const tenantId = req.user?.tenant_id;

    logger.info('📥 handleJSONUpload - Received request');
    logger.info(`📊 Measurements count: ${measurements?.length || 0}`);
    
    if (measurements && measurements.length > 0) {
      logger.info('🔍 First 2 measurements:', JSON.stringify(measurements.slice(0, 2), null, 2));
      
      // Check for null subproject_ids
      const nullSubprojectIds = measurements.filter(m => !m.subproject_id);
      if (nullSubprojectIds.length > 0) {
        logger.error(`❌ Found ${nullSubprojectIds.length} measurements with null subproject_id!`);
        logger.error('❌ First null measurement:', JSON.stringify(nullSubprojectIds[0], null, 2));
      }
    }

    if (
      !measurements ||
      !Array.isArray(measurements) ||
      measurements.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message: "measurements must be a non-empty array",
      });
    }

    // Insert into DB
    const insertResult = await upsertMeasurementsFromJSON(
      measurements,
      tenantId
    );

    res.json({
      success: true,
      message: "Measurements processed and upserted successfully",
      insertedRows: insertResult.rowCount,
    });
  } catch (err) {
    logger.error("JSON upload failed:", err);
    res.status(500).json({
      success: false,
      message: err.message || "Server error while processing JSON",
    });
  }
};

/**
 * Handle Manual Input template generation
 */
const manualInputTemplateGenerator = new ManualInputTemplateGenerator(db);

/**
 * Generate Manual input template for a methodology
 */
export const generateManualInputTemplate = async (req, res) => {
  try {
    const { tenantId, methodologyCode, subProjectId } = req.params;
    const tenantContext = {
      tenant_id: tenantId || req.user?.tenant_id || "default-tenant-id",
      tenant_name: req.user?.tenant_name || "Default Organization",
    };

    logger.info(`Manual input request for methodology: ${methodologyCode}, subproject: ${subProjectId}`);

    // ✅ FIX: First check if saved measurements exist in database
    try {
      const checkQuery = `
        SELECT COUNT(*) as count 
        FROM measurements 
        WHERE subproject_id = $1
      `;
      const checkResult = await pgPool.query(checkQuery, [subProjectId]);
      const savedCount = parseInt(checkResult.rows[0].count);
      
      logger.info(`Found ${savedCount} saved measurements in database for subproject ${subProjectId}`);
      
      if (savedCount > 0) {
        // Data exists! Load it from database with methodology enrichment
        logger.info(`Loading ${savedCount} saved measurements from database`);
        
        const jsonData = await manualInputTemplateGenerator.loadSavedMeasurements(
          tenantContext,
          methodologyCode,
          subProjectId
        );
        
        return res.status(200).json({
          success: true,
          count: jsonData.length,
          data: jsonData,
          source: 'database' // Indicate data came from database
        });
      }
    } catch (dbError) {
      logger.warn(`Error checking for saved data: ${dbError.message}, will generate template instead`);
    }

    // No saved data found, generate template
    logger.info(`No saved data found, generating template for methodology: ${methodologyCode}`);
    
    const jsonData =
      await manualInputTemplateGenerator.generateMethodologyMeasurementsJSON(
        tenantContext,
        methodologyCode,
        subProjectId || null
      );

    res.status(200).json({
      success: true,
      count: jsonData.length,
      data: jsonData,
      source: 'template' // Indicate data is a new template
    });
  } catch (error) {
    logger.error("Error in generateManualInputTemplate:", error);
    res.status(500).json({
      success: false,
      message: "Failed to generate Manual input template",
      error: error.message,
    });
  }
};

/**
 * Delete all measurements for a subproject
 * This allows regeneration of parameters with corrected values
 */
export const deleteMeasurements = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    
    if (!subprojectId) {
      return res.status(400).json({ 
        success: false, 
        message: "subprojectId is required" 
      });
    }
    
    logger.info(`🗑️  Deleting all measurements for subproject: ${subprojectId}`);
    
    // Delete measurements
    const result = await pgPool.query(
      'DELETE FROM measurements WHERE subproject_id = $1 RETURNING *',
      [subprojectId]
    );
    
    logger.info(`✅ Deleted ${result.rowCount} measurements`);
    
    res.status(200).json({
      success: true,
      message: `Successfully deleted ${result.rowCount} measurements`,
      deletedCount: result.rowCount
    });
    
  } catch (error) {
    logger.error(`❌ Error deleting measurements: ${error.message}`);
    res.status(500).json({
      success: false,
      message: "Failed to delete measurements",
      error: error.message
    });
  }
};

/**
 * Delete a specific parameter from a subproject
 * Used when user deletes an LCA entry
 */
export const deleteParameter = async (req, res) => {
  try {
    const { subprojectId, parameter } = req.params;
    
    if (!subprojectId || !parameter) {
      return res.status(400).json({ 
        success: false, 
        message: "subprojectId and parameter are required" 
      });
    }
    
    logger.info(`🗑️  Deleting parameter '${parameter}' for subproject: ${subprojectId}`);
    
    // Delete specific parameter
    const result = await pgPool.query(
      'DELETE FROM measurements WHERE subproject_id = $1 AND parameter = $2 RETURNING *',
      [subprojectId, parameter]
    );
    
    logger.info(`✅ Deleted ${result.rowCount} measurements for parameter '${parameter}'`);
    
    res.status(200).json({
      success: true,
      message: `Successfully deleted parameter '${parameter}'`,
      deletedCount: result.rowCount
    });
    
  } catch (error) {
    logger.error(`❌ Error deleting parameter: ${error.message}`);
    res.status(500).json({
      success: false,
      message: "Failed to delete parameter",
      error: error.message
    });
  }
};