/**
 * ============================================================
 * Routes: Data Correction
 * ============================================================
 * Endpoint to apply YAML corrections to existing data
 * ============================================================
 */

import express from 'express';
import pkg from 'pg';
const { Pool } = pkg;
import { correctMeasurementsFromYAML } from '../service/yamlUnitCorrectionService.js';

const router = express.Router();

// Get database pool from environment
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'minerv',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
});

/**
 * POST /api/corrections/apply/:subprojectId
 * Apply YAML corrections to existing file upload measurements
 */
router.post('/apply/:subprojectId', async (req, res) => {
  try {
    const { subprojectId } = req.params;
    const { methodology_code } = req.body;
    
    console.log('🔧 ===== APPLYING CORRECTIONS TO EXISTING DATA =====');
    console.log('🔧 Subproject ID:', subprojectId);
    console.log('🔧 Methodology:', methodology_code);
    
    if (!subprojectId) {
      return res.status(400).json({
        success: false,
        message: 'Subproject ID is required'
      });
    }
    
    if (!methodology_code) {
      return res.status(400).json({
        success: false,
        message: 'Methodology code is required'
      });
    }
    
    // Step 1: Fetch existing data
    const fetchResult = await pool.query(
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
      WHERE subproject_id = $1`,
      [subprojectId]
    );
    
    const existingMeasurements = fetchResult.rows;
    
    if (existingMeasurements.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No measurements found for this subproject'
      });
    }
    
    console.log(`📊 Found ${existingMeasurements.length} measurements to correct`);
    
    // Step 2: Apply corrections
    const correctedMeasurements = correctMeasurementsFromYAML(
      existingMeasurements,
      methodology_code
    );
    
    // Step 3: Update database with corrected values
    let updatedCount = 0;
    const client = await pool.connect();
    
    try {
      await client.query('BEGIN');
      
      for (const measurement of correctedMeasurements) {
        await client.query(
          `UPDATE file_upload_measurements
          SET 
            value = $1,
            unit = $2,
            data_type = $3,
            frequency = $4,
            validation_rules = $5,
            updated_at = CURRENT_TIMESTAMP
          WHERE upload_id = $6`,
          [
            measurement.value,
            measurement.unit,
            measurement.data_type,
            measurement.frequency || null,
            measurement.validation_rules || null,
            measurement.upload_id
          ]
        );
        updatedCount++;
      }
      
      await client.query('COMMIT');
      console.log(`✅ Updated ${updatedCount} measurements`);
      
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    
    res.json({
      success: true,
      message: 'Corrections applied successfully',
      correctedCount: updatedCount,
      totalRows: existingMeasurements.length
    });
    
  } catch (error) {
    console.error('❌ Error applying corrections:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to apply corrections',
      error: error.message
    });
  }
});

/**
 * POST /api/corrections/apply-array
 * Apply YAML corrections to an array of measurements (no DB update)
 * Used for client-side auto-correction on fetch
 */
router.post('/apply-array', async (req, res) => {
  try {
    const { measurements, methodology_code } = req.body;
    
    console.log('🔧 ===== APPLYING CORRECTIONS TO ARRAY =====');
    console.log('🔧 Measurements:', measurements?.length || 0);
    console.log('🔧 Methodology:', methodology_code);
    
    if (!measurements || !Array.isArray(measurements)) {
      return res.status(400).json({
        success: false,
        message: 'Measurements array is required'
      });
    }
    
    if (!methodology_code) {
      return res.status(400).json({
        success: false,
        message: 'Methodology code is required'
      });
    }
    
    // Apply corrections (no DB update)
    const corrected = correctMeasurementsFromYAML(measurements, methodology_code);
    
    console.log(`✅ Corrected ${corrected.length} measurements (in-memory)`);
    
    res.json({
      success: true,
      corrected: corrected,
      count: corrected.length
    });
    
  } catch (error) {
    console.error('❌ Error applying corrections to array:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to apply corrections',
      error: error.message
    });
  }
});

export default router;

