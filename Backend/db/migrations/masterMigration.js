/**
 * ============================================================
 * MASTER DATABASE MIGRATION SCRIPT
 * ============================================================
 * This script creates ALL tables required for the Minrv application
 * Run this on a fresh database to set up the complete schema
 * 
 * Usage:
 *   node backend/db/migrations/masterMigration.js
 * 
 * Or import and run from another file:
 *   import { runMasterMigration } from './masterMigration.js';
 *   await runMasterMigration();
 * ============================================================
 */

import pgPool from '../../config/db.js';
import logger from '../../logger.js';

export async function runMasterMigration() {
  const client = await pgPool.connect();
  
  try {
    console.log('\n🚀 Starting Master Database Migration...\n');
    console.log('=' .repeat(60));
    
    await client.query('BEGIN');

    // ============================================================
    // 1. ENABLE EXTENSIONS
    // ============================================================
    console.log('\n📦 Step 1: Enabling PostgreSQL Extensions...');
    await client.query(`
      CREATE EXTENSION IF NOT EXISTS "pgcrypto";
      CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
    `);
    console.log('✅ Extensions enabled');

    // ============================================================
    // 2. CREATE TENANTS TABLE
    // ============================================================
    console.log('\n🏢 Step 2: Creating tenants table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS tenants (
        tenant_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        industry TEXT NOT NULL UNIQUE,
        company_name TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('✅ tenants table created');

    // ============================================================
    // 3. CREATE USER_TENANTS TABLE
    // ============================================================
    console.log('\n👤 Step 3: Creating user_tenants table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_tenants (
        id SERIAL PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        tenant_id UUID REFERENCES tenants(tenant_id),
        role TEXT,
        full_name TEXT,
        microsoft_id VARCHAR(255),
        microsoft_email VARCHAR(255),
        first_name VARCHAR(100),
        last_name VARCHAR(100),
        last_microsoft_login TIMESTAMP,
        sso_provider VARCHAR(50) DEFAULT 'cognito',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_user_tenants_microsoft_id 
        ON user_tenants(microsoft_id);
      CREATE INDEX IF NOT EXISTS idx_user_tenants_microsoft_email 
        ON user_tenants(microsoft_email);
      CREATE INDEX IF NOT EXISTS idx_user_tenants_sso_provider 
        ON user_tenants(sso_provider);
    `);
    console.log('✅ user_tenants table created');

    // ============================================================
    // 4. CREATE PROJECTS TABLE
    // ============================================================
    console.log('\n📁 Step 4: Creating projects table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS projects (
        project_id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
        name TEXT NOT NULL,
        description TEXT,
        project_type TEXT,
        location TEXT,
        coordinates TEXT,
        start_date DATE,
        end_date DATE,
        expected_carbon_reduction INT,
        status TEXT,
        verification_status TEXT,
        metadata JSONB,
        created_by TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        deleted_at TIMESTAMP,
        is_deleted BOOLEAN DEFAULT FALSE,
        selected_registry VARCHAR(255),
        selected_methodology VARCHAR(255)
      );

      CREATE INDEX IF NOT EXISTS idx_projects_tenant_id 
        ON projects(tenant_id);
      CREATE INDEX IF NOT EXISTS idx_projects_created_by 
        ON projects(created_by);
    `);
    console.log('✅ projects table created');

    // ============================================================
    // 5. CREATE SUBPROJECTS TABLE
    // ============================================================
    console.log('\n📂 Step 5: Creating subprojects table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS subprojects (
        subproject_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID REFERENCES tenants(tenant_id) ON DELETE CASCADE,
        project_id UUID NOT NULL REFERENCES projects(project_id),
        name TEXT NOT NULL,
        description TEXT,
        subproject_type TEXT,
        area_hectares NUMERIC,
        status TEXT,
        is_deleted BOOLEAN DEFAULT FALSE,
        created_by TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_subprojects_project_id 
        ON subprojects(project_id);
      CREATE INDEX IF NOT EXISTS idx_subprojects_created_by 
        ON subprojects(created_by);
    `);
    console.log('✅ subprojects table created');

    // ============================================================
    // 6. CREATE S3_DATA TABLE
    // ============================================================
    console.log('\n☁️  Step 6: Creating s3_data table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS s3_data (
        id SERIAL PRIMARY KEY,
        tenant_id TEXT,
        project_id TEXT,
        file_key TEXT NOT NULL,
        datetime TEXT NOT NULL, 
        co2_flowrate_kg_hr NUMERIC,
        water_flowrate_m3_hr NUMERIC,
        liquid_tracer_flowrate_l_hr NUMERIC,
        injection_pressure_bar NUMERIC,
        hasa4_tubing_pressure_bar NUMERIC,
        hasa4_annulus_pressure_bar NUMERIC,
        water_to_co2_ratio NUMERIC,
        co2_purity_percentage NUMERIC,
        total_energy_kwh NUMERIC,
        co2_totalizer_kg NUMERIC,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW(),
        CONSTRAINT unique_file_datetime UNIQUE (file_key, datetime)
      );

      CREATE INDEX IF NOT EXISTS idx_s3_data_tenant_project 
        ON s3_data(tenant_id, project_id);
    `);
    console.log('✅ s3_data table created');

    // ============================================================
    // 7. CREATE MEASUREMENTS TABLE (Manual Input)
    // ============================================================
    console.log('\n📊 Step 7: Creating measurements table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS measurements (
        measurement_id UUID,
        subproject_id UUID NOT NULL REFERENCES subprojects(subproject_id),
        "timestamp" TIMESTAMPTZ NOT NULL,
        parameter TEXT NOT NULL,
        value TEXT NOT NULL,
        unit TEXT NOT NULL,
        quality_flag TEXT DEFAULT 'good',
        uncertainty NUMERIC,
        metadata JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (measurement_id, "timestamp"),
        UNIQUE (subproject_id, parameter, "timestamp")
      );

      CREATE INDEX IF NOT EXISTS idx_measurements_subproject_timestamp 
        ON measurements(subproject_id, "timestamp");
      CREATE INDEX IF NOT EXISTS idx_measurements_parameter 
        ON measurements(parameter);
    `);
    console.log('✅ measurements table created');

    // ============================================================
    // 8. CREATE FILE_UPLOAD_MEASUREMENTS TABLE (CSV Upload)
    // ============================================================
    console.log('\n📤 Step 8: Creating file_upload_measurements table...');
    await client.query(`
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
        UNIQUE (subproject_id, parameter, timestamp)
      );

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

      DROP TRIGGER IF EXISTS trigger_update_file_upload_timestamp
        ON file_upload_measurements;

      CREATE TRIGGER trigger_update_file_upload_timestamp
      BEFORE UPDATE ON file_upload_measurements
      FOR EACH ROW
      EXECUTE FUNCTION update_file_upload_timestamp();
    `);
    console.log('✅ file_upload_measurements table created');

    // ============================================================
    // 9. CREATE CALCULATION_JOBS TABLE
    // ============================================================
    console.log('\n🧮 Step 9: Creating calculation_jobs table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS calculation_jobs (
        job_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        subproject_id UUID REFERENCES subprojects(subproject_id),
        report_id UUID,
        project_id UUID REFERENCES projects(project_id),
        registry_id UUID,
        methodology_mapping_id TEXT NOT NULL,
        calculation_type TEXT,
        time_range_start TIMESTAMPTZ NOT NULL,
        time_range_end TIMESTAMPTZ NOT NULL,
        reporting_period TEXT,
        calculation_trigger TEXT DEFAULT 'manual',
        input_parameters JSONB DEFAULT '{}',
        calculation_formula TEXT,
        status TEXT NOT NULL DEFAULT 'success',
        started_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        completed_at TIMESTAMPTZ,
        execution_time_ms BIGINT,
        error_message TEXT,
        created_by UUID,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_calculation_jobs_subproject 
        ON calculation_jobs(subproject_id);
      CREATE INDEX IF NOT EXISTS idx_calculation_jobs_status 
        ON calculation_jobs(status);
    `);
    console.log('✅ calculation_jobs table created');

    // ============================================================
    // 10. CREATE CALCULATION_RESULTS TABLE
    // ============================================================
    console.log('\n📈 Step 10: Creating calculation_results table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS calculation_results (
        result_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        job_id UUID NOT NULL REFERENCES calculation_jobs(job_id) ON DELETE CASCADE,
        calculation_step TEXT NOT NULL,
        step_order INTEGER NOT NULL,
        formula_used TEXT,
        input_values JSONB DEFAULT '{}',
        calculated_value NUMERIC NOT NULL,
        unit TEXT,
        confidence_level NUMERIC,
        uncertainty_range NUMRANGE,
        quality_score NUMERIC,
        validation_status TEXT DEFAULT 'pending',
        validation_notes TEXT,
        metadata JSONB,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_calculation_results_job 
        ON calculation_results(job_id);
    `);
    console.log('✅ calculation_results table created');

    // ============================================================
    // 11. CREATE CALCULATION_DATA_SOURCES TABLE
    // ============================================================
    console.log('\n🔗 Step 11: Creating calculation_data_sources table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS calculation_data_sources (
        source_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        job_id UUID NOT NULL REFERENCES calculation_jobs(job_id) ON DELETE CASCADE,
        source_type TEXT NOT NULL,
        source_reference TEXT NOT NULL,
        data_range_start TIMESTAMPTZ,
        data_range_end TIMESTAMPTZ,
        record_count INTEGER,
        aggregation_method TEXT,
        filters_applied JSONB DEFAULT '{}',
        data_quality_flags TEXT[],
        checksum TEXT,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_calculation_data_sources_job 
        ON calculation_data_sources(job_id);
    `);
    console.log('✅ calculation_data_sources table created');

    // ============================================================
    // 12. CREATE REPORTS TABLE
    // ============================================================
    console.log('\n📄 Step 12: Creating reports table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS reports (
        report_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id UUID NOT NULL REFERENCES projects(project_id),
        name TEXT NOT NULL,
        report_type TEXT NOT NULL,
        period_start DATE NOT NULL,
        period_end DATE NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        submitted_by UUID,
        submitted_at TIMESTAMP,
        carbon_reduction_claimed NUMERIC,
        methodology TEXT,
        content JSONB,
        attachments JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_reports_project_id 
        ON reports(project_id);
    `);
    console.log('✅ reports table created');

    // ============================================================
    // 13. CREATE VISUALIZATION_DATA_CACHE TABLE
    // ============================================================
    console.log('\n📊 Step 13: Creating visualization_data_cache table...');
    await client.query(`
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

      CREATE INDEX IF NOT EXISTS idx_visualization_cache_lookup 
        ON visualization_data_cache(tenant_id, project_id, subproject_id);

      COMMENT ON TABLE visualization_data_cache IS 
        'Stores cached visualization data fetched from S3 for improved performance';
    `);
    console.log('✅ visualization_data_cache table created');

    // ============================================================
    // 14. CREATE DEMO_REQUESTS TABLE
    // ============================================================
    console.log('\n📝 Step 14: Creating demo_requests table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS demo_requests (
        id SERIAL PRIMARY KEY,
        full_name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        organization_name VARCHAR(255) NOT NULL,
        designation VARCHAR(255) NOT NULL,
        phone_number VARCHAR(50),
        company_size VARCHAR(100),
        industry VARCHAR(255),
        demo_requirement TEXT,
        preferred_date VARCHAR(100),
        preferred_time VARCHAR(100),
        interested_features TEXT,
        current_challenges TEXT,
        budget VARCHAR(100),
        timeline VARCHAR(100),
        status VARCHAR(50) DEFAULT 'pending',
        admin_notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_demo_requests_email 
        ON demo_requests(email);
      CREATE INDEX IF NOT EXISTS idx_demo_requests_status 
        ON demo_requests(status);
      CREATE INDEX IF NOT EXISTS idx_demo_requests_created_at 
        ON demo_requests(created_at DESC);

      COMMENT ON TABLE demo_requests IS 
        'Stores demo request submissions from the landing page';
      COMMENT ON COLUMN demo_requests.status IS 
        'Status of demo request: pending, contacted, scheduled, completed, cancelled';
    `);
    console.log('✅ demo_requests table created');

    // ============================================================
    // COMMIT TRANSACTION
    // ============================================================
    await client.query('COMMIT');
    
    console.log('\n' + '=' .repeat(60));
    console.log('🎉 MASTER MIGRATION COMPLETED SUCCESSFULLY!\n');
    console.log('📋 Database Schema Summary:');
    console.log('   ✅ 14 tables created');
    console.log('   ✅ All indexes created');
    console.log('   ✅ All foreign keys established');
    console.log('   ✅ All triggers set up');
    console.log('\n📊 Tables Created:');
    console.log('   1.  tenants');
    console.log('   2.  user_tenants');
    console.log('   3.  projects');
    console.log('   4.  subprojects');
    console.log('   5.  s3_data');
    console.log('   6.  measurements (manual input)');
    console.log('   7.  file_upload_measurements (CSV upload)');
    console.log('   8.  calculation_jobs');
    console.log('   9.  calculation_results');
    console.log('   10. calculation_data_sources');
    console.log('   11. reports');
    console.log('   12. visualization_data_cache');
    console.log('   13. demo_requests');
    console.log('\n✨ Your database is ready to use!\n');

    return true;

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('\n❌ MIGRATION FAILED:', error.message);
    console.error(error);
    throw error;
  } finally {
    client.release();
  }
}

// If running this file directly
if (import.meta.url === `file://${process.argv[1]}`) {
  console.log('\n🎯 Running Master Migration Script...\n');
  
  runMasterMigration()
    .then(() => {
      console.log('✅ Migration script completed successfully!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('❌ Migration script failed:', error);
      process.exit(1);
    });
}

