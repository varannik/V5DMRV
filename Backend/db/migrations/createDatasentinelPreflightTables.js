/**
 * Migration: DataSentinel project link + preflight_runs persistence.
 *
 * - projects.datasentinel_project_id — Platform DQ project UUID
 * - projects.datasentinel_rules_seeded_at — when default rules were seeded
 * - preflight_runs — last/queued Platform DQA runs for Certify Pre-flight
 */

import { query } from '../../config/dbConnection.js';

export const createDatasentinelPreflightTables = async () => {
  console.log('🔬 Adding DataSentinel / preflight tables...');

  await query(`
    ALTER TABLE projects
      ADD COLUMN IF NOT EXISTS datasentinel_project_id UUID,
      ADD COLUMN IF NOT EXISTS datasentinel_rules_seeded_at TIMESTAMPTZ;
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS preflight_runs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL,
      local_project_id TEXT NOT NULL,
      period_key TEXT NOT NULL DEFAULT 'current',
      status TEXT NOT NULL DEFAULT 'queued',
      datasentinel_project_id UUID,
      dataset_id UUID,
      run_id UUID,
      gate_passed BOOLEAN,
      readiness_score DOUBLE PRECISION,
      dimension_scores JSONB DEFAULT '{}'::jsonb,
      high_violation_count INTEGER DEFAULT 0,
      critical_violation_count INTEGER DEFAULT 0,
      total_violations INTEGER DEFAULT 0,
      report_json JSONB,
      violations_json JSONB,
      error_message TEXT,
      started_at TIMESTAMPTZ DEFAULT NOW(),
      completed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS preflight_runs_project_period_idx
      ON preflight_runs (tenant_id, local_project_id, period_key, created_at DESC);
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS preflight_runs_run_id_idx
      ON preflight_runs (run_id)
      WHERE run_id IS NOT NULL;
  `);

  console.log('  ✅ DataSentinel / preflight tables ready');
};

export default createDatasentinelPreflightTables;
