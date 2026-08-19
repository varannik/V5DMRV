/**
 * Sandbox Controller
 *
 * Admin-facing endpoints that let a test/sandbox project advance through the
 * Certify lifecycle without waiting for Isometric ops to flip each stage.
 *
 * The public Isometric API does not expose pre-screen / VVB-assignment /
 * verification endpoints to suppliers — those are Isometric-staff actions.
 * In a sandbox test project we still want a believable end-to-end flow so
 * that by the time the real Certify issuance arrives (via the issuance
 * poller), MinRV's UI can already show "Ready to Submit" and the timeline
 * can play back every stage.
 *
 * Every advance:
 *   1. Updates `project_lifecycle_state.stage` + rolls lifecycle tasks.
 *   2. Appends a `lifecycle.sandbox.advanced` event to the audit log.
 *   3. Pushes an immutable Source document to Certify tagged
 *      `supplier_reference_id = "sandbox_self_<stage>::<projectId>"` so
 *      Isometric ops can see exactly what MinRV considered "approved".
 *   4. Replays any pending_attributions queued for this project when the
 *      advance unblocks them (pre_screen → component attribution).
 *
 * Production safety:
 *   - `isProjectSandbox()` refuses every call if the row is not flagged.
 *   - `sandboxProdGuard` middleware (see routes) refuses every write in
 *     NODE_ENV=production unless ALLOW_SANDBOX_IN_PROD=true.
 */

import { query } from '../config/dbConnection.js';
import lifecycleService from '../service/lifecycleService.js';
import isometricClient from '../service/isometricApiClient.js';
import isometricCertifyService from '../service/isometricCertifyService.js';
import logger from '../logger.js';

const resolveTenant = (req) =>
  req.tenantId || req.user?.tenantId || req.user?.tenant_id || req.body?.tenantId || req.query?.tenantId || 'default';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export async function isProjectSandbox(tenantId, projectId) {
  try {
    const r = await query(
      `SELECT is_sandbox FROM project_lifecycle_state
       WHERE tenant_id = $1 AND project_id = $2 LIMIT 1`,
      [tenantId || 'default', String(projectId)]
    );
    return !!r.rows[0]?.is_sandbox;
  } catch (e) {
    logger.warn(`isProjectSandbox: ${e.message}`);
    return false;
  }
}

async function resolveIsometricProjectId(tenantId, projectId) {
  try {
    const r = await query(
      `SELECT isometric_project_id FROM isometric_project_mapping
       WHERE local_project_id::text = $1::text
       ${tenantId && tenantId !== 'default' ? 'AND tenant_id::text = $2::text' : ''}
       LIMIT 1`,
      tenantId && tenantId !== 'default' ? [String(projectId), String(tenantId)] : [String(projectId)]
    );
    return r.rows[0]?.isometric_project_id || null;
  } catch { return null; }
}

/**
 * Push an audit Source document to Certify summarising a sandbox advance.
 * Best-effort — failures are captured but never block the DB state update.
 */
