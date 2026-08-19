/**
 * Migration: raw monitoring data batches (upload → DQA → aggregate → apply).
 *
 * - monitoring_batches — one uploaded raw file per GHG entry
 * - monitoring_readings — canonical long rows normalized from the file
 * - monitoring_mapping_profiles — reusable column → component input mapping
 * - monitoring_applied_inputs — audit of which aggregate filled which input
 *
 * Also extends preflight_runs so batch-scoped DQ runs share one status machine
 * with the existing project-snapshot runs.
 *
 * @see docs/monitoring-raw-data-dqa-plan.md
 */

import { query } from '../../config/dbConnection.js';

export const createMonitoringBatchTables = async () => {
  console.log('📦 Adding monitoring raw-data batch tables...');

  await query(`
    CREATE TABLE IF NOT EXISTS monitoring_mapping_profiles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL,
      local_project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      removal_template_id TEXT,
      rules JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_by TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS monitoring_mapping_profiles_project_idx
      ON monitoring_mapping_profiles (tenant_id, local_project_id, updated_at DESC);
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS monitoring_batches (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL,
      local_project_id TEXT NOT NULL,
      isometric_project_id TEXT,
      isometric_removal_id TEXT NOT NULL,
      period_start DATE,
      period_end DATE,
      filename TEXT,
      content_type TEXT,
      byte_size BIGINT,
      row_count INTEGER DEFAULT 0,
      column_count INTEGER DEFAULT 0,
      storage_key TEXT,
      column_profile JSONB DEFAULT '[]'::jsonb,
      timestamp_column TEXT,
      data_start TIMESTAMPTZ,
      data_end TIMESTAMPTZ,
      isometric_source_id TEXT,
      status TEXT NOT NULL DEFAULT 'uploaded',
      period_policy TEXT NOT NULL DEFAULT 'exclude',
      mapping_profile_id UUID REFERENCES monitoring_mapping_profiles(id) ON DELETE SET NULL,
      mapping_rules JSONB DEFAULT '[]'::jsonb,
      dq_run_id UUID,
      error_message TEXT,
      superseded_by UUID,
      created_by TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS monitoring_batches_entry_idx
      ON monitoring_batches (tenant_id, local_project_id, isometric_removal_id, created_at DESC);
  `);

  // Original bytes are retained so mapping can re-parse without a re-upload,
  // and so the file can be pushed to Isometric as an evidence source.
  await query(`
    CREATE TABLE IF NOT EXISTS monitoring_batch_files (
      batch_id UUID PRIMARY KEY REFERENCES monitoring_batches(id) ON DELETE CASCADE,
      filename TEXT,
      content_type TEXT,
      content BYTEA NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS monitoring_readings (
      id BIGSERIAL PRIMARY KEY,
      batch_id UUID NOT NULL REFERENCES monitoring_batches(id) ON DELETE CASCADE,
      tenant_id TEXT NOT NULL,
      local_project_id TEXT NOT NULL,
      measured_at TIMESTAMPTZ NOT NULL,
      parameter TEXT NOT NULL,
      value NUMERIC,
      unit TEXT,
      quality_flag TEXT,
      row_number INTEGER NOT NULL DEFAULT 0,
      in_period BOOLEAN NOT NULL DEFAULT TRUE,
      raw JSONB
    );
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS monitoring_readings_batch_param_idx
      ON monitoring_readings (batch_id, parameter, measured_at);
  `);

  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS monitoring_readings_unique_idx
      ON monitoring_readings (batch_id, parameter, measured_at, row_number);
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS monitoring_applied_inputs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL,
      local_project_id TEXT NOT NULL,
      batch_id UUID REFERENCES monitoring_batches(id) ON DELETE CASCADE,
      dq_run_id UUID,
      isometric_removal_id TEXT NOT NULL,
      component_id TEXT NOT NULL,
      input_key TEXT NOT NULL,
      datapoint_id TEXT,
      value NUMERIC,
      unit TEXT,
      aggregation TEXT,
      rows_used INTEGER DEFAULT 0,
      computation_hash TEXT,
      override_reason TEXT,
      applied_by TEXT,
      applied_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS monitoring_applied_inputs_entry_idx
      ON monitoring_applied_inputs (tenant_id, isometric_removal_id, applied_at DESC);
  `);

  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS monitoring_applied_inputs_hash_idx
      ON monitoring_applied_inputs (batch_id, component_id, input_key, computation_hash);
  `);

  // Batch-scoped DQ runs reuse preflight_runs so there is one status machine.
  await query(`
    ALTER TABLE preflight_runs
      ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'project_snapshot',
      ADD COLUMN IF NOT EXISTS batch_id UUID,
      ADD COLUMN IF NOT EXISTS dataset_kind TEXT NOT NULL DEFAULT 'certify_snapshot',
      ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'datasentinel';
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS preflight_runs_batch_idx
      ON preflight_runs (batch_id, created_at DESC)
      WHERE batch_id IS NOT NULL;
  `);

  console.log('  ✅ monitoring raw-data batch tables ready');
};

export default createMonitoringBatchTables;
