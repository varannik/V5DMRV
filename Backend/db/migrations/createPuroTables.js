/**
 * Migration: Puro.earth dMRV Connect tables
 *
 * - puro_credentials: tenant Partner Client Secret (pcs_) + Access Token (poa_)
 * - puro_facility_cache: optional cached facilities
 * - puro_id_mappings: local ↔ Puro evidence / field value IDs
 * - puro_audit_submissions: local audit-package submission rows
 */

import { query } from '../../config/dbConnection.js';

export const createPuroTables = async () => {
  console.log('🔗 Creating Puro dMRV Connect tables...');

  await query(`
    CREATE TABLE IF NOT EXISTS puro_credentials (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      partner_client_secret TEXT,
      access_token TEXT,
      redeemed_at TIMESTAMPTZ,
      meta JSONB DEFAULT '{}',
      is_active BOOLEAN DEFAULT true,
      last_verified_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(tenant_id)
    );
  `);
  console.log('  ✅ puro_credentials table ready');

  await query(`
    CREATE TABLE IF NOT EXISTS puro_facility_cache (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      facility_id TEXT NOT NULL,
      label TEXT,
      payload JSONB DEFAULT '{}',
      synced_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(tenant_id, facility_id)
    );
  `);
  console.log('  ✅ puro_facility_cache table ready');

  await query(`
    CREATE TABLE IF NOT EXISTS puro_id_mappings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      mapping_type TEXT NOT NULL,
      local_id TEXT NOT NULL,
      puro_id TEXT NOT NULL,
      monitoring_period_id TEXT,
      meta JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(tenant_id, mapping_type, local_id)
    );
  `);
  console.log('  ✅ puro_id_mappings table ready');

  await query(`
    CREATE TABLE IF NOT EXISTS puro_audit_submissions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      facility_id TEXT NOT NULL,
      monitoring_period_id TEXT,
      audit_package_id TEXT,
      status TEXT DEFAULT 'pending',
      subjects JSONB DEFAULT '[]',
      payload JSONB DEFAULT '{}',
      last_polled_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log('  ✅ puro_audit_submissions table ready');

  await query(
    'CREATE INDEX IF NOT EXISTS idx_puro_cred_tenant ON puro_credentials(tenant_id);',
  );
  await query(
    'CREATE INDEX IF NOT EXISTS idx_puro_facility_tenant ON puro_facility_cache(tenant_id);',
  );
  await query(
    'CREATE INDEX IF NOT EXISTS idx_puro_audit_tenant ON puro_audit_submissions(tenant_id);',
  );

  console.log('✅ Puro tables ready');
};
