/**
 * ============================================================
 * Migration: Create visualization_data_cache Table
 * ============================================================
 * Run this to create the missing table in production database
 * 
 * Usage:
 *   node Backend/db/migrations/createVisualizationCacheTable.js
 * ============================================================
 */

import pgPool from '../../config/db.js';

async function createVisualizationCacheTable() {
  console.log('🚀 Starting migration: Create visualization_data_cache table...\n');

  try {
    // Check if table already exists
    const checkTableQuery = `
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_name = 'visualization_data_cache'
      );
    `;
    
    const tableExists = await pgPool.query(checkTableQuery);
    
    if (tableExists.rows[0].exists) {
      console.log('✅ Table visualization_data_cache already exists. Skipping creation.\n');
      return;
    }

    // Create the table
    console.log('📝 Creating visualization_data_cache table...');
    
    const createTableQuery = `
      CREATE TABLE IF NOT EXISTS visualization_data_cache (
        id SERIAL PRIMARY KEY,
        tenant_id UUID NOT NULL,
        project_id UUID NOT NULL,
        subproject_id UUID NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        data JSONB NOT NULL,
        record_count INTEGER NOT NULL,
        fetch_date TIMESTAMP DEFAULT NOW(),
        UNIQUE(tenant_id, project_id, subproject_id)
      );
    `;
    
    await pgPool.query(createTableQuery);
    console.log('✅ Table created successfully!');

    // Create index for performance
    console.log('📝 Creating index for faster lookups...');
    
    const createIndexQuery = `
      CREATE INDEX IF NOT EXISTS idx_visualization_cache_lookup 
      ON visualization_data_cache(tenant_id, project_id, subproject_id);
    `;
    
    await pgPool.query(createIndexQuery);
    console.log('✅ Index created successfully!');

    // Add table comment
    const commentQuery = `
      COMMENT ON TABLE visualization_data_cache IS 
      'Stores cached visualization data fetched from S3 for improved performance';
    `;
    
    await pgPool.query(commentQuery);
    console.log('✅ Table comment added!');

    console.log('\n🎉 Migration completed successfully!');
    console.log('\n📊 Table Structure:');
    console.log('   - id: SERIAL PRIMARY KEY');
    console.log('   - tenant_id: UUID NOT NULL');
    console.log('   - project_id: UUID NOT NULL');
    console.log('   - subproject_id: UUID NOT NULL');
    console.log('   - start_date: TEXT NOT NULL');
    console.log('   - end_date: TEXT NOT NULL');
    console.log('   - data: JSONB NOT NULL');
    console.log('   - record_count: INTEGER NOT NULL');
    console.log('   - fetch_date: TIMESTAMP DEFAULT NOW()');
    console.log('   - UNIQUE constraint on (tenant_id, project_id, subproject_id)');
    console.log('   - Index on (tenant_id, project_id, subproject_id)\n');

  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error(error);
    process.exit(1);
  } finally {
    await pgPool.end();
  }
}

// Run the migration
createVisualizationCacheTable();

