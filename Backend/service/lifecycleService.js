/**
 * Lifecycle Service
 *
 * Phase 1 core of the MinRV Certify Parity Blueprint.
 *
 * Responsibilities:
 *  - Maintain the 7-stage lifecycle FSM (draft -> pre_screen -> vvb_review
 *    -> validated -> awaiting_verification -> verified -> issued) per project.
 *  - Keep a per-stage task rollup (`lifecycle_task`) matching every row on
 *    the Certify Overview screen.
 *  - Append-only audit via `lifecycle_event_log`.
 *  - Deterministic rules per methodology (starting with ISO000000) that
 *    compute which stage a project qualifies for from its MinRV-local state.
 */

import { query } from '../config/dbConnection.js';
import logger from '../logger.js';

const STAGES = [
  'draft',
  'pre_screen',
  'vvb_review',
  'validated',
  'awaiting_verification',
  'verified',
  'issued',
];

/**
 * Default task blueprint for a freshly-onboarded Isometric project against the
 * ISO000000 methodology. Each entry becomes one row in `lifecycle_task`.
 */
const defaultTaskBlueprint = () => ([
  { stage: 'draft', key: 'lca', title: 'LCA', description: 'Carbon Accounting / Life Cycle Assessment inputs complete.', progress_total: 1 },
  { stage: 'draft', key: 'feedstock', title: 'Feedstock', description: 'Feedstock batches registered with provenance + chain of custody.', progress_total: 1 },
  { stage: 'draft', key: 'project_emissions', title: 'Project emissions', description: 'Project-scoped emission components registered.', progress_total: 1 },
  { stage: 'draft', key: 'data_ingestion', title: 'Data ingestion', description: 'Monitoring data mapped to methodology parameters.', progress_total: 1 },
  { stage: 'draft', key: 'documents', title: 'Documents', description: 'All methodology-required evidence documents uploaded.', progress_total: 1 },
  { stage: 'pre_screen', key: 'project_design', title: 'Project design', description: '62 project design submissions approved by Isometric.', progress_total: 62 },
  { stage: 'pre_screen', key: 'compliance', title: 'Methodology compliance', description: 'All ISO000000 hard rules pass.', progress_total: 1 },
  { stage: 'vvb_review', key: 'vvb_engagement', title: 'VVB engagement', description: 'A contracted VVB has accepted the engagement.', progress_total: 1 },
  { stage: 'vvb_review', key: 'vvb_issues', title: 'VVB issues closed', description: 'All VVB-raised issues resolved.', progress_total: 1 },
  { stage: 'vvb_review', key: 'validation_report', title: 'Validation report', description: 'Signed validation report uploaded as evidence.', progress_total: 1 },
  { stage: 'validated', key: 'validated_state', title: 'Project validated', description: 'Registry has moved the project to Validated state.', progress_total: 1 },
  { stage: 'awaiting_verification', key: 'ghg_statement', title: 'GHG statement submitted', description: 'A GHG statement has been submitted to the registry.', progress_total: 1 },
  { stage: 'verified', key: 'verification_complete', title: 'Verification complete', description: 'VVB has completed verification of the GHG statement.', progress_total: 1 },
  { stage: 'issued', key: 'credits_issued', title: 'Credits issued', description: 'Carbon credit batch issued on the registry.', progress_total: 1 },
]);

export const ensureLifecycleInitialized = async (tenantId, projectId, opts = {}) => {
  const tenant = tenantId || 'default';
  const { registry = 'isometric', methodology = 'ISO000000' } = opts;

  const existing = await query(
    `SELECT id FROM project_lifecycle_state WHERE tenant_id = $1 AND project_id = $2`,
    [tenant, projectId]
  );

  if (existing.rows.length > 0) {
    return { created: false };
  }

  await query(
    `INSERT INTO project_lifecycle_state (tenant_id, project_id, registry, methodology)
     VALUES ($1, $2, $3, $4)`,
    [tenant, projectId, registry, methodology]
  );

  const blueprint = defaultTaskBlueprint();
  for (const t of blueprint) {
    await query(
      `INSERT INTO lifecycle_task (tenant_id, project_id, stage, key, title, description, progress_total)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (tenant_id, project_id, stage, key) DO NOTHING`,
      [tenant, projectId, t.stage, t.key, t.title, t.description, t.progress_total]
    );
  }

  await recordEvent({ tenantId: tenant, projectId, eventType: 'lifecycle.initialized', payload: { registry, methodology } });

  return { created: true };
};

