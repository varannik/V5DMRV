/**
 * Stakeholder demo seed — two sandbox Isometric projects per tenant:
 *
 *   A) "Demo — Verified Success"     — full submit path, lifecycle at issued
 *   B) "Demo — VVB Rework Required"  — submission attempted, open VVB issues
 *
 * Idempotent: safe to run on every backend boot (ECS deploy). Controlled by
 * SEED_STAKEHOLDER_DEMO (default ON when NODE_ENV !== 'production').
 */

import { v5 as uuidv5 } from 'uuid';
import { query } from '../config/dbConnection.js';
import lifecycleService from '../service/lifecycleService.js';
import logger from '../logger.js';
import { STAKEHOLDER_DEMO_ISOMETRIC_IDS } from '../service/stakeholderDemoGuard.js';

const DEMO_NS = '8f4e3c2a-9b1d-4e6f-a7c8-1d2e3f4a5b6c';

const DEMO = {
  success: {
    role: 'stakeholder_success',
    name: 'Demo — Verified Success',
    description:
      'Stakeholder demo: dMRV data submitted to Isometric, VVB verification complete, sandbox credits issued.',
    subprojectName: 'Monitoring Period Q3 2025',
    lifecycleStage: 'issued',
    ghgStatus: 'verified',
    verificationStatus: 'verified',
    projectStatus: 'active',
  },
  rework: {
    role: 'stakeholder_rework',
    name: 'Demo — VVB Rework Required',
    description:
      'Stakeholder demo: GHG statement submitted; VVB raised issues — refine monitoring data and resubmit.',
    subprojectName: 'Monitoring Period Q4 2025',
    lifecycleStage: 'awaiting_verification',
    ghgStatus: 'failed_verification',
    verificationStatus: 'in_review',
    projectStatus: 'active',
  },
};

export function isStakeholderDemoSeedEnabled() {
  const flag = String(process.env.SEED_STAKEHOLDER_DEMO ?? '').trim().toLowerCase();
  if (flag === 'false' || flag === '0' || flag === 'no') return false;
  // Default ON (including AWS ECS where NODE_ENV=production) unless explicitly disabled.
  return true;
}

function demoProjectId(tenantId, role) {
  return uuidv5(`${role}:${tenantId}`, DEMO_NS);
}

function demoSubprojectId(tenantId, role) {
  return uuidv5(`sub:${role}:${tenantId}`, DEMO_NS);
}

function demoIsoProjectId(role) {
  return role === DEMO.success.role
    ? STAKEHOLDER_DEMO_ISOMETRIC_IDS.success
    : STAKEHOLDER_DEMO_ISOMETRIC_IDS.rework;
}

function demoGhgStatementId(tenantId, role) {
  return `ghs_demo_${role.slice(-7)}_${tenantId.slice(0, 8)}`;
}

async function upsertProject(tenantId, role, spec) {
  const projectId = demoProjectId(tenantId, role);
  const metadata = {
    demo_seed: true,
    demo_role: role,
    isometric_project_id: demoIsoProjectId(role),
    stakeholder_demo: true,
  };

  await query(
    `INSERT INTO projects (
       project_id, tenant_id, name, description, project_type, location,
       start_date, end_date, expected_carbon_reduction, status, verification_status,
       metadata, created_by, registry, methodology, pathway, protocol_slug,
       protocol_version, protocol_name, country_code, certify_link_status
     ) VALUES (
       $1, $2, $3, $4, 'carbon_removal', 'UAE',
       DATE '2025-01-01', DATE '2025-12-31', 5000, $5, $6,
       $7::jsonb, NULL, 'isometric', 'ISO000000', 'carbon_dioxide_removal',
       'biochar', '1.0', 'Biochar Carbon Removal', 'AE', 'linked'
     )
     ON CONFLICT (project_id) DO UPDATE SET
       name = EXCLUDED.name,
       description = EXCLUDED.description,
       status = EXCLUDED.status,
       verification_status = EXCLUDED.verification_status,
       metadata = EXCLUDED.metadata,
       registry = EXCLUDED.registry,
       methodology = EXCLUDED.methodology,
       is_deleted = FALSE,
       updated_at = CURRENT_TIMESTAMP`,
    [
      projectId,
      tenantId,
      spec.name,
      spec.description,
      spec.projectStatus,
      spec.verificationStatus,
      JSON.stringify(metadata),
    ],
  );

  const subprojectId = demoSubprojectId(tenantId, role);
  await query(
    `INSERT INTO subprojects (
       subproject_id, tenant_id, project_id, name, description, subproject_type, status, is_deleted
     ) VALUES ($1, $2, $3, $4, $5, 'monitoring_period', 'active', FALSE)
     ON CONFLICT (subproject_id) DO UPDATE SET
       name = EXCLUDED.name,
       description = EXCLUDED.description,
       is_deleted = FALSE,
       updated_at = CURRENT_TIMESTAMP`,
    [subprojectId, tenantId, projectId, spec.subprojectName, spec.description],
  );

  return { projectId, subprojectId };
}

