/**
 * VVB Controller - Phase 4
 *
 * Manages Validation and Verification Body engagements. MinRV owns the
 * engagement record; when/if Isometric ships a programmatic engagement
 * endpoint we replicate the assignment. Until then we keep an authoritative
 * local record with a Certify deep-link for the manual handoff.
 */

import { query } from '../config/dbConnection.js';
import lifecycleService from '../service/lifecycleService.js';
import isometricClient from '../service/isometricApiClient.js';
import isometricCertifyService from '../service/isometricCertifyService.js';
import logger from '../logger.js';

const resolveTenant = (req) =>
  req.tenantId || req.user?.tenantId || req.user?.tenant_id || req.body?.tenantId || req.query?.tenantId || 'default';

/**
 * Resolve the Isometric project ID mapped to a local MinRV project (if any).
 * Used to decide whether we can push attestation artefacts to Certify.
 */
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
 * Push a self-attestation artefact to Isometric Certify.
 *
 * Certify does not expose a public "VVB engagement" endpoint today, but it
 * does expose the Sources API. We therefore create a Source record on Certify
 * (as a document-type source), upload the attestation note as a .txt blob via
 * the signed upload URL that the source-creation response returns, and save
 * the Certify source ID on the local engagement.
 *
 * Request body follows the documented schema at
 *   https://docs.isometric.com/api-reference/certify/post-source
 * Required fields: __typename, supplier_reference_id, display_name,
 *   published_at (YYYY-MM-DD), file_name, content_type, content_length,
 *   project_id.
 *
 * Best-effort, non-blocking: if Certify rejects the call, the local
 * attestation is still valid and the engagement row records the error for
 * retry.
 */
