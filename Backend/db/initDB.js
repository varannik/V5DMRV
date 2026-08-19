import { query } from '../config/dbConnection.js';
import { addCreatedByColumns } from './migrations/addCreatedByColumns.js';
import { addRegistryAndMethodologyColumns } from './migrations/addRegistryAndMethodology.js';
import { createFileUploadTable } from './migrations/createFileUploadTable.js';
import { createComplianceTables } from './migrations/createComplianceTables.js';
import { createIsometricTables } from './migrations/createIsometricTables.js';
import { createPuroTables } from './migrations/createPuroTables.js';
import { createDocumentManagementTable } from './migrations/createDocumentManagementTable.js';
import { createLifecycleTables } from './migrations/createLifecycleTables.js';
// `createIntelligentParametersTable.js` exposes `up()` — it is the only
// intelligent-parameter migration that is safe to run inline (standalone
// scripts like createVisualizationCacheTable.js call pgPool.end() and must
// not be invoked from inside the server boot sequence).
import { up as createIntelligentParametersTable } from './migrations/createIntelligentParametersTable.js';
import { createBuyerPortfolioTable } from './migrations/createBuyerPortfolioTable.js';
import { createProjectCertifyColumns } from './migrations/createProjectCertifyColumns.js';
import { createDatasentinelPreflightTables } from './migrations/createDatasentinelPreflightTables.js';
import { createMonitoringBatchTables } from './migrations/createMonitoringBatchTables.js';

