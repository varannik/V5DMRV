import pool from "../config/db.js";

/**
 * Service: File Upload Measurements
 * Handles CRUD operations for file_upload_measurements table
 * Completely separate from measurements table (Manual Input)
 */

/**
 * Save file upload measurements (bulk insert with upsert)
 */
export const saveFileUploadMeasurements = async (measurements) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const insertQuery = `
      INSERT INTO file_upload_measurements (
        subproject_id, timestamp, parameter, value, unit, data_type, frequency,
        measurement_method, validation_rules, uncertainty, metadata, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      ON CONFLICT (subproject_id, parameter, timestamp) DO UPDATE
      SET
        value = EXCLUDED.value,
        unit = EXCLUDED.unit,
        data_type = EXCLUDED.data_type,
        frequency = EXCLUDED.frequency,
        measurement_method = EXCLUDED.measurement_method,
        validation_rules = EXCLUDED.validation_rules,
        uncertainty = EXCLUDED.uncertainty,
        metadata = EXCLUDED.metadata,
        updated_at = NOW()
      RETURNING upload_id;
    `;

    let savedCount = 0;
    for (const m of measurements) {
      const values = [
        m.subproject_id,
        m.timestamp,
        m.parameter,
        m.value,
        m.unit,
        m.data_type,
        m.frequency,
        m.measurement_method,
        m.validation_rules,
        m.uncertainty,
        typeof m.metadata === 'object' ? m.metadata : {},
        m.created_by || null
      ];
      
      await client.query(insertQuery, values);
      savedCount++;
    }

    await client.query("COMMIT");
    console.log(`✅ Saved ${savedCount} file upload measurements`);
    
    return { 
      message: `${savedCount} file upload measurements saved successfully!`, 
      count: savedCount 
    };
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("❌ Error saving file upload measurements:", error);
    throw error;
  } finally {
    client.release();
  }
};

/**
 * Get all file upload measurements for a subproject
 */
export const getFileUploadMeasurements = async (subprojectId) => {
  const client = await pool.connect();
  try {
    const result = await client.query(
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
        metadata,
        uploaded_at,
        updated_at,
        created_by
      FROM file_upload_measurements 
      WHERE subproject_id = $1 
      ORDER BY parameter, timestamp`,
      [subprojectId]
    );
    
    console.log(`✅ Retrieved ${result.rows.length} file upload measurements`);
    return result.rows;
  } catch (error) {
    console.error("❌ Error fetching file upload measurements:", error);
    throw error;
  } finally {
    client.release();
  }
};

/**
 * Delete all file upload measurements for a subproject
 */
export const deleteFileUploadMeasurements = async (subprojectId) => {
  const client = await pool.connect();
  try {
    const result = await client.query(
      "DELETE FROM file_upload_measurements WHERE subproject_id = $1 RETURNING upload_id;",
      [subprojectId]
    );
    
    console.log(`✅ Deleted ${result.rowCount} file upload measurements`);
    return { 
      message: `${result.rowCount} file upload measurements deleted.`, 
      count: result.rowCount 
    };
  } catch (error) {
    console.error("❌ Error deleting file upload measurements:", error);
    throw error;
  } finally {
    client.release();
  }
};

/**
 * Update a single file upload measurement
 */
export const updateFileUploadMeasurement = async (uploadId, updates) => {
  const client = await pool.connect();
  try {
    const allowedFields = [
      'value', 'unit', 'data_type', 'frequency', 
      'measurement_method', 'validation_rules', 'uncertainty', 'metadata'
    ];
    
    const fields = Object.keys(updates).filter(key => allowedFields.includes(key));

    if (fields.length === 0) {
      throw new Error("No valid fields to update");
    }

    const setClause = fields.map((field, idx) => `${field} = $${idx + 2}`).join(', ');
    const values = [uploadId, ...fields.map(field => updates[field])];

    const query = `
      UPDATE file_upload_measurements
      SET ${setClause}, updated_at = NOW()
      WHERE upload_id = $1
      RETURNING *;
    `;

    const result = await client.query(query, values);

    if (result.rows.length === 0) {
      throw new Error(`No measurement found with upload_id: ${uploadId}`);
    }

    console.log(`✅ Updated file upload measurement ${uploadId}`);
    return result.rows[0];
  } catch (error) {
    console.error("❌ Error updating file upload measurement:", error);
    throw error;
  } finally {
    client.release();
  }
};