async function upsertIsometricMapping(tenantId, projectId, role, spec) {
  const isoProjectId = demoIsoProjectId(role);
  await query(
    `INSERT INTO isometric_project_mapping (
       tenant_id, local_project_id, isometric_project_id, isometric_project_name,
       isometric_project_status, isometric_pathway, sync_direction, metadata
     ) VALUES ($1, $2, $3, $4, $5, 'carbon_dioxide_removal', 'bidirectional', $6::jsonb)
     ON CONFLICT (tenant_id, local_project_id) DO UPDATE SET
       isometric_project_id = EXCLUDED.isometric_project_id,
       isometric_project_name = EXCLUDED.isometric_project_name,
       isometric_project_status = EXCLUDED.isometric_project_status,
       updated_at = CURRENT_TIMESTAMP`,
    [
      tenantId,
      projectId,
      isoProjectId,
      spec.name,
      spec.lifecycleStage === 'issued' ? 'credits_issued' : 'in_verification',
      JSON.stringify({ demo_seed: true, demo_role: role }),
    ],
  );
}

async function markAllTasksComplete(tenantId, projectId, actor) {
  await lifecycleService.ensureLifecycleInitialized(tenantId, projectId, {
    registry: 'isometric',
    methodology: 'ISO000000',
  });

  const tasks = await query(
    `SELECT stage, key, progress_total FROM lifecycle_task
     WHERE tenant_id = $1 AND project_id = $2`,
    [tenantId, String(projectId)],
  );

  for (const t of tasks.rows) {
    await lifecycleService.markTask({
      tenantId,
      projectId: String(projectId),
      stage: t.stage,
      key: t.key,
      status: 'complete',
      progressCurrent: Number(t.progress_total || 1),
      actor,
    });
  }
}

async function configureSuccessLifecycle(tenantId, projectId) {
  await markAllTasksComplete(tenantId, projectId, 'demo-seed');

  await query(
    `UPDATE project_lifecycle_state
     SET stage = 'issued',
         is_sandbox = TRUE,
         sandbox_marked_by = 'demo-seed',
         sandbox_marked_at = COALESCE(sandbox_marked_at, NOW()),
         expected_credits = 1250,
         issued_credits = 1250,
         open_issues = 0,
         draft_total = draft_total,
         updated_at = NOW(),
         last_stage_change_at = NOW()
     WHERE tenant_id = $1 AND project_id = $2`,
    [tenantId, String(projectId)],
  );

  await lifecycleService.recordEvent({
    tenantId,
    projectId: String(projectId),
    eventType: 'demo.seed.success_configured',
    actor: 'demo-seed',
    stageTo: 'issued',
    payload: { demo_role: DEMO.success.role },
  });
}