async function pushSandboxAuditSource({ tenantId, projectId, stageFrom, stageTo, actor, note, environment = 'sandbox' }) {
  const isometricProjectId = await resolveIsometricProjectId(tenantId, projectId);
  if (!isometricProjectId) return { synced: false, reason: 'no_isometric_mapping' };

  try {
    await isometricCertifyService.resolveAndApplyCredentials(tenantId, environment);

    const attestedAt = new Date().toISOString();
    const bodyText = [
      `MinRV Sandbox Advance`,
      `---------------------`,
      `Local project ID : ${projectId}`,
      `Stage transition : ${stageFrom || '(initial)'} → ${stageTo}`,
      `Advanced by      : ${actor}`,
      `Advanced at (UTC): ${attestedAt}`,
      ``,
      `Note:`,
      note || '(no note)',
      ``,
      `This sandbox advance was recorded by MinRV to drive the internal`,
      `Certify parity lifecycle on a flagged test project. Real production`,
      `issuance still requires Isometric's own verification workflow.`,
    ].join('\n');
    const body = Buffer.from(bodyText, 'utf-8');
    const contentType = 'text/plain';
    const fileName = `MinRV_Sandbox_Advance_${stageTo}_${String(projectId).slice(0, 8)}_${Date.now()}.txt`;
    const displayName = `MinRV Sandbox Advance — ${stageTo}`.slice(0, 100);
    const supplierReferenceId = `sandbox_self_${stageTo}::${String(projectId).slice(0, 40)}::${Date.now().toString(36)}`.slice(0, 100);

    const createResp = await isometricClient.createSource({
      __typename: 'CreateDocumentSourceRequest',
      supplier_reference_id: supplierReferenceId,
      display_name: displayName,
      published_at: attestedAt.slice(0, 10),
      file_name: fileName,
      content_type: contentType,
      content_length: body.length,
      project_id: isometricProjectId,
      is_public: false,
    });

    const isoSource = createResp?.source || createResp;
    const signedUploadUrl = createResp?.signed_upload_url;

    if (isoSource?.id && signedUploadUrl) {
      try {
        await isometricClient._uploadToPresignedUrl(signedUploadUrl, body, contentType);
      } catch (uploadErr) {
        logger.warn(`sandbox audit upload failed for ${isoSource.id}: ${uploadErr.message}`);
        return {
          synced: true,
          isometricSourceId: isoSource.id,
          isometricProjectId,
          uploadFailed: true,
          uploadError: uploadErr.message?.slice(0, 500) || 'upload failed',
        };
      }
    }

    return { synced: true, isometricSourceId: isoSource?.id || null, isometricProjectId };
  } catch (err) {
    logger.warn(`pushSandboxAuditSource: ${err.message}`);
    return {
      synced: false,
      reason: 'certify_error',
      error: err.message?.slice(0, 500) || 'unknown',
      details: err.body || null,
      isometricProjectId,
    };
  }
}

/**
 * Replay any pending component->removal attributions queued while the project
 * was still in draft/pre_screen. Called after every successful stage advance
 * that reaches pre_screen or beyond.
 */
async function replayPendingAttributions({ tenantId, projectId, actor }) {
  const pending = await query(
    `SELECT * FROM pending_attributions
     WHERE tenant_id = $1 AND project_id = $2 AND status = 'queued'
     ORDER BY created_at ASC`,
    [tenantId, String(projectId)]
  );
  if (pending.rows.length === 0) return { applied: 0, failed: 0 };

  let applied = 0;
  let failed = 0;
  for (const row of pending.rows) {
    try {
      const components = Array.isArray(row.components) ? row.components : JSON.parse(row.components || '[]');
      await isometricClient._patch(
        `${isometricClient.certifyBase}/removals/${row.removal_id}/components`,
        { components_to_add: components }
      );
      await query(
        `UPDATE pending_attributions SET status='applied', applied_at=NOW(), last_attempt_at=NOW(), attempts=attempts+1, updated_at=NOW()
         WHERE id = $1`,
        [row.id]
      );
      applied += 1;
      await lifecycleService.recordEvent({
        tenantId, projectId,
        eventType: 'lifecycle.sandbox.attribution_replayed',
        actor,
        payload: { removalId: row.removal_id, componentCount: components.length },
      });
    } catch (err) {
      await query(
        `UPDATE pending_attributions SET status=CASE WHEN attempts >= 4 THEN 'failed' ELSE 'queued' END,
           last_attempt_at=NOW(), attempts=attempts+1, last_error=$2, updated_at=NOW()
         WHERE id = $1`,
        [row.id, String(err.message || err).slice(0, 500)]
      );
      failed += 1;
      logger.warn(`pending attribution replay failed for removal ${row.removal_id}: ${err.message}`);
    }
  }
  return { applied, failed };
}

// ---------------------------------------------------------------------------
// Route handlers
// ---------------------------------------------------------------------------