async function pushSelfAttestationToCertify({ tenantId, projectId, engagement, actor, attestationText, environment = 'sandbox' }) {
  const isometricProjectId = await resolveIsometricProjectId(tenantId, projectId);
  if (!isometricProjectId) {
    return { synced: false, reason: 'no_isometric_mapping' };
  }

  try {
    await isometricCertifyService.resolveAndApplyCredentials(tenantId, environment);

    const body = Buffer.from(attestationText || '', 'utf-8');
    const contentType = 'text/plain';
    const fileName = `MinRV_Self_Attestation_${String(projectId).slice(0, 12)}.txt`;
    const displayName =
      `MinRV Self-Attestation — ${(engagement.vvb_name || 'VVB').slice(0, 60)}`.slice(0, 100);
    const supplierReferenceId = `minrv-self-attest-${engagement.id}`.slice(0, 100);
    const publishedAt = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

    const createResp = await isometricClient.createSource({
      __typename: 'CreateDocumentSourceRequest',
      supplier_reference_id: supplierReferenceId,
      display_name: displayName,
      published_at: publishedAt,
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
        logger.warn(`self-attest upload failed for source ${isoSource.id}: ${uploadErr.message}`);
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
    logger.warn(`pushSelfAttestationToCertify: ${err.message} | body: ${JSON.stringify(err.body)}`);
    return {
      synced: false,
      reason: 'certify_error',
      error: err.message?.slice(0, 500) || 'unknown',
      details: err.body || null,
      isometricProjectId,
    };
  }
}

// Starter directory of VVBs. In production this is fetched from Certify when
// the endpoint exists and cached. For now we seed a known set so the MinRV
// UI is productive.
export const VVB_DIRECTORY = [
  { id: 'vvb_dnv', name: 'DNV Business Assurance', contact_email: 'carbon@dnv.com', specialties: ['enhanced_weathering', 'mineralization', 'bio'] },
  { id: 'vvb_bureau_veritas', name: 'Bureau Veritas', contact_email: 'cdr@bureauveritas.com', specialties: ['enhanced_weathering', 'biochar'] },
  { id: 'vvb_tuv_sud', name: 'TUV SUD', contact_email: 'carbon@tuvsud.com', specialties: ['industrial_carbon', 'mineralization'] },
  { id: 'vvb_sgs', name: 'SGS', contact_email: 'cdr@sgs.com', specialties: ['all'] },
  { id: 'vvb_earthood', name: 'Earthood Services', contact_email: 'info@earthood.com', specialties: ['biochar', 'soil_carbon'] },
  { id: 'vvb_aenor', name: 'AENOR Internacional', contact_email: 'carbon@aenor.com', specialties: ['mineralization'] },
];

export const listVVBDirectory = async (req, res) => {
  res.json({ success: true, directory: VVB_DIRECTORY });
};

export const listEngagements = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.query;
    const r = await query(
      `SELECT * FROM vvb_engagements
       WHERE tenant_id=$1 AND ($2::text IS NULL OR project_id=$2)
       ORDER BY created_at DESC`,
      [tenantId, projectId || null]
    );
    res.json({ success: true, engagements: r.rows });
  } catch (err) {
    logger.error(`listEngagements: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const requestEngagement = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId, vvbId, vvbName, contactEmail, contactName, notes } = req.body || {};
    if (!projectId || !vvbName) {
      return res.status(400).json({ success: false, message: 'projectId and vvbName are required' });
    }
    const r = await query(
      `INSERT INTO vvb_engagements (tenant_id, project_id, vvb_id, vvb_name, contact_email, contact_name, status, notes)
       VALUES ($1,$2,$3,$4,$5,$6,'requested',$7) RETURNING *`,
      [tenantId, projectId, vvbId || null, vvbName, contactEmail || null, contactName || null, notes || null]
    );
    await lifecycleService.recordEvent({
      tenantId, projectId,
      eventType: 'vvb.engagement.requested',
      actor: req.user?.email || null,
      payload: { vvbId, vvbName },
    });
    res.json({ success: true, engagement: r.rows[0] });
  } catch (err) {
    logger.error(`requestEngagement: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const updateEngagement = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { id } = req.params;
    const { status, contractSourceId, engagementLetterUrl, notes, isometricEngagementId } = req.body || {};
    const fields = [];
    const values = [];
    let i = 1;
    if (status) { fields.push(`status = $${i++}`); values.push(status); }
    if (contractSourceId !== undefined) { fields.push(`contract_source_id = $${i++}`); values.push(contractSourceId); }
    if (engagementLetterUrl !== undefined) { fields.push(`engagement_letter_url = $${i++}`); values.push(engagementLetterUrl); }
    if (notes !== undefined) { fields.push(`notes = $${i++}`); values.push(notes); }
    if (isometricEngagementId !== undefined) { fields.push(`isometric_engagement_id = $${i++}`); values.push(isometricEngagementId); }
    if (status === 'contracted') fields.push(`contracted_at = NOW()`);
    if (status === 'validated') fields.push(`validated_at = NOW()`);
    if (status === 'verified') fields.push(`verified_at = NOW()`);
    if (fields.length === 0) return res.status(400).json({ success: false, message: 'no updates provided' });
    values.push(tenantId, id);
    const r = await query(
      `UPDATE vvb_engagements SET ${fields.join(', ')}, updated_at=NOW()
       WHERE tenant_id=$${i++} AND id=$${i++} RETURNING *`,
      values
    );
    const engagement = r.rows[0];
    if (engagement) {
      // Roll forward lifecycle tasks
      try {
        if (['contracted', 'validating', 'validated', 'verifying', 'verified'].includes(engagement.status)) {
          await lifecycleService.markTask({
            tenantId, projectId: engagement.project_id, stage: 'vvb_review', key: 'vvb_engagement',
            status: 'complete', progressCurrent: 1,
            evidence: [{ type: 'vvb_engagement', id: engagement.id, vvb: engagement.vvb_name }],
            actor: req.user?.email || null,
          });
        }
        if (['validated', 'verified'].includes(engagement.status)) {
          await lifecycleService.markTask({
            tenantId, projectId: engagement.project_id, stage: 'vvb_review', key: 'validation_report',
            status: 'complete', progressCurrent: 1,
            evidence: engagement.contract_source_id ? [{ type: 'source', id: engagement.contract_source_id }] : [],
            actor: req.user?.email || null,
          });
        }
      } catch (e) { logger.warn(`vvb lifecycle roll: ${e.message}`); }
    }
    res.json({ success: true, engagement });
  } catch (err) {
    logger.error(`updateEngagement: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Self-attest engagement.
 *
 * Legitimate path for (a) sandbox/test projects and (b) admin-led verifications
 * where the MinRV tenant has direct registry access (e.g. an Isometric Certify
 * admin verifying their own sandbox project). Creates a verified engagement
 * under a "MinRV Admin – Self-Attestation" identity and rolls forward both
 * `vvb_engagement` and `validation_report` lifecycle tasks atomically, so the
 * VVB Review gate opens and the project can proceed to GHG Statement.
 */
export const selfAttestEngagement = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId, notes, isSandbox = true } = req.body || {};
    if (!projectId) {
      return res.status(400).json({ success: false, message: 'projectId is required' });
    }

    const actor = req.user?.email || req.user?.name || 'admin';
    const attestationAt = new Date().toISOString();
    const attestationNote =
      (notes && String(notes).trim()) ||
      (isSandbox
        ? `Self-attested by ${actor} (${attestationAt}) — sandbox/test verification. No external VVB engaged. Admin has direct Certify registry access.`
        : `Self-attested by ${actor} (${attestationAt}) — admin-led verification with direct registry access.`);

    const r = await query(
      `INSERT INTO vvb_engagements (
         tenant_id, project_id, vvb_id, vvb_name,
         contact_email, contact_name, status, notes,
         contracted_at, validated_at, verified_at,
         metadata
       ) VALUES (
         $1, $2, 'vvb_minrv_self', 'MinRV Admin – Self-Attestation',
         $3, $4, 'verified', $5,
         NOW(), NOW(), NOW(),
         $6::jsonb
       ) RETURNING *`,
      [
        tenantId, projectId, req.user?.email || null, actor, attestationNote,
        JSON.stringify({ self_attested: true, sandbox: !!isSandbox, attested_at: attestationAt, actor }),
      ]
    );
    let engagement = r.rows[0];

    try {
      await lifecycleService.recordEvent({
        tenantId, projectId,
        eventType: 'vvb.engagement.self_attested',
        actor,
        payload: { engagementId: engagement.id, sandbox: !!isSandbox },
      });
    } catch (e) { logger.warn(`self-attest lifecycle event: ${e.message}`); }

    // Fire both VVB-Review-stage tasks in one shot so the stage gate opens.
    try {
      await lifecycleService.markTask({
        tenantId, projectId, stage: 'vvb_review', key: 'vvb_engagement',
        status: 'complete', progressCurrent: 1,
        evidence: [{ type: 'vvb_engagement', id: engagement.id, vvb: engagement.vvb_name, self_attested: true }],
        actor,
      });
      await lifecycleService.markTask({
        tenantId, projectId, stage: 'vvb_review', key: 'validation_report',
        status: 'complete', progressCurrent: 1,
        evidence: [{ type: 'self_attestation', id: engagement.id, actor, at: attestationAt }],
        actor,
      });
    } catch (e) { logger.warn(`self-attest lifecycle mark: ${e.message}`); }

    // Push the attestation artefact to Certify so it shows up on the
    // Isometric dashboard (best-effort; never blocks the local flow).
    const attestationBody = [
      `MinRV Self-Attestation`,
      `---------------------`,
      `Local project ID : ${projectId}`,
      `Attested by      : ${actor}`,
      `Attested at (UTC): ${attestationAt}`,
      `Sandbox/test     : ${isSandbox ? 'yes' : 'no'}`,
      ``,
      `Note:`,
      attestationNote,
      ``,
      `This attestation was generated by MinRV to satisfy the VVB-Review stage`,
      `gate in the MinRV lifecycle model. Real production issuance requires an`,
      `independent accredited VVB engagement.`,
    ].join('\n');

    let certifySync = { synced: false, reason: 'not_attempted' };
    try {
      certifySync = await pushSelfAttestationToCertify({
        tenantId, projectId, engagement, actor,
        attestationText: attestationBody,
      });
    } catch (e) {
      logger.warn(`pushSelfAttestationToCertify unexpected error: ${e.message}`);
      certifySync = { synced: false, reason: 'exception', error: e.message };
    }

    // Persist sync status into engagement metadata so the UI can reflect it.
    try {
      const metaUpdate = {
        certify_sync: certifySync,
        ...(certifySync.synced && certifySync.isometricSourceId
          ? { isometric_source_id: certifySync.isometricSourceId }
          : {}),
      };
      const upd = await query(
        `UPDATE vvb_engagements
         SET metadata = COALESCE(metadata,'{}'::jsonb) || $1::jsonb,
             isometric_engagement_id = COALESCE(isometric_engagement_id, $2),
             updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [JSON.stringify(metaUpdate), certifySync.isometricSourceId || null, engagement.id]
      );
      engagement = upd.rows[0] || engagement;
    } catch (e) { logger.warn(`self-attest metadata update: ${e.message}`); }

    const syncNote = certifySync.synced
      ? ` Pushed to Isometric Certify as source ${certifySync.isometricSourceId || '(no id)'} — visible on the Certify dashboard.`
      : certifySync.reason === 'no_isometric_mapping'
        ? ' Note: this MinRV project is not yet mapped to an Isometric project, so nothing was pushed to Certify. Map the project from Project Setup to enable Certify sync.'
        : ` Certify push deferred (${certifySync.reason || 'unknown'}) — local attestation recorded; will retry on next sync cycle.`;

    res.json({
      success: true,
      engagement,
      certifySync,
      message: `Self-attestation recorded and VVB Review stage unblocked.${syncNote}`,
    });
  } catch (err) {
    logger.error(`selfAttestEngagement: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Retry the Certify push for an existing engagement (typically a self-attestation
 * that was created before Certify sync was wired, or whose earlier push failed).
 * Idempotent on the MinRV side; creates a new Certify Source every time, so the
 * caller should only invoke it when a previous push was not recorded as synced.
 */
export const pushEngagementToCertify = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { id } = req.params;

    const cur = await query(
      `SELECT * FROM vvb_engagements WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
      [tenantId, id]
    );
    const engagement = cur.rows[0];
    if (!engagement) return res.status(404).json({ success: false, message: 'Engagement not found' });

    const actor = req.user?.email || req.user?.name || 'admin';
    const attestedAt = engagement.verified_at || engagement.validated_at || engagement.created_at || new Date();
    const attestationText = [
      `MinRV Self-Attestation (retry push)`,
      `------------------------------------`,
      `Local project ID : ${engagement.project_id}`,
      `Engagement ID    : ${engagement.id}`,
      `Attested by      : ${engagement.contact_name || actor}`,
      `Attested at (UTC): ${new Date(attestedAt).toISOString()}`,
      ``,
      `Note:`,
      engagement.notes || '(no note)',
    ].join('\n');

    const certifySync = await pushSelfAttestationToCertify({
      tenantId,
      projectId: engagement.project_id,
      engagement,
      actor,
      attestationText,
    });

    const metaUpdate = {
      certify_sync: certifySync,
      ...(certifySync.synced && certifySync.isometricSourceId
        ? { isometric_source_id: certifySync.isometricSourceId }
        : {}),
    };
    const upd = await query(
      `UPDATE vvb_engagements
       SET metadata = COALESCE(metadata,'{}'::jsonb) || $1::jsonb,
           isometric_engagement_id = COALESCE(isometric_engagement_id, $2),
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [JSON.stringify(metaUpdate), certifySync.isometricSourceId || null, engagement.id]
    );

    res.json({
      success: true,
      engagement: upd.rows[0] || engagement,
      certifySync,
      message: certifySync.synced
        ? `Pushed to Isometric Certify as source ${certifySync.isometricSourceId}.`
        : certifySync.reason === 'no_isometric_mapping'
          ? 'Project is not mapped to an Isometric project — map it first, then retry.'
          : `Certify push failed: ${certifySync.reason || 'unknown'}.`,
    });
  } catch (err) {
    logger.error(`pushEngagementToCertify: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/parity/vvb/readiness?projectId=...
 *
 * Returns the verifier-readiness posture of a project by merging:
 *   1. The MinRV-local vvb_engagements table (where self-attestations live).
 *   2. The Isometric Certify project record's `verifier` field.
 *
 * The previous UX treated "no Certify verifier field" as the sole truth,
 * which caused the confusing "VVB Not Assigned" banner to appear even after
 * a successful self-attestation. This endpoint is the single source of truth
 * the frontend should use to decide what badge to render.
 */
export const getVVBReadiness = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.query;
    if (!projectId) return res.status(400).json({ success: false, message: 'projectId is required' });

    const engRes = await query(
      `SELECT id, vvb_name, status, metadata, isometric_engagement_id, verified_at, validated_at, updated_at
       FROM vvb_engagements
       WHERE tenant_id = $1 AND project_id = $2
       ORDER BY
         CASE WHEN status = 'verified' THEN 0
              WHEN status = 'validated' THEN 1
              WHEN status = 'contracted' THEN 2
              ELSE 3 END ASC,
         updated_at DESC
       LIMIT 1`,
      [tenantId, String(projectId)]
    );
    const engagement = engRes.rows[0] || null;

    const metadata = engagement?.metadata || {};
    const selfAttested = !!metadata.self_attested;
    const certifySync = metadata.certify_sync || null;
    const certifySourceId = metadata.isometric_source_id || certifySync?.isometricSourceId || null;
    const certifySynced = !!(certifySync && certifySync.synced);

    let mode = 'none';
    let label = 'Not Assigned';
    let tone = 'red';
    if (engagement) {
      if (selfAttested) {
        mode = 'self_attested';
        label = certifySynced
          ? 'Self-attested (Sandbox) — synced to Certify'
          : 'Self-attested (Sandbox) — pending Certify push';
        tone = 'amber';
      } else if (['validated', 'verified', 'validating', 'verifying', 'contracted'].includes(engagement.status)) {
        mode = 'external_verified';
        label = `Assigned (${engagement.vvb_name || 'VVB'})`;
        tone = 'green';
      } else {
        mode = 'requested';
        label = `Engagement ${engagement.status || 'requested'}`;
        tone = 'amber';
      }
    }

    res.json({
      success: true,
      mode,
      label,
      tone,
      engagementId: engagement?.id || null,
      engagementStatus: engagement?.status || null,
      vvbName: engagement?.vvb_name || null,
      selfAttested,
      certifySourceId,
      certifySynced,
      certifySyncReason: certifySync?.reason || null,
      selfAttestedAt: selfAttested ? (metadata.attested_at || engagement?.verified_at || null) : null,
    });
  } catch (err) {
    logger.error(`getVVBReadiness: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export default {
  listVVBDirectory,
  listEngagements,
  requestEngagement,
  updateEngagement,
  selfAttestEngagement,
  pushEngagementToCertify,
  getVVBReadiness,
};