async function configureReworkLifecycle(tenantId, projectId) {
  await lifecycleService.ensureLifecycleInitialized(tenantId, projectId, {
    registry: 'isometric',
    methodology: 'ISO000000',
  });

  const completeStages = ['draft', 'pre_screen', 'vvb_review', 'validated'];
  for (const stage of completeStages) {
    const tasks = await query(
      `SELECT key, progress_total FROM lifecycle_task
       WHERE tenant_id = $1 AND project_id = $2 AND stage = $3`,
      [tenantId, String(projectId), stage],
    );
    for (const t of tasks.rows) {
      await lifecycleService.markTask({
        tenantId,
        projectId: String(projectId),
        stage,
        key: t.key,
        status: 'complete',
        progressCurrent: Number(t.progress_total || 1),
        actor: 'demo-seed',
      });
    }
  }

  await lifecycleService.markTask({
    tenantId,
    projectId: String(projectId),
    stage: 'awaiting_verification',
    key: 'ghg_statement',
    status: 'complete',
    actor: 'demo-seed',
  });

  await lifecycleService.updateTask({
    tenantId,
    projectId: String(projectId),
    stage: 'verified',
    key: 'verification_complete',
    updates: {
      status: 'blocked',
      blocked_reason:
        'VVB verification failed — calibration evidence and CO₂ concentration datapoints require revision before resubmission.',
      progress_current: 0,
    },
    actor: 'demo-seed',
  });

  await query(
    `UPDATE project_lifecycle_state
     SET stage = 'awaiting_verification',
         is_sandbox = TRUE,
         sandbox_marked_by = 'demo-seed',
         sandbox_marked_at = COALESCE(sandbox_marked_at, NOW()),
         open_issues = 2,
         expected_credits = 980,
         issued_credits = NULL,
         verification_complete = 0,
         verification_total = GREATEST(verification_total, 1),
         updated_at = NOW(),
         last_stage_change_at = NOW()
     WHERE tenant_id = $1 AND project_id = $2`,
    [tenantId, String(projectId)],
  );

  await lifecycleService.recordEvent({
    tenantId,
    projectId: String(projectId),
    eventType: 'ghg_statement.submitted',
    actor: 'demo-seed',
    stageTo: 'awaiting_verification',
    payload: { demo: true },
  });

  await lifecycleService.recordEvent({
    tenantId,
    projectId: String(projectId),
    eventType: 'webhook.ghg_statement.failed_verification',
    actor: 'demo-seed',
    payload: {
      reason: 'VVB review — monitoring evidence insufficient',
      demo: true,
    },
  });
}

async function upsertGhgStatement(tenantId, projectId, role, spec) {
  const statementId = demoGhgStatementId(tenantId, role);
  const isoProjectId = demoIsoProjectId(role);
  const submitted = spec.ghgStatus !== 'draft';
  const verified = spec.ghgStatus === 'verified';

  const existing = await query(
    `SELECT id FROM isometric_ghg_statements
     WHERE tenant_id = $1 AND isometric_statement_id = $2 LIMIT 1`,
    [tenantId, statementId],
  );

  if (existing.rows.length === 0) {
    await query(
      `INSERT INTO isometric_ghg_statements (
         tenant_id, local_project_id, isometric_statement_id, isometric_project_id,
         reporting_period_start, reporting_period_end, status,
         submitted_at, verified_at, report_url, metadata
       ) VALUES (
         $1, $2, $3, $4,
         DATE '2025-07-01', DATE '2025-09-30', $5,
         CASE WHEN $6 THEN NOW() - INTERVAL '14 days' ELSE NULL END,
         CASE WHEN $7 THEN NOW() - INTERVAL '3 days' ELSE NULL END,
         $8,
         $9::jsonb
       )`,
      [
        tenantId,
        projectId,
        statementId,
        isoProjectId,
        spec.ghgStatus,
        submitted,
        verified,
        `https://demo.minrv.io/ghg-reports/${statementId}.pdf`,
        JSON.stringify({ demo_seed: true, demo_role: role, net_co2e_kg: 125000 }),
      ],
    );
  } else {
    await query(
      `UPDATE isometric_ghg_statements
       SET local_project_id = $2,
           isometric_project_id = $3,
           status = $4,
           submitted_at = CASE WHEN $5 THEN COALESCE(submitted_at, NOW() - INTERVAL '14 days') ELSE submitted_at END,
           verified_at = CASE WHEN $6 THEN COALESCE(verified_at, NOW() - INTERVAL '3 days') ELSE verified_at END,
           report_url = $7,
           metadata = $8::jsonb,
           updated_at = CURRENT_TIMESTAMP
       WHERE tenant_id = $1 AND isometric_statement_id = $9`,
      [
        tenantId,
        projectId,
        isoProjectId,
        spec.ghgStatus,
        submitted,
        verified,
        `https://demo.minrv.io/ghg-reports/${statementId}.pdf`,
        JSON.stringify({ demo_seed: true, demo_role: role, net_co2e_kg: 125000 }),
        statementId,
      ],
    );
  }
}