export const safeInitializeDatabase = async () => {
  try {
    console.log('Starting safe database initialization...');

    await query('CREATE EXTENSION IF NOT EXISTS "pgcrypto";');
    console.log('Extensions enabled');

    await query(`
      CREATE TABLE IF NOT EXISTS tenants (
          tenant_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          industry TEXT NOT NULL UNIQUE,
          company_name TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('tenants table ready');

    try {
      await query(
        `INSERT INTO tenants (tenant_id, industry, company_name)
         VALUES ('00000000-0000-0000-0000-000000000000', '__system_default__', 'Default Tenant')
         ON CONFLICT (tenant_id) DO NOTHING`,
      );
      console.log('default tenant row ready');
    } catch (e) {
      console.warn(`Warning: Could not seed default tenant: ${e.message}`);
    }
      await query(`
        CREATE TABLE IF NOT EXISTS user_tenants (
            id SERIAL PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            tenant_id UUID REFERENCES tenants(tenant_id),
            role TEXT,
            full_name TEXT,
            first_name VARCHAR(100),
            last_name VARCHAR(100),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
      `);
    console.log('user_tenants table ready');

    await query(`
      CREATE TABLE IF NOT EXISTS projects (
          project_id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
          tenant_id UUID NOT NULL,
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
          is_deleted BOOLEAN DEFAULT FALSE
      );
    `);
    console.log('projects table ready');

    await query(`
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
    `);
    console.log('subprojects table ready with is_deleted column');

    await query(` 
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
   `);
    console.log('s3 table ready');

    await query(`
        CREATE TABLE IF NOT EXISTS measurements (
          measurement_id uuid,
          subproject_id uuid NOT NULL REFERENCES subprojects(subproject_id),
          "timestamp" timestamptz NOT NULL,
          parameter text NOT NULL,
          value text NOT NULL,
          unit text NOT NULL,
          quality_flag text DEFAULT 'good',
          uncertainty numeric,
          metadata jsonb,
          created_at timestamp DEFAULT current_timestamp,
          updated_at timestamp DEFAULT current_timestamp,
          PRIMARY KEY (measurement_id, "timestamp"),
          UNIQUE (subproject_id, parameter, "timestamp")
      );
  `);
    console.log("measurements table ready");

    await query(`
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
    `);
    console.log('calculation_jobs table ready');

    await query(`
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
    `);
    console.log('calculation_results table ready');

    await query(`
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
    `);
    console.log('calculation_data_sources table ready');

    await query(`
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
    `);
    console.log('reports table ready');

    // Create indexes
      const indexes = [
        'CREATE INDEX IF NOT EXISTS idx_measurements_subproject_timestamp ON measurements(subproject_id, "timestamp");',
        'CREATE INDEX IF NOT EXISTS idx_measurements_parameter ON measurements(parameter);',
        'CREATE INDEX IF NOT EXISTS idx_calculation_jobs_status ON calculation_jobs(status);',
        'CREATE INDEX IF NOT EXISTS idx_calculation_results_job ON calculation_results(job_id);',
        'CREATE INDEX IF NOT EXISTS idx_calculation_jobs_subproject ON calculation_jobs(subproject_id);'
      ];

      for (const indexQuery of indexes) {
        try {
          await query(indexQuery);
        } catch (e) {
          console.warn(`Warning: Could not create index: ${e.message}`);
        }
      }

      // ✅ ADD THIS SECTION - User Isolation Migration
    try {
      await addCreatedByColumns();
    } catch (error) {
      console.warn('Warning: Could not add created_by columns:', error.message);
    }

    // ✅ ADD THIS SECTION - Registry and Methodology Migration
    try {
      await addRegistryAndMethodologyColumns();
    } catch (error) {
      console.warn('Warning: Could not add registry and methodology columns:', error.message);
    }

    // ✅ ADD THIS SECTION - File Upload Table Migration
    try {
      await createFileUploadTable();
    } catch (error) {
      console.warn('Warning: Could not create file_upload_measurements table:', error.message);
    }

    // ✅ ADD THIS SECTION - Compliance Tables Migration
    try {
      await createComplianceTables();
    } catch (error) {
      console.warn('Warning: Could not create compliance tables:', error.message);
    }

    // ✅ ADD THIS SECTION - Isometric Integration Tables Migration
    try {
      await createIsometricTables();
    } catch (error) {
      console.warn('Warning: Could not create Isometric tables:', error.message);
    }

    // Puro.earth dMRV Connect tables
    try {
      await createPuroTables();
    } catch (error) {
      console.warn('Warning: Could not create Puro tables:', error.message);
    }

    // ✅ ADD THIS SECTION - Document Management Table
    try {
      await createDocumentManagementTable();
    } catch (error) {
      console.warn('Warning: Could not create document management table:', error.message);
    }

    // Certify Parity - Lifecycle, Project Design, VVB, Issues, Compliance, Feedstock
    try {
      await createLifecycleTables();
    } catch (error) {
      console.warn('Warning: Could not create lifecycle tables:', error.message);
    }

    // Intelligent parameters — stores methodology-driven AI predictions.
    try {
      await createIntelligentParametersTable();
    } catch (error) {
      console.warn('Warning: Could not create intelligent_parameters table:', error.message);
    }

    // Buyer-facing shareable portfolio tokens.
    try {
      await createBuyerPortfolioTable();
    } catch (error) {
      console.warn('Warning: Could not create buyer_portfolios table:', error.message);
    }

    // Certify-shaped project columns (pathway, protocol_*, selected_modules,
    // certify_link_status). Powers the Isometric-mirrored project create flow.
    try {
      await createProjectCertifyColumns();
    } catch (error) {
      console.warn('Warning: Could not add Certify columns to projects table:', error.message);
    }

    // DataSentinel DQ project link + preflight_runs persistence.
    try {
      await createDatasentinelPreflightTables();
    } catch (error) {
      console.warn('Warning: Could not create DataSentinel preflight tables:', error.message);
    }

    // Raw monitoring batches — must run after preflight_runs exists (it is altered).
    try {
      await createMonitoringBatchTables();
    } catch (error) {
      console.warn('Warning: Could not create monitoring batch tables:', error.message);
    }

    console.log('Database initialization completed successfully!');
    return true;

  } catch (error) {
    console.error('Error during database initialization:', error);
    throw error;
  }
};