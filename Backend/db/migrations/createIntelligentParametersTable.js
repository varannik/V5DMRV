/**
 * MIGRATION: Create intelligent_parameters table
 * Stores predicted and dynamically calculated parameters
 */

import pgPool from '../../config/db.js';

export async function up() {
  const client = await pgPool.connect();
  try {
    await client.query('BEGIN');

    console.log('🚀 Creating intelligent_parameters table...');
    
    await client.query(`
      CREATE TABLE IF NOT EXISTS intelligent_parameters (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        subproject_id UUID NOT NULL REFERENCES subprojects(subproject_id) ON DELETE CASCADE,
        project_id UUID REFERENCES projects(project_id) ON DELETE CASCADE,
        methodology_code VARCHAR(100),
        parameter VARCHAR(255) NOT NULL,
        value TEXT,
        unit VARCHAR(50),
        category VARCHAR(100),
        source VARCHAR(100),
        confidence NUMERIC,
        calculation_method TEXT,
        metadata JSONB DEFAULT '{}',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (subproject_id, parameter, methodology_code)
      );

      CREATE INDEX IF NOT EXISTS idx_intelligent_params_subproject ON intelligent_parameters(subproject_id);
      CREATE INDEX IF NOT EXISTS idx_intelligent_params_parameter ON intelligent_parameters(parameter);
    `);

    await client.query('COMMIT');
    console.log('✅ intelligent_parameters table created successfully');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Migration failed:', error);
    throw error;
  } finally {
    client.release();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  up().then(() => process.exit(0)).catch(() => process.exit(1));
}