async function upsertVvbEngagement(tenantId, projectId, role, spec) {
  const status = role === DEMO.success.role ? 'verified' : 'verifying';
  await query(
    `DELETE FROM vvb_engagements
     WHERE tenant_id = $1 AND project_id = $2 AND metadata->>'demo_seed' = 'true'`,
    [tenantId, String(projectId)],
  );

  await query(
    `INSERT INTO vvb_engagements (
       tenant_id, project_id, vvb_name, contact_email, status, notes, verified_at, metadata
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      tenantId,
      String(projectId),
      role === DEMO.success.role ? 'Demo VVB — Isometric Sandbox' : 'Demo VVB — Review Panel',
      'vvb-demo@isometric.com',
      status,
      role === DEMO.success.role
        ? 'Sandbox verification complete — credits eligible for issuance demo.'
        : 'Verification in progress — issues raised on monitoring evidence (see Issues log).',
      role === DEMO.success.role ? new Date() : null,
      JSON.stringify({ demo_seed: true, demo_role: role }),
    ],
  );
}

async function upsertReworkIssues(tenantId, projectId) {
  await query(
    `DELETE FROM registry_issues
     WHERE tenant_id = $1 AND project_id = $2 AND metadata->>'demo_seed' = 'true'`,
    [tenantId, String(projectId)],
  );

  const issues = [
    {
      title: 'VVB: CO₂ concentration calibration certificate expired',
      body:
        'The calibration certificate for the injection-stream CO₂ concentration sensor (parameter C_mean_inj) expired on 2025-08-15. ' +
        'Upload a current calibration record on the Documents step and update the validated value on Data Validation before resubmitting the GHG statement.',
      severity: 'critical',
      stage: 'awaiting_verification',
      related_task_key: 'ghg_statement',
    },
    {
      title: 'VVB: Mass flow meter uncertainty exceeds methodology threshold',
      body:
        'Overall measurement uncertainty for m_fluid is reported at ±3.2%, above the ISO 27914 threshold of ±2% for this pathway. ' +
        'Revise uncertainty assessment in Carbon Accounting or provide supplementary evidence, then re-run submission.',
      severity: 'major',
      stage: 'awaiting_verification',
      related_task_key: 'data_ingestion',
    },
  ];

  for (const issue of issues) {
    await query(
      `INSERT INTO registry_issues (
         tenant_id, project_id, source, title, body, severity, status, stage,
         related_task_key, raised_by, metadata
       ) VALUES ($1, $2, 'isometric', $3, $4, $5, 'open', $6, $7, 'VVB Demo Reviewer', $8::jsonb)`,
      [
        tenantId,
        String(projectId),
        issue.title,
        issue.body,
        issue.severity,
        issue.stage,
        issue.related_task_key,
        JSON.stringify({ demo_seed: true, demo_role: DEMO.rework.role }),
      ],
    );
  }
}

async function upsertIssuanceMirror(tenantId, projectId) {
  const isoProjectId = demoIsoProjectId(DEMO.success.role);
  const issuanceId = `iss_demo_${tenantId.slice(0, 8)}`;
  const batchId = `ctb_demo_${tenantId.slice(0, 8)}`;

  await query(
    `INSERT INTO isometric_issuances_mirror (
       tenant_id, project_id, isometric_project_id, certify_issuance_id, tonnes, vintage_year, issued_at, raw
     ) VALUES ($1, $2, $3, $4, 1250, 2025, NOW() - INTERVAL '2 days', $5::jsonb)
     ON CONFLICT (tenant_id, project_id, certify_issuance_id) DO UPDATE SET
       tonnes = EXCLUDED.tonnes,
       last_seen_at = NOW()`,
    [
      tenantId,
      String(projectId),
      isoProjectId,
      issuanceId,
      JSON.stringify({ demo_seed: true, sandbox: true }),
    ],
  );

  await query(
    `INSERT INTO isometric_credit_batches_mirror (
       tenant_id, project_id, certify_issuance_id, certify_batch_id, credits, vintage_year, status, raw
     ) VALUES ($1, $2, $3, $4, 1250, 2025, 'active', $5::jsonb)
     ON CONFLICT (tenant_id, project_id, certify_batch_id) DO UPDATE SET
       credits = EXCLUDED.credits,
       status = EXCLUDED.status,
       last_seen_at = NOW()`,
    [
      tenantId,
      String(projectId),
      issuanceId,
      batchId,
      JSON.stringify({ demo_seed: true, sandbox: true, serial: `ISO-DEMO-${tenantId.slice(0, 6)}` }),
    ],
  );
}

export async function seedDemoProjectsForTenant(tenantId) {
  const tenantStr = String(tenantId);

  // ── Project A: Verified Success ────────────────────────────────────────
  const { projectId: projectA } = await upsertProject(
    tenantId,
    DEMO.success.role,
    DEMO.success,
  );
  await upsertIsometricMapping(tenantId, projectA, DEMO.success.role, DEMO.success);
  await configureSuccessLifecycle(tenantStr, projectA);
  await upsertGhgStatement(tenantId, projectA, DEMO.success.role, DEMO.success);
  await upsertVvbEngagement(tenantStr, projectA, DEMO.success.role, DEMO.success);
  await upsertIssuanceMirror(tenantStr, projectA);

  // ── Project B: VVB Rework ──────────────────────────────────────────────
  const { projectId: projectB } = await upsertProject(
    tenantId,
    DEMO.rework.role,
    DEMO.rework,
  );
  await upsertIsometricMapping(tenantId, projectB, DEMO.rework.role, DEMO.rework);
  await configureReworkLifecycle(tenantStr, projectB);
  await upsertGhgStatement(tenantId, projectB, DEMO.rework.role, DEMO.rework);
  await upsertVvbEngagement(tenantStr, projectB, DEMO.rework.role, DEMO.rework);
  await upsertReworkIssues(tenantStr, projectB);

  logger.info(
    `Stakeholder demo seed ready for tenant ${tenantStr}: A=${projectA} B=${projectB}`,
  );
}

export async function seedStakeholderDemoProjects() {
  if (!isStakeholderDemoSeedEnabled()) {
    console.log(
      'ℹ️ Stakeholder demo seed disabled (set SEED_STAKEHOLDER_DEMO=true to force in production)',
    );
    return { skipped: true, reason: 'disabled' };
  }

  try {
    const tenantsRes = await query(
      `SELECT DISTINCT tenant_id::text AS tenant_id
       FROM user_tenants
       WHERE tenant_id IS NOT NULL`,
    );

    if (tenantsRes.rows.length === 0) {
      console.log(
        'ℹ️ Stakeholder demo seed: no user tenants yet — demo projects will be created on next boot after signup',
      );
      return { skipped: true, reason: 'no_tenants' };
    }

    let seeded = 0;
    for (const { tenant_id } of tenantsRes.rows) {
      await seedDemoProjectsForTenant(tenant_id);
      seeded += 1;
    }

    console.log(`✅ Stakeholder demo projects seeded for ${seeded} tenant(s)`);
    return { skipped: false, tenants: seeded };
  } catch (err) {
    logger.error(`Stakeholder demo seed failed: ${err.message}`);
    console.error('❌ Stakeholder demo seed failed:', err.message);
    return { skipped: false, error: err.message };
  }
}

export default seedStakeholderDemoProjects;