export const getLifecycle = async (tenantId, projectId) => {
  const tenant = tenantId || 'default';
  await ensureLifecycleInitialized(tenant, projectId);

  const stateRes = await query(
    `SELECT * FROM project_lifecycle_state WHERE tenant_id = $1 AND project_id = $2`,
    [tenant, projectId]
  );
  const tasksRes = await query(
    `SELECT * FROM lifecycle_task WHERE tenant_id = $1 AND project_id = $2 ORDER BY stage, key`,
    [tenant, projectId]
  );
  const issuesRes = await query(
    `SELECT COUNT(*)::int AS open
     FROM registry_issues
     WHERE tenant_id = $1 AND project_id = $2 AND status IN ('open','responded')`,
    [tenant, projectId]
  );

  const state = stateRes.rows[0];
  const tasks = tasksRes.rows;
  const openIssues = issuesRes.rows[0]?.open || 0;

  const byStage = STAGES.reduce((acc, stage) => {
    const stageTasks = tasks.filter(t => t.stage === stage);
    const total = stageTasks.reduce((s, t) => s + (t.progress_total || 1), 0);
    const current = stageTasks.reduce((s, t) => s + (t.progress_current || 0), 0);
    acc[stage] = {
      stage,
      tasks: stageTasks,
      total,
      current,
      complete: total > 0 && current >= total,
    };
    return acc;
  }, {});

  return {
    state: { ...state, open_issues: openIssues },
    stages: byStage,
    tasks,
  };
};

export const updateTask = async ({ tenantId, projectId, stage, key, updates = {}, actor = null }) => {
  const tenant = tenantId || 'default';
  const fields = [];
  const values = [];
  let i = 1;
  for (const [col, val] of Object.entries(updates)) {
    fields.push(`${col} = $${i++}`);
    values.push(val);
  }
  if (fields.length === 0) return null;
  values.push(tenant, projectId, stage, key);

  const res = await query(
    `UPDATE lifecycle_task
     SET ${fields.join(', ')}, updated_at = NOW()
     WHERE tenant_id = $${i++} AND project_id = $${i++} AND stage = $${i++} AND key = $${i++}
     RETURNING *`,
    values
  );

  if (res.rows.length > 0) {
    await recordEvent({
      tenantId: tenant,
      projectId,
      eventType: 'lifecycle.task.updated',
      actor,
      taskKey: key,
      payload: { stage, updates },
    });
    await computeStage(tenant, projectId, { actor });
  }
  return res.rows[0];
};

export const markTask = async ({ tenantId, projectId, stage, key, status = 'complete', progressCurrent, blockedReason = null, evidence, deepLink, actor = null }) => {
  const updates = { status };
  if (blockedReason !== null) updates.blocked_reason = blockedReason;
  if (deepLink !== undefined) updates.deep_link = deepLink;
  if (evidence !== undefined) updates.evidence = JSON.stringify(evidence);
  if (status === 'complete' || status === 'approved') {
    updates.completed_at = new Date();
  }
  if (progressCurrent != null) {
    updates.progress_current = progressCurrent;
  } else if (status === 'complete' || status === 'approved') {
    const t = await query(
      `SELECT progress_total FROM lifecycle_task WHERE tenant_id=$1 AND project_id=$2 AND stage=$3 AND key=$4`,
      [tenantId || 'default', projectId, stage, key]
    );
    updates.progress_current = t.rows[0]?.progress_total || 1;
  }
  return updateTask({ tenantId, projectId, stage, key, updates, actor });
};

