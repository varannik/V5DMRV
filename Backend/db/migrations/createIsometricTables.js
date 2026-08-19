/**
 * Migration: Create Isometric Integration Tables
 * 
 * Creates tables for:
 * - isometric_credentials: Encrypted access tokens and client secrets per tenant
 * - isometric_project_mapping: Maps local project IDs to Isometric project IDs (prj_*)
 * - isometric_sources: Tracks uploaded source documents with Isometric source IDs
 * - isometric_datapoints: Maps local parameters to Isometric datapoint IDs
 * - isometric_components: Tracks submitted components with Isometric IDs
 * - isometric_removals: Tracks removals with CO2e quantities
 * - isometric_ghg_statements: Tracks GHG statements with status
 * - isometric_credit_batches: Cached credit batch data from Registry API
 */

import { query } from '../../config/dbConnection.js';

export const createIsometricTables = async () => {
  console.log('🔗 Creating Isometric integration tables...');

  // 1. Isometric Credentials
  await query(`
    CREATE TABLE IF NOT EXISTS isometric_credentials (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'production')),
      access_token TEXT NOT NULL,
      client_secret TEXT NOT NULL,
      organisation_id TEXT,
      organisation_name TEXT,
      supplier_id TEXT,
      is_active BOOLEAN DEFAULT true,
      last_verified_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(tenant_id, environment)
    );
  `);
  console.log('  ✅ isometric_credentials table ready');
  try {
    await query(`ALTER TABLE isometric_credentials ADD COLUMN IF NOT EXISTS token_generated_at TIMESTAMPTZ;`);
  } catch (e) {
    console.warn(`  ⚠️ isometric_credentials token_generated_at: ${e.message}`);
  }

  // Nil UUID used by resolveTenantId when auth has no tenant — must exist for FK inserts
  try {
    await query(
      `INSERT INTO tenants (tenant_id, industry, company_name)
       VALUES ('00000000-0000-0000-0000-000000000000', '__system_default__', 'Default Tenant')
       ON CONFLICT (tenant_id) DO NOTHING`,
    );
    console.log('  ✅ default tenant row ready');
  } catch (e) {
    console.warn(`  ⚠️ default tenant seed: ${e.message}`);
  }

  // 2. Isometric Project Mapping
  await query(`
    CREATE TABLE IF NOT EXISTS isometric_project_mapping (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      local_project_id UUID NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
      isometric_project_id TEXT NOT NULL,
      isometric_project_name TEXT,
      isometric_project_status TEXT,
      isometric_pathway TEXT,
      isometric_supplier_id TEXT,
      last_synced_at TIMESTAMP,
      sync_direction TEXT DEFAULT 'bidirectional' CHECK (sync_direction IN ('local_to_isometric', 'isometric_to_local', 'bidirectional')),
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(tenant_id, local_project_id),
      UNIQUE(tenant_id, isometric_project_id)
    );
  `);
  console.log('  ✅ isometric_project_mapping table ready');

  // 3. Isometric Sources (Evidence Documents)
  await query(`
    CREATE TABLE IF NOT EXISTS isometric_sources (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      local_project_id UUID REFERENCES projects(project_id) ON DELETE SET NULL,
      isometric_source_id TEXT NOT NULL,
      source_type TEXT,
      filename TEXT,
      content_type TEXT,
      upload_status TEXT DEFAULT 'pending' CHECK (upload_status IN ('pending', 'uploaded', 'failed')),
      presigned_url TEXT,
      presigned_url_expires_at TIMESTAMP,
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log('  ✅ isometric_sources table ready');

  // 4. Isometric Datapoints
  await query(`
    CREATE TABLE IF NOT EXISTS isometric_datapoints (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      local_project_id UUID REFERENCES projects(project_id) ON DELETE SET NULL,
      local_parameter_name TEXT,
      isometric_datapoint_id TEXT NOT NULL,
      quantity_kind TEXT,
      unit TEXT,
      value NUMERIC,
      standard_deviation NUMERIC,
      source_ids TEXT[],
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log('  ✅ isometric_datapoints table ready');

  // 5. Isometric Components
  await query(`
    CREATE TABLE IF NOT EXISTS isometric_components (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      local_project_id UUID REFERENCES projects(project_id) ON DELETE SET NULL,
      isometric_component_id TEXT NOT NULL,
      component_blueprint_key TEXT,
      component_name TEXT,
      co2e_kg NUMERIC,
      co2e_with_uncertainty_kg NUMERIC,
      flux_type TEXT CHECK (flux_type IN ('emission', 'removal', 'avoided_emission', 'counterfactual')),
      datapoint_ids TEXT[],
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log('  ✅ isometric_components table ready');

  // 6. Isometric Removals
  await query(`
    CREATE TABLE IF NOT EXISTS isometric_removals (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      local_project_id UUID REFERENCES projects(project_id) ON DELETE SET NULL,
      isometric_removal_id TEXT NOT NULL,
      isometric_project_id TEXT,
      removal_template_id TEXT,
      vintage_start DATE,
      vintage_end DATE,
      co2e_removed_kg NUMERIC,
      co2e_removed_with_uncertainty_kg NUMERIC,
      status TEXT DEFAULT 'draft',
      component_ids TEXT[],
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log('  ✅ isometric_removals table ready');

  // 7. Isometric GHG Statements
  await query(`
    CREATE TABLE IF NOT EXISTS isometric_ghg_statements (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      local_project_id UUID REFERENCES projects(project_id) ON DELETE SET NULL,
      isometric_statement_id TEXT NOT NULL,
      isometric_project_id TEXT,
      reporting_period_start DATE,
      reporting_period_end DATE,
      status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'awaiting_verification', 'under_verification', 'verified', 'credits_issued', 'rejected', 'failed_verification')),
      submitted_at TIMESTAMP,
      verified_at TIMESTAMP,
      removal_ids TEXT[],
      report_url TEXT,
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log('  ✅ isometric_ghg_statements table ready');

  // 8. Isometric Credit Batches (cached from Registry API)
  await query(`
    CREATE TABLE IF NOT EXISTS isometric_credit_batches (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      isometric_credit_batch_id TEXT NOT NULL,
      serial_number TEXT,
      status TEXT,
      credits NUMERIC,
      credit_kgs NUMERIC,
      issued_at TIMESTAMP,
      retired_at TIMESTAMP,
      delivered_at TIMESTAMP,
      sequestered_on DATE,
      country_of_issue TEXT,
      supplier_id TEXT,
      project_id TEXT,
      owner_org_id TEXT,
      owner_org_name TEXT,
      gross_carbon_removed_kg NUMERIC,
      net_carbon_removed_kg NUMERIC,
      emissions_kg NUMERIC,
      counterfactuals_kg NUMERIC,
      losses_kg NUMERIC,
      last_synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(tenant_id, isometric_credit_batch_id)
    );
  `);
  console.log('  ✅ isometric_credit_batches table ready');

  // Create indexes for performance
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_iso_cred_tenant ON isometric_credentials(tenant_id);',
    'CREATE INDEX IF NOT EXISTS idx_iso_proj_map_tenant ON isometric_project_mapping(tenant_id);',
    'CREATE INDEX IF NOT EXISTS idx_iso_proj_map_local ON isometric_project_mapping(local_project_id);',
    'CREATE INDEX IF NOT EXISTS idx_iso_proj_map_iso ON isometric_project_mapping(isometric_project_id);',
    'CREATE INDEX IF NOT EXISTS idx_iso_sources_tenant ON isometric_sources(tenant_id);',
    'CREATE INDEX IF NOT EXISTS idx_iso_sources_project ON isometric_sources(local_project_id);',
    'CREATE INDEX IF NOT EXISTS idx_iso_datapoints_tenant ON isometric_datapoints(tenant_id);',
    'CREATE INDEX IF NOT EXISTS idx_iso_datapoints_project ON isometric_datapoints(local_project_id);',
    'CREATE INDEX IF NOT EXISTS idx_iso_components_tenant ON isometric_components(tenant_id);',
    'CREATE INDEX IF NOT EXISTS idx_iso_removals_tenant ON isometric_removals(tenant_id);',
    'CREATE INDEX IF NOT EXISTS idx_iso_ghg_tenant ON isometric_ghg_statements(tenant_id);',
    'CREATE INDEX IF NOT EXISTS idx_iso_ghg_status ON isometric_ghg_statements(status);',
    'CREATE INDEX IF NOT EXISTS idx_iso_credits_tenant ON isometric_credit_batches(tenant_id);',
    'CREATE INDEX IF NOT EXISTS idx_iso_credits_serial ON isometric_credit_batches(serial_number);',
  ];

  for (const indexQuery of indexes) {
    try {
      await query(indexQuery);
    } catch (e) {
      console.warn(`  ⚠️ Index warning: ${e.message}`);
    }
  }

  // Migrate: expand status CHECK constraint to include Isometric-native values
  try {
    await query(`
      ALTER TABLE isometric_ghg_statements
      DROP CONSTRAINT IF EXISTS isometric_ghg_statements_status_check;
    `);
    await query(`
      ALTER TABLE isometric_ghg_statements
      ADD CONSTRAINT isometric_ghg_statements_status_check
      CHECK (status IN ('draft', 'submitted', 'awaiting_verification', 'under_verification', 'verified', 'credits_issued', 'rejected', 'failed_verification'));
    `);
    console.log('  ✅ isometric_ghg_statements status constraint updated');
  } catch (e) {
    console.warn(`  ⚠️ Status constraint migration: ${e.message}`);
  }

  // 9. LCA Template Input Values — persists user-entered LCA values across sessions
  await query(`
    CREATE TABLE IF NOT EXISTS lca_template_input_values (
      id SERIAL PRIMARY KEY,
      isometric_project_id TEXT NOT NULL,
      template_id TEXT NOT NULL,
      rtc_id TEXT NOT NULL,
      input_key TEXT NOT NULL,
      magnitude DOUBLE PRECISION NOT NULL,
      unit TEXT,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(isometric_project_id, rtc_id, input_key)
    );
  `);
  console.log('  ✅ lca_template_input_values table ready');

  // 10. User State — persists frontend state (intelligent params, submission progress) to DB
  await query(`
    CREATE TABLE IF NOT EXISTS user_state (
      id SERIAL PRIMARY KEY,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      state_key TEXT NOT NULL,
      project_id TEXT DEFAULT '__none__',
      state_value JSONB NOT NULL DEFAULT '{}',
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(tenant_id, state_key, project_id)
    );
  `);
  console.log('  ✅ user_state table ready');

  // 11. Audit Logs — tracks all critical DMRV actions for compliance
  // The table may already exist with a different schema from complianceController
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        user_id TEXT,
        action TEXT NOT NULL,
        entity_type TEXT,
        entity_id TEXT,
        old_value JSONB,
        new_value JSONB,
        ip_address TEXT,
        user_agent TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    // Add columns that may be missing from the original schema
    try { await query(`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';`); } catch {}
    try { await query(`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS details JSONB DEFAULT '{}';`); } catch {}
    try { await query(`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();`); } catch {}
    await query(`CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant ON audit_logs (tenant_id, created_at DESC);`);
    await query(`CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action);`);
    console.log('  ✅ audit_logs table ready');
  } catch (e) {
    console.warn(`  ⚠️ audit_logs table: ${e.message}`);
  }

  // Webhook Subscriptions
  await query(`
    CREATE TABLE IF NOT EXISTS webhook_subscriptions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      event_type TEXT NOT NULL,
      url TEXT NOT NULL,
      secret TEXT NOT NULL,
      is_active BOOLEAN DEFAULT true,
      description TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_webhook_tenant_event ON webhook_subscriptions(tenant_id, event_type);`);
  console.log('  ✅ webhook_subscriptions table ready');

  // Webhook Delivery Log
  await query(`
    CREATE TABLE IF NOT EXISTS webhook_deliveries (
      id SERIAL PRIMARY KEY,
      subscription_id UUID REFERENCES webhook_subscriptions(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      payload JSONB NOT NULL DEFAULT '{}',
      response_status INT,
      response_body TEXT,
      attempts INT DEFAULT 0,
      delivered_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_webhook_delivery_sub ON webhook_deliveries(subscription_id, created_at DESC);`);
  console.log('  ✅ webhook_deliveries table ready');

  // Geochemistry Samples
  await query(`
    CREATE TABLE IF NOT EXISTS geochemistry_samples (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      project_id TEXT NOT NULL,
      sample_date DATE NOT NULL,
      sample_type TEXT NOT NULL CHECK (sample_type IN ('TGA', 'XRD', 'FTIR', 'TCA')),
      feedstock_batch TEXT,
      total_carbon_pct NUMERIC,
      inorganic_carbon_pct NUMERIC,
      carbonate_fraction JSONB DEFAULT '{}',
      mineralization_rate NUMERIC,
      replicates INT DEFAULT 1,
      rsd_pct NUMERIC,
      lab_name TEXT,
      lab_accreditation TEXT,
      notes TEXT DEFAULT '',
      raw_data JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_geochem_project ON geochemistry_samples(tenant_id, project_id, sample_date DESC);`);
  console.log('  ✅ geochemistry_samples table ready');

  console.log('🔗 Isometric integration tables created successfully!');
};
