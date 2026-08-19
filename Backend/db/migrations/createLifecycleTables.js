/**
 * Migration: Create Unified Lifecycle + Parity Tables
 *
 * Phase 1 foundation of the MinRV Certify Parity Blueprint.
 *
 * Tables:
 *  - project_lifecycle_state   : one row per local project; current FSM stage
 *  - lifecycle_task            : per-sub-item rollup (LCA, Feedstock, Project Design, VVB, GHG, ...)
 *  - lifecycle_event_log       : append-only audit of every transition / task change
 *  - project_design_answers    : MinRV-native store for the 62 Certify project-design items
 *  - vvb_engagements           : MinRV-native VVB engagement + contract state
 *  - registry_issues           : mirror of Certify "Log of issues"
 *  - compliance_reports        : immutable compliance engine snapshots
 *  - isometric_feedstock_batches : local mirror of feedstock batches pushed to Certify
 */

import { query } from '../../config/dbConnection.js';

export const createLifecycleTables = async () => {
  console.log('🔁 Creating lifecycle + parity tables...');

  // 1. project_lifecycle_state --------------------------------------------------
  await query(`
    CREATE TABLE IF NOT EXISTS project_lifecycle_state (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      project_id TEXT NOT NULL,
      registry TEXT NOT NULL DEFAULT 'isometric',
      methodology TEXT NOT NULL DEFAULT 'ISO000000',
      stage TEXT NOT NULL DEFAULT 'draft'
        CHECK (stage IN ('draft','pre_screen','vvb_review','validated','awaiting_verification','verified','issued')),
      draft_total INT NOT NULL DEFAULT 0,
      draft_complete INT NOT NULL DEFAULT 0,
      pre_screen_total INT NOT NULL DEFAULT 0,
      pre_screen_complete INT NOT NULL DEFAULT 0,
      vvb_total INT NOT NULL DEFAULT 0,
      vvb_complete INT NOT NULL DEFAULT 0,
      verification_total INT NOT NULL DEFAULT 0,
      verification_complete INT NOT NULL DEFAULT 0,
      expected_credits NUMERIC,
      issued_credits NUMERIC,
      open_issues INT NOT NULL DEFAULT 0,
      last_stage_change_at TIMESTAMPTZ DEFAULT NOW(),
      last_synced_at TIMESTAMPTZ,
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (tenant_id, project_id)
    );
  `);
  console.log('  ✅ project_lifecycle_state ready');

  // 2. lifecycle_task -----------------------------------------------------------
  await query(`
    CREATE TABLE IF NOT EXISTS lifecycle_task (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      project_id TEXT NOT NULL,
      stage TEXT NOT NULL
        CHECK (stage IN ('draft','pre_screen','vvb_review','validated','awaiting_verification','verified','issued')),
      key TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','in_progress','complete','blocked','not_applicable','approved','rejected')),
      progress_total INT DEFAULT 1,
      progress_current INT DEFAULT 0,
      blocked_reason TEXT,
      assignee TEXT,
      deep_link TEXT,
      evidence JSONB DEFAULT '[]',
      metadata JSONB DEFAULT '{}',
      completed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (tenant_id, project_id, stage, key)
    );
  `);
  console.log('  ✅ lifecycle_task ready');

  // 3. lifecycle_event_log ------------------------------------------------------
  await query(`
    CREATE TABLE IF NOT EXISTS lifecycle_event_log (
      id BIGSERIAL PRIMARY KEY,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      project_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      actor TEXT,
      stage_from TEXT,
      stage_to TEXT,
      task_key TEXT,
      payload JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  console.log('  ✅ lifecycle_event_log ready');

  // 4. project_design_answers ---------------------------------------------------
  await query(`
    CREATE TABLE IF NOT EXISTS project_design_answers (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      project_id TEXT NOT NULL,
      methodology TEXT NOT NULL DEFAULT 'ISO000000',
      section TEXT NOT NULL,
      question_key TEXT NOT NULL,
      question_label TEXT,
      answer_type TEXT,
      answer_value JSONB,
      evidence_source_ids TEXT[],
      sync_status TEXT NOT NULL DEFAULT 'draft'
        CHECK (sync_status IN ('draft','synced','approved','rejected','needs_manual_sync')),
      isometric_item_id TEXT,
      reviewer_note TEXT,
      reviewer_status TEXT DEFAULT 'pending'
        CHECK (reviewer_status IN ('pending','approved','changes_requested')),
      reviewer_email TEXT,
      reviewer_at TIMESTAMPTZ,
      certify_deep_link TEXT,
      last_sync_error TEXT,
      last_sync_attempt_at TIMESTAMPTZ,
      answered_by TEXT,
      answered_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (tenant_id, project_id, question_key)
    );
  `);

  // Idempotent column adds for environments where the table already exists
  // without the new columns. Safe to run every boot.
  const pdaAlters = [
    `ALTER TABLE project_design_answers ADD COLUMN IF NOT EXISTS reviewer_status TEXT DEFAULT 'pending'
      CHECK (reviewer_status IN ('pending','approved','changes_requested'))`,
    `ALTER TABLE project_design_answers ADD COLUMN IF NOT EXISTS reviewer_email TEXT`,
    `ALTER TABLE project_design_answers ADD COLUMN IF NOT EXISTS reviewer_at TIMESTAMPTZ`,
    `ALTER TABLE project_design_answers ADD COLUMN IF NOT EXISTS certify_deep_link TEXT`,
    `ALTER TABLE project_design_answers ADD COLUMN IF NOT EXISTS last_sync_error TEXT`,
    `ALTER TABLE project_design_answers ADD COLUMN IF NOT EXISTS last_sync_attempt_at TIMESTAMPTZ`,
  ];
  for (const q of pdaAlters) {
    try { await query(q); } catch (e) { console.warn(`  ⚠️ pda alter warn: ${e.message}`); }
  }
  console.log('  ✅ project_design_answers ready');

  // 5. vvb_engagements ----------------------------------------------------------
  await query(`
    CREATE TABLE IF NOT EXISTS vvb_engagements (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      project_id TEXT NOT NULL,
      vvb_id TEXT,
      vvb_name TEXT NOT NULL,
      contact_email TEXT,
      contact_name TEXT,
      status TEXT NOT NULL DEFAULT 'requested'
        CHECK (status IN ('requested','contracted','validating','validated','verifying','verified','terminated')),
      contract_source_id TEXT,
      engagement_letter_url TEXT,
      isometric_engagement_id TEXT,
      notes TEXT,
      requested_at TIMESTAMPTZ DEFAULT NOW(),
      contracted_at TIMESTAMPTZ,
      validated_at TIMESTAMPTZ,
      verified_at TIMESTAMPTZ,
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  console.log('  ✅ vvb_engagements ready');

  // 6. registry_issues ----------------------------------------------------------
  await query(`
    CREATE TABLE IF NOT EXISTS registry_issues (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      project_id TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'isometric',
      external_id TEXT,
      title TEXT NOT NULL,
      body TEXT,
      severity TEXT DEFAULT 'info'
        CHECK (severity IN ('info','minor','major','critical')),
      status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open','responded','resolved','closed')),
      stage TEXT,
      related_task_key TEXT,
      raised_by TEXT,
      last_commented_at TIMESTAMPTZ,
      resolved_at TIMESTAMPTZ,
      thread JSONB DEFAULT '[]',
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  console.log('  ✅ registry_issues ready');

  // 7. compliance_reports -------------------------------------------------------
  await query(`
    CREATE TABLE IF NOT EXISTS compliance_reports (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      project_id TEXT NOT NULL,
      methodology TEXT NOT NULL DEFAULT 'ISO000000',
      scope TEXT NOT NULL,
      passed BOOLEAN NOT NULL DEFAULT false,
      hard_fail_count INT DEFAULT 0,
      soft_warning_count INT DEFAULT 0,
      rules JSONB NOT NULL DEFAULT '[]',
      snapshot JSONB NOT NULL DEFAULT '{}',
      evaluated_by TEXT,
      evaluated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  console.log('  ✅ compliance_reports ready');

  // 8. isometric_feedstock_batches ---------------------------------------------
  await query(`
    CREATE TABLE IF NOT EXISTS isometric_feedstock_batches (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      local_project_id TEXT NOT NULL,
      isometric_project_id TEXT,
      isometric_batch_id TEXT,
      feedstock_type_key TEXT NOT NULL,
      feedstock_type_name TEXT,
      mass_kg NUMERIC,
      moisture_content_pct NUMERIC,
      chain_of_custody_source_ids TEXT[],
      provenance JSONB DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft','synced','rejected')),
      sync_error TEXT,
      last_synced_at TIMESTAMPTZ,
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  console.log('  ✅ isometric_feedstock_batches ready');

  // 9. Sandbox flag on project_lifecycle_state ---------------------------------
  // Enables the sandbox admin controls (self-approve lifecycle advance,
  // sandbox banner, etc.) on test projects without leaking into production.
  const plsAlters = [
    `ALTER TABLE project_lifecycle_state ADD COLUMN IF NOT EXISTS is_sandbox BOOLEAN NOT NULL DEFAULT FALSE`,
    `ALTER TABLE project_lifecycle_state ADD COLUMN IF NOT EXISTS sandbox_marked_by TEXT`,
    `ALTER TABLE project_lifecycle_state ADD COLUMN IF NOT EXISTS sandbox_marked_at TIMESTAMPTZ`,
  ];
  for (const q of plsAlters) {
    try { await query(q); } catch (e) { console.warn(`  ⚠️ pls alter warn: ${e.message}`); }
  }
  console.log('  ✅ project_lifecycle_state sandbox columns ready');

  // 10. pending_attributions ----------------------------------------------------
  // Queue for Isometric removal<->component attributions that Certify refused
  // because the project is still in draft/pre_screen. Replayed automatically
  // after a successful sandbox-advance to pre_screen.
  await query(`
    CREATE TABLE IF NOT EXISTS pending_attributions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      project_id TEXT NOT NULL,
      isometric_project_id TEXT,
      removal_id TEXT NOT NULL,
      components JSONB NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued','applied','failed')),
      attempts INT NOT NULL DEFAULT 0,
      last_error TEXT,
      last_attempt_at TIMESTAMPTZ,
      applied_at TIMESTAMPTZ,
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  console.log('  ✅ pending_attributions ready');

  // 11. isometric_issuances_mirror ---------------------------------------------
  // Local mirror of Certify Registry issuances for a project, refreshed by
  // the issuance poller every 60s. Lets Registry Hub render instantly without
  // hitting Certify on every pageview.
  await query(`
    CREATE TABLE IF NOT EXISTS isometric_issuances_mirror (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      project_id TEXT NOT NULL,
      isometric_project_id TEXT NOT NULL,
      certify_issuance_id TEXT NOT NULL,
      tonnes NUMERIC,
      vintage_year INT,
      issued_at TIMESTAMPTZ,
      raw JSONB DEFAULT '{}',
      first_seen_at TIMESTAMPTZ DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (tenant_id, project_id, certify_issuance_id)
    );
  `);
  console.log('  ✅ isometric_issuances_mirror ready');

  // 12. isometric_credit_batches_mirror -----------------------------------------
  await query(`
    CREATE TABLE IF NOT EXISTS isometric_credit_batches_mirror (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      project_id TEXT NOT NULL,
      certify_issuance_id TEXT,
      certify_batch_id TEXT NOT NULL,
      credits NUMERIC,
      vintage_year INT,
      status TEXT,
      url TEXT,
      raw JSONB DEFAULT '{}',
      first_seen_at TIMESTAMPTZ DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (tenant_id, project_id, certify_batch_id)
    );
  `);
  console.log('  ✅ isometric_credit_batches_mirror ready');

  // Indexes ---------------------------------------------------------------------
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_lifecycle_state_project ON project_lifecycle_state(tenant_id, project_id);',
    'CREATE INDEX IF NOT EXISTS idx_lifecycle_task_project ON lifecycle_task(tenant_id, project_id);',
    'CREATE INDEX IF NOT EXISTS idx_lifecycle_task_stage ON lifecycle_task(tenant_id, project_id, stage);',
    'CREATE INDEX IF NOT EXISTS idx_lifecycle_event_project ON lifecycle_event_log(tenant_id, project_id, created_at DESC);',
    'CREATE INDEX IF NOT EXISTS idx_pda_project ON project_design_answers(tenant_id, project_id);',
    'CREATE INDEX IF NOT EXISTS idx_vvb_project ON vvb_engagements(tenant_id, project_id);',
    'CREATE INDEX IF NOT EXISTS idx_issues_project ON registry_issues(tenant_id, project_id, status);',
    'CREATE INDEX IF NOT EXISTS idx_compliance_project ON compliance_reports(tenant_id, project_id, evaluated_at DESC);',
    'CREATE INDEX IF NOT EXISTS idx_feedstock_project ON isometric_feedstock_batches(tenant_id, local_project_id);',
    'CREATE INDEX IF NOT EXISTS idx_pending_attr_project ON pending_attributions(tenant_id, project_id, status);',
    'CREATE INDEX IF NOT EXISTS idx_issuance_mirror_project ON isometric_issuances_mirror(tenant_id, project_id, issued_at DESC);',
    'CREATE INDEX IF NOT EXISTS idx_batch_mirror_project ON isometric_credit_batches_mirror(tenant_id, project_id);',
  ];
  for (const q of indexes) {
    try { await query(q); } catch (e) { console.warn(`  ⚠️ index warn: ${e.message}`); }
  }

  console.log('🔁 Lifecycle + parity tables ready');
};