export const computeStage = async (tenantId, projectId, opts = {}) => {
  const tenant = tenantId || 'default';
  const { actor = null } = opts;
  const tasksRes = await query(
    `SELECT stage, progress_total, progress_current, status
     FROM lifecycle_task
     WHERE tenant_id = $1 AND project_id = $2`,
    [tenant, projectId]
  );
  const tasks = tasksRes.rows;

  const stageComplete = (stage) => {
    const stageTasks = tasks.filter(t => t.stage === stage);
    if (stageTasks.length === 0) return false;
    return stageTasks.every(t => {
      const total = Number(t.progress_total || 1);
      const current = Number(t.progress_current || 0);
      const ok = t.status === 'complete' || t.status === 'approved' || t.status === 'not_applicable';
      return ok || current >= total;
    });
  };

  let stage = 'draft';
  if (stageComplete('draft')) stage = 'pre_screen';
  if (stageComplete('draft') && stageComplete('pre_screen')) stage = 'vvb_review';
  if (stageComplete('draft') && stageComplete('pre_screen') && stageComplete('vvb_review')) stage = 'validated';
  if (stageComplete('validated')) stage = 'awaiting_verification';
  if (stageComplete('awaiting_verification')) stage = 'verified';
  if (stageComplete('verified')) stage = 'issued';

  const stateRes = await query(
    `SELECT stage FROM project_lifecycle_state WHERE tenant_id=$1 AND project_id=$2`,
    [tenant, projectId]
  );
  const prev = stateRes.rows[0]?.stage;

  // totals/counts
  const rollup = (s) => {
    const stageTasks = tasks.filter(t => t.stage === s);
    const total = stageTasks.reduce((acc, t) => acc + Number(t.progress_total || 1), 0);
    const current = stageTasks.reduce((acc, t) => acc + Number(t.progress_current || 0), 0);
    return { total, current };
  };
  const draft = rollup('draft');
  const pre = rollup('pre_screen');
  const vvb = rollup('vvb_review');
  const ver = rollup('awaiting_verification');

  await query(
    `UPDATE project_lifecycle_state
     SET stage = $1,
         draft_total = $2, draft_complete = $3,
         pre_screen_total = $4, pre_screen_complete = $5,
         vvb_total = $6, vvb_complete = $7,
         verification_total = $8, verification_complete = $9,
         updated_at = NOW(),
         last_stage_change_at = CASE WHEN stage <> $1 THEN NOW() ELSE last_stage_change_at END
     WHERE tenant_id = $10 AND project_id = $11`,
    [
      stage,
      draft.total, draft.current,
      pre.total, pre.current,
      vvb.total, vvb.current,
      ver.total, ver.current,
      tenant, projectId,
    ]
  );

  if (prev && prev !== stage) {
    await recordEvent({ tenantId: tenant, projectId, eventType: 'lifecycle.stage.changed', actor, stageFrom: prev, stageTo: stage });
  }

  return { stage, changed: prev !== stage };
};

export const recordEvent = async ({ tenantId, projectId, eventType, actor = null, stageFrom = null, stageTo = null, taskKey = null, payload = {} }) => {
  try {
    await query(
      `INSERT INTO lifecycle_event_log (tenant_id, project_id, event_type, actor, stage_from, stage_to, task_key, payload)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [tenantId || 'default', projectId, eventType, actor, stageFrom, stageTo, taskKey, JSON.stringify(payload || {})]
    );
  } catch (err) {
    logger.warn(`lifecycle event log failed: ${err.message}`);
  }
};

export const listEvents = async (tenantId, projectId, { limit = 100 } = {}) => {
  const res = await query(
    `SELECT * FROM lifecycle_event_log
     WHERE tenant_id = $1 AND project_id = $2
     ORDER BY created_at DESC
     LIMIT $3`,
    [tenantId || 'default', projectId, limit]
  );
  return res.rows;
};

export default {
  STAGES,
  ensureLifecycleInitialized,
  getLifecycle,
  updateTask,
  markTask,
  computeStage,
  recordEvent,
  listEvents,
};