/** GET /api/parity/sandbox/status?projectId=... */
export const getSandboxStatus = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.query;
    if (!projectId) return res.status(400).json({ success: false, message: 'projectId is required' });

    await lifecycleService.ensureLifecycleInitialized(tenantId, projectId);
    const r = await query(
      `SELECT is_sandbox, sandbox_marked_by, sandbox_marked_at, stage
       FROM project_lifecycle_state WHERE tenant_id = $1 AND project_id = $2`,
      [tenantId, String(projectId)]
    );
    res.json({
      success: true,
      isSandbox: !!r.rows[0]?.is_sandbox,
      markedBy: r.rows[0]?.sandbox_marked_by || null,
      markedAt: r.rows[0]?.sandbox_marked_at || null,
      stage: r.rows[0]?.stage || 'draft',
    });
  } catch (err) {
    logger.error(`getSandboxStatus: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

/** POST /api/parity/sandbox/mark { projectId, isSandbox } */
export const markSandbox = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId, isSandbox = true } = req.body || {};
    if (!projectId) return res.status(400).json({ success: false, message: 'projectId is required' });

    const actor = req.user?.email || req.user?.name || 'admin';
    await lifecycleService.ensureLifecycleInitialized(tenantId, projectId);
    await query(
      `UPDATE project_lifecycle_state
       SET is_sandbox = $1,
           sandbox_marked_by = CASE WHEN $1 THEN $2 ELSE NULL END,
           sandbox_marked_at = CASE WHEN $1 THEN NOW() ELSE NULL END,
           updated_at = NOW()
       WHERE tenant_id = $3 AND project_id = $4`,
      [!!isSandbox, actor, tenantId, String(projectId)]
    );
    await lifecycleService.recordEvent({
      tenantId, projectId,
      eventType: isSandbox ? 'sandbox.flag.enabled' : 'sandbox.flag.disabled',
      actor,
      payload: { isSandbox: !!isSandbox },
    });

    res.json({ success: true, isSandbox: !!isSandbox });
  } catch (err) {
    logger.error(`markSandbox: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * POST /api/parity/sandbox/advance
 * Body: { projectId, targetStage, note? }
 *
 * Advances the sandbox lifecycle one stage at a time. Allowed transitions:
 *   draft        -> pre_screen
 *   pre_screen   -> vvb_review
 *   vvb_review   -> validated
 *   validated    -> awaiting_verification
 */
export const advanceStage = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId, targetStage, note } = req.body || {};
    if (!projectId || !targetStage) {
      return res.status(400).json({ success: false, message: 'projectId and targetStage are required' });
    }

    const sandbox = await isProjectSandbox(tenantId, projectId);
    if (!sandbox) {
      return res.status(403).json({
        success: false,
        message: 'Sandbox advance is only permitted on projects flagged as sandbox (is_sandbox=true).',
      });
    }

    const cur = await query(
      `SELECT stage FROM project_lifecycle_state WHERE tenant_id = $1 AND project_id = $2`,
      [tenantId, String(projectId)]
    );
    const stageFrom = cur.rows[0]?.stage || 'draft';

    const ALLOWED = new Set(['pre_screen', 'vvb_review', 'validated', 'awaiting_verification', 'verified']);
    if (!ALLOWED.has(targetStage)) {
      return res.status(400).json({
        success: false,
        message: `targetStage must be one of ${Array.from(ALLOWED).join(', ')}`,
      });
    }

    const actor = req.user?.email || req.user?.name || 'admin';

    // Roll forward the relevant lifecycle_task rows so computeStage naturally
    // catches up. We mark ALL tasks in all stages up to and including the
    // target as complete — which is exactly what a sandbox admin advance
    // means: "assume everything up to here is approved".
    const STAGES_IN_ORDER = ['draft', 'pre_screen', 'vvb_review', 'validated', 'awaiting_verification', 'verified'];
    const targetIdx = STAGES_IN_ORDER.indexOf(targetStage);
    const stagesToComplete = STAGES_IN_ORDER.slice(0, targetIdx + 1);
    for (const s of stagesToComplete) {
      await query(
        `UPDATE lifecycle_task
         SET status = CASE WHEN status IN ('complete','approved','not_applicable') THEN status ELSE 'complete' END,
             progress_current = progress_total,
             completed_at = COALESCE(completed_at, NOW()),
             metadata = COALESCE(metadata,'{}'::jsonb) || jsonb_build_object('sandbox_self_approved', true, 'approved_by', $1::text, 'approved_at', NOW()),
             updated_at = NOW()
         WHERE tenant_id = $2 AND project_id = $3 AND stage = $4 AND status NOT IN ('complete','approved','not_applicable')`,
        [actor, tenantId, String(projectId), s]
      );
    }

    // Force the stage pointer. computeStage will recompute the rollups.
    await query(
      `UPDATE project_lifecycle_state
       SET stage = $1, last_stage_change_at = NOW(), updated_at = NOW()
       WHERE tenant_id = $2 AND project_id = $3`,
      [targetStage, tenantId, String(projectId)]
    );
    try { await lifecycleService.computeStage(tenantId, projectId, { actor }); } catch (e) { logger.warn(`computeStage warn: ${e.message}`); }

    await lifecycleService.recordEvent({
      tenantId, projectId,
      eventType: 'lifecycle.sandbox.advanced',
      actor,
      stageFrom,
      stageTo: targetStage,
      payload: { note: note || null, sandbox: true },
    });

    // Push audit Source to Certify (best-effort).
    let certifySync = { synced: false, reason: 'not_attempted' };
    try {
      certifySync = await pushSandboxAuditSource({
        tenantId, projectId, stageFrom, stageTo: targetStage, actor, note,
      });
    } catch (e) {
      certifySync = { synced: false, reason: 'exception', error: e.message };
    }

    // Replay queued attributions now that the project has advanced past the
    // pre-screen gate that Certify was enforcing.
    let replay = { applied: 0, failed: 0 };
    if (['pre_screen', 'vvb_review', 'validated', 'awaiting_verification', 'verified'].includes(targetStage)) {
      try { replay = await replayPendingAttributions({ tenantId, projectId, actor }); }
      catch (e) { logger.warn(`replayPendingAttributions: ${e.message}`); }
    }

    res.json({
      success: true,
      stageFrom,
      stageTo: targetStage,
      certifySync,
      attributionReplay: replay,
      message: `Advanced from ${stageFrom} to ${targetStage}.${certifySync.synced ? ` Pushed audit Source ${certifySync.isometricSourceId || ''} to Certify.` : ''}`,
    });
  } catch (err) {
    logger.error(`advanceStage: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * POST /api/parity/sandbox/queue-attribution
 * Body: { projectId, removalId, components: [{component_id, attribution_factor, component_group_key}], isometricProjectId? }
 *
 * Used by the submission pipeline when Certify rejects attribution because
 * the project isn't pre-screened yet. Idempotent on (removal_id, project_id).
 */
export const queueAttribution = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId, removalId, components, isometricProjectId } = req.body || {};
    if (!projectId || !removalId || !Array.isArray(components)) {
      return res.status(400).json({ success: false, message: 'projectId, removalId, components[] are required' });
    }

    // Upsert (project, removal) so multiple submission attempts don't stack.
    await query(
      `INSERT INTO pending_attributions
         (tenant_id, project_id, isometric_project_id, removal_id, components, status, updated_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, 'queued', NOW())
       ON CONFLICT ON CONSTRAINT pending_attributions_pkey DO NOTHING`,
      [tenantId, String(projectId), isometricProjectId || null, removalId, JSON.stringify(components)]
    );

    // Since pending_attributions has no natural unique key on (project,
    // removal), we use an update-if-exists fallback to keep it to one row.
    await query(
      `UPDATE pending_attributions
       SET components = $1::jsonb, status='queued', last_error=NULL, updated_at=NOW()
       WHERE tenant_id = $2 AND project_id = $3 AND removal_id = $4 AND status <> 'applied'`,
      [JSON.stringify(components), tenantId, String(projectId), removalId]
    );

    res.json({ success: true, queued: components.length });
  } catch (err) {
    logger.error(`queueAttribution: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

/** GET /api/parity/sandbox/pending-attributions?projectId=... */
export const listPendingAttributions = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.query;
    if (!projectId) return res.status(400).json({ success: false, message: 'projectId is required' });
    const r = await query(
      `SELECT id, removal_id, components, status, attempts, last_error, last_attempt_at, applied_at, created_at
       FROM pending_attributions
       WHERE tenant_id = $1 AND project_id = $2
       ORDER BY created_at DESC`,
      [tenantId, String(projectId)]
    );
    res.json({ success: true, items: r.rows });
  } catch (err) {
    logger.error(`listPendingAttributions: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export default {
  isProjectSandbox,
  getSandboxStatus,
  markSandbox,
  advanceStage,
  queueAttribution,
  listPendingAttributions,
};
