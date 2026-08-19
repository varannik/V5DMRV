import { query } from '../../config/dbConnection.js';

/**
 * Migration: Create file_upload_measurements table
 * Separate table for CSV uploads to keep File Upload independent from Manual Input
 */
export async function createFileUploadTable() {
  try {
    console.log("🔧 Creating file_upload_measurements table...");

    await query(`
      -- Create file_upload_measurements table
      CREATE TABLE IF NOT EXISTS file_upload_measurements (
        upload_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        subproject_id UUID NOT NULL REFERENCES subprojects(subproject_id) ON DELETE CASCADE,
        timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        parameter VARCHAR(255) NOT NULL,
        value TEXT,
        unit VARCHAR(100),
        data_type VARCHAR(50),
        frequency VARCHAR(50),
        measurement_method TEXT,
        validation_rules TEXT,
        uncertainty NUMERIC,
        metadata JSONB DEFAULT '{}',
        uploaded_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        created_by VARCHAR(255),

        -- Foreign key constraint
        CONSTRAINT fk_file_upload_subproject FOREIGN KEY (subproject_id)
          REFERENCES subprojects(subproject_id) ON DELETE CASCADE,
        
        -- Unique constraint to prevent duplicate parameter measurements at same timestamp
        UNIQUE (subproject_id, parameter, timestamp)
      );

      -- Create indexes for performance
      CREATE INDEX IF NOT EXISTS idx_file_upload_subproject
        ON file_upload_measurements(subproject_id);
      CREATE INDEX IF NOT EXISTS idx_file_upload_parameter
        ON file_upload_measurements(parameter);
      CREATE INDEX IF NOT EXISTS idx_file_upload_timestamp
        ON file_upload_measurements(timestamp);

      -- Create trigger function for updated_at
      CREATE OR REPLACE FUNCTION update_file_upload_timestamp()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      -- Drop existing trigger if exists
      DROP TRIGGER IF EXISTS trigger_update_file_upload_timestamp
        ON file_upload_measurements;

      -- Create trigger
      CREATE TRIGGER trigger_update_file_upload_timestamp
      BEFORE UPDATE ON file_upload_measurements
      FOR EACH ROW
      EXECUTE FUNCTION update_file_upload_timestamp();
    `);

    console.log("✅ file_upload_measurements table created successfully!");

  } catch (error) {
    console.error("❌ Error creating file_upload_measurements table:", error);
    throw error;
  }
}

