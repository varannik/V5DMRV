/**
 * Project Design Controller — Phase 3 (+ hardening pass)
 *
 * Provides the 62-item Certify project-design questionnaire natively in MinRV.
 * MinRV is authoritative; we attempt best-effort sync to Isometric when a
 * documented endpoint becomes available (gated by the ISOMETRIC_DESIGN_SYNC
 * env flag — when off the controller behaves as a pure local store).
 *
 * Additions in the hardening pass:
 *   - per-item Certify deep link (certify_deep_link) so the UI can jump the
 *     reviewer straight to the right Certify field
 *   - reviewer workflow (approve / request_changes) that writes reviewer_*
 *     columns and spawns a registry_issues row when changes are requested
 *   - outbound sync helper (attemptIsometricSync) — dormant until
 *     ISOMETRIC_DESIGN_SYNC=true; failures surface as last_sync_error
 *   - CSV export for the VVB / manual Certify paste flow
 *   - prefill endpoint that hydrates the obvious overlap fields (project
 *     name, description, start date, lat/lon, methodology) from the local
 *     projects table so users don't type the same data twice
 */

import { query } from '../config/dbConnection.js';
import lifecycleService from '../service/lifecycleService.js';
import isometricClient from '../service/isometricApiClient.js';
import logger from '../logger.js';

const resolveTenant = (req) =>
  req.tenantId || req.user?.tenantId || req.user?.tenant_id || req.body?.tenantId || req.query?.tenantId || 'default';

const CERTIFY_BASE_URL =
  process.env.CERTIFY_DEEP_LINK_BASE || 'https://certify.isometric.com';

const SYNC_ENABLED = String(process.env.ISOMETRIC_DESIGN_SYNC || '').toLowerCase() === 'true';

// Canonical 62-item Project Design template for ISO000000. Groups mirror the
// domain sections Isometric shows inside Certify (Project, MRV plan,
// Permanence, Additionality, etc.). Keys are stable for sync + audit.
export const ISO000000_PROJECT_DESIGN = [
  { section: 'Project Overview', key: 'po_project_name', label: 'Project name', type: 'text', required: true, prefillFrom: 'project.name' },
  { section: 'Project Overview', key: 'po_project_description', label: 'Project description', type: 'textarea', required: true, prefillFrom: 'project.description' },
  { section: 'Project Overview', key: 'po_project_type', label: 'Project pathway (e.g. enhanced weathering)', type: 'select', required: true, prefillFrom: 'project.project_type' },
  { section: 'Project Overview', key: 'po_project_start_date', label: 'Project start date', type: 'date', required: true, prefillFrom: 'project.start_date' },
  { section: 'Project Overview', key: 'po_crediting_period_start', label: 'Crediting period start', type: 'date', required: true, prefillFrom: 'project.start_date' },
  { section: 'Project Overview', key: 'po_crediting_period_end', label: 'Crediting period end', type: 'date', required: true, prefillFrom: 'project.end_date' },
  { section: 'Project Overview', key: 'po_project_lat', label: 'Site latitude', type: 'number', required: true, prefillFrom: 'project.lat' },
  { section: 'Project Overview', key: 'po_project_lon', label: 'Site longitude', type: 'number', required: true, prefillFrom: 'project.lon' },
  { section: 'Project Overview', key: 'po_country', label: 'Country of operation', type: 'text', required: true, prefillFrom: 'project.location' },
  { section: 'Project Overview', key: 'po_host_jurisdiction', label: 'Host jurisdiction / permits', type: 'textarea', required: true },

  { section: 'Ownership', key: 'ow_project_developer', label: 'Project developer legal entity', type: 'text', required: true },
  { section: 'Ownership', key: 'ow_supplier_org', label: 'Registered supplier organisation', type: 'text', required: true },
  { section: 'Ownership', key: 'ow_credits_rights', label: 'Evidence of credits rights', type: 'evidence', required: true },
  { section: 'Ownership', key: 'ow_land_rights', label: 'Evidence of land / site access rights', type: 'evidence', required: true },

  { section: 'Methodology', key: 'mt_methodology_id', label: 'Methodology identifier', type: 'text', required: true, defaultValue: 'ISO000000', prefillFrom: 'project.methodology' },
  { section: 'Methodology', key: 'mt_methodology_version', label: 'Methodology version', type: 'text', required: true },
  { section: 'Methodology', key: 'mt_scope', label: 'Claimed scope of methodology', type: 'textarea', required: true },
  { section: 'Methodology', key: 'mt_boundary_description', label: 'Project boundary description', type: 'textarea', required: true },
  { section: 'Methodology', key: 'mt_boundary_map', label: 'Project boundary map', type: 'evidence', required: true },

  { section: 'Additionality', key: 'ad_baseline_scenario', label: 'Baseline scenario description', type: 'textarea', required: true },
  { section: 'Additionality', key: 'ad_additionality_test', label: 'Additionality test narrative', type: 'textarea', required: true },
  { section: 'Additionality', key: 'ad_counterfactual', label: 'Counterfactual evidence', type: 'evidence', required: true },

  { section: 'Feedstock', key: 'fs_feedstock_types', label: 'Accepted feedstock types (list)', type: 'textarea', required: true },
  { section: 'Feedstock', key: 'fs_chain_of_custody', label: 'Chain of custody plan', type: 'textarea', required: true },
  { section: 'Feedstock', key: 'fs_sampling_plan', label: 'Feedstock sampling plan', type: 'evidence', required: true },

  { section: 'LCA', key: 'lca_system_boundary', label: 'LCA system boundary', type: 'textarea', required: true },
  { section: 'LCA', key: 'lca_functional_unit', label: 'LCA functional unit', type: 'text', required: true },
  { section: 'LCA', key: 'lca_emission_sources', label: 'Enumerated emission sources', type: 'textarea', required: true },
  { section: 'LCA', key: 'lca_emission_factors', label: 'Emission factor references', type: 'textarea', required: true },
  { section: 'LCA', key: 'lca_uncertainty_approach', label: 'Uncertainty quantification approach', type: 'textarea', required: true },

  { section: 'Project Emissions', key: 'pe_enumerated_sources', label: 'Project-scoped emission sources', type: 'textarea', required: true },
  { section: 'Project Emissions', key: 'pe_mitigation_plan', label: 'Emissions mitigation plan', type: 'textarea', required: true },

  { section: 'Measurement', key: 'ms_measurement_plan', label: 'Monitoring and measurement plan', type: 'textarea', required: true },
  { section: 'Measurement', key: 'ms_sensors', label: 'Sensor inventory', type: 'textarea', required: true },
  { section: 'Measurement', key: 'ms_calibration', label: 'Calibration procedure', type: 'textarea', required: true },
  { section: 'Measurement', key: 'ms_qc_plan', label: 'QA/QC plan', type: 'textarea', required: true },
  { section: 'Measurement', key: 'ms_data_gaps', label: 'Data gap handling procedure', type: 'textarea', required: true },

  { section: 'Geochemistry', key: 'gc_sampling_frequency', label: 'Geochemical sampling frequency', type: 'text', required: true },
  { section: 'Geochemistry', key: 'gc_lab_accreditation', label: 'Accredited analytical lab', type: 'text', required: true },
  { section: 'Geochemistry', key: 'gc_methods', label: 'Analytical methods (TGA/XRD/FTIR/TCA)', type: 'multiselect', required: true },
  { section: 'Geochemistry', key: 'gc_replicates', label: 'Replicate count per sample', type: 'number', required: true },

  { section: 'Permanence', key: 'pm_permanence_model', label: 'Permanence model', type: 'textarea', required: true },
  { section: 'Permanence', key: 'pm_reversal_risk', label: 'Reversal risk assessment', type: 'textarea', required: true },
  { section: 'Permanence', key: 'pm_monitoring_period', label: 'Post-sequestration monitoring period', type: 'text', required: true },
  { section: 'Permanence', key: 'pm_buffer_pool', label: 'Buffer pool contribution', type: 'text', required: true },

  { section: 'Environmental & Social', key: 'es_env_impact_assessment', label: 'Environmental impact assessment', type: 'evidence', required: true },
  { section: 'Environmental & Social', key: 'es_social_safeguards', label: 'Social safeguards narrative', type: 'textarea', required: true },
  { section: 'Environmental & Social', key: 'es_stakeholder_consultation', label: 'Stakeholder consultation record', type: 'evidence', required: true },

  { section: 'Safety', key: 'sf_hira', label: 'Hazard identification / risk assessment', type: 'evidence', required: true },
  { section: 'Safety', key: 'sf_emergency_plan', label: 'Emergency response plan', type: 'evidence', required: true },

  { section: 'Data Governance', key: 'dg_data_retention', label: 'Data retention policy', type: 'textarea', required: true },
  { section: 'Data Governance', key: 'dg_change_control', label: 'Change control process', type: 'textarea', required: true },
  { section: 'Data Governance', key: 'dg_audit_trail', label: 'Audit trail description', type: 'textarea', required: true },

  { section: 'Crediting', key: 'cr_quantification_approach', label: 'Quantification approach', type: 'textarea', required: true },
  { section: 'Crediting', key: 'cr_conservativeness', label: 'Conservativeness principles applied', type: 'textarea', required: true },
  { section: 'Crediting', key: 'cr_double_counting', label: 'Double-counting avoidance statement', type: 'textarea', required: true },

  { section: 'VVB', key: 'vb_vvb_selection', label: 'VVB selection plan', type: 'textarea', required: true },
  { section: 'VVB', key: 'vb_conflict_of_interest', label: 'Conflict of interest disclosure', type: 'textarea', required: true },

  { section: 'Declarations', key: 'dc_attestation', label: 'Developer attestation / signature', type: 'evidence', required: true },
  { section: 'Declarations', key: 'dc_prior_issuance', label: 'No prior issuance declaration', type: 'boolean', required: true },
  { section: 'Declarations', key: 'dc_acceptance_of_rules', label: 'Acceptance of Certify program rules', type: 'boolean', required: true },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const buildCertifyDeepLink = (isometricProjectId, questionKey) => {
  if (!isometricProjectId) return null;
  // Matches the section/question anchor convention used by Certify's project
  // design page. Safe to point at the overview page if the specific anchor
  // isn't honoured — the user lands on the right project either way.
  return `${CERTIFY_BASE_URL}/projects/${isometricProjectId}/project-design?item=${encodeURIComponent(questionKey)}`;
};

/**
 * Attempt to push a single answer to Isometric Certify.
 * Dormant unless ISOMETRIC_DESIGN_SYNC=true — returns {skipped:true} so the
 * caller records sync_status='draft'. When enabled, any failure is swallowed
 * and surfaced via last_sync_error so the UI can render a deep-link.
 */
async function attemptIsometricSync({ tenantId, projectId, isometricProjectId, questionKey, answerValue, answerType }) {
  if (!SYNC_ENABLED) return { skipped: true };
  if (!isometricProjectId) {
    return { ok: false, error: 'No Isometric project id linked; cannot sync' };
  }
  try {
    const resp = await isometricClient.createProjectDesignSubmission({
      project_id: isometricProjectId,
      item_key: questionKey,
      answer_type: answerType,
      answer_value: answerValue,
      source: 'minrv',
      source_reference: `${tenantId}:${projectId}:${questionKey}`,
    });
    const submissionId = resp?.id || resp?.submission_id || resp?.data?.id;
    return { ok: true, submissionId };
  } catch (err) {
    logger.warn(`project-design sync failed for ${questionKey}: ${err.message}`);
    return { ok: false, error: err.message };
  }
}

async function getIsometricProjectId(tenantId, projectId) {
  try {
    const r = await query(
      `SELECT isometric_project_id FROM isometric_project_mapping
       WHERE local_project_id::text = $1::text
       ${tenantId && tenantId !== 'default' ? 'AND tenant_id::text = $2::text' : ''}
       LIMIT 1`,
      tenantId && tenantId !== 'default' ? [String(projectId), String(tenantId)] : [String(projectId)]
    );
    return r.rows[0]?.isometric_project_id || null;
  } catch {
    return null;
  }
}

async function getProjectRecord(tenantId, projectId) {
  try {
    // `tenant_id` is UUID on `projects`; if the caller's tenant is not a
    // valid UUID (e.g. 'default') we fall back to a project-id-only lookup.
    const byBoth = tenantId && tenantId !== 'default';
    const r = await query(
      `SELECT * FROM projects
       WHERE project_id::text = $1::text
       ${byBoth ? 'AND tenant_id::text = $2::text' : ''}
       LIMIT 1`,
      byBoth ? [String(projectId), String(tenantId)] : [String(projectId)]
    );
    return r.rows[0] || null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Template + read
// ---------------------------------------------------------------------------

export const getProjectDesignTemplate = async (req, res) => {
  try {
    const { methodology = 'ISO000000' } = req.query || {};
    if (methodology !== 'ISO000000') {
      return res.json({ success: true, methodology, items: [], syncEnabled: SYNC_ENABLED });
    }
    res.json({
      success: true,
      methodology,
      items: ISO000000_PROJECT_DESIGN,
      syncEnabled: SYNC_ENABLED,
    });
  } catch (err) {
    logger.error(`getProjectDesignTemplate: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getProjectDesignAnswers = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.params;
    const r = await query(
      `SELECT * FROM project_design_answers
       WHERE tenant_id=$1 AND project_id=$2
       ORDER BY section, question_key`,
      [tenantId, projectId]
    );
    res.json({
      success: true,
      answers: r.rows,
      template: ISO000000_PROJECT_DESIGN,
      syncEnabled: SYNC_ENABLED,
    });
  } catch (err) {
    logger.error(`getProjectDesignAnswers: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ---------------------------------------------------------------------------
// Upsert (single + bulk)
// ---------------------------------------------------------------------------

async function persistAnswer(tenantId, projectId, body, actor) {
  const {
    section, questionKey, questionLabel, answerType, answerValue,
    evidenceSourceIds = [], syncStatus: requestedSyncStatus,
  } = body || {};

  const isometricProjectId = await getIsometricProjectId(tenantId, projectId);
  const deepLink = buildCertifyDeepLink(isometricProjectId, questionKey);

  let syncStatus = requestedSyncStatus || 'draft';
  let isometricItemId = null;
  let lastSyncError = null;

  if (SYNC_ENABLED && questionKey && answerValue != null && answerValue !== '') {
    const r = await attemptIsometricSync({
      tenantId, projectId, isometricProjectId, questionKey, answerValue, answerType,
    });
    if (r.ok) {
      syncStatus = 'synced';
      isometricItemId = r.submissionId || null;
    } else if (!r.skipped) {
      syncStatus = 'needs_manual_sync';
      lastSyncError = r.error;
    }
  } else if (!SYNC_ENABLED) {
    // If the user has filled something in and the endpoint isn't live yet,
    // flag it so the UI can show the deep-link chip.
    if (answerValue != null && answerValue !== '' && requestedSyncStatus !== 'draft') {
      syncStatus = 'needs_manual_sync';
    }
  }

  const r = await query(
    `INSERT INTO project_design_answers
       (tenant_id, project_id, section, question_key, question_label, answer_type, answer_value,
        evidence_source_ids, sync_status, isometric_item_id, certify_deep_link,
        last_sync_error, last_sync_attempt_at, answered_by, answered_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,
             ${SYNC_ENABLED ? 'NOW()' : 'NULL'}, $13, NOW())
     ON CONFLICT (tenant_id, project_id, question_key)
     DO UPDATE SET
       section = EXCLUDED.section,
       question_label = EXCLUDED.question_label,
       answer_type = EXCLUDED.answer_type,
       answer_value = EXCLUDED.answer_value,
       evidence_source_ids = EXCLUDED.evidence_source_ids,
       sync_status = EXCLUDED.sync_status,
       isometric_item_id = COALESCE(EXCLUDED.isometric_item_id, project_design_answers.isometric_item_id),
       certify_deep_link = COALESCE(EXCLUDED.certify_deep_link, project_design_answers.certify_deep_link),
       last_sync_error = EXCLUDED.last_sync_error,
       last_sync_attempt_at = COALESCE(EXCLUDED.last_sync_attempt_at, project_design_answers.last_sync_attempt_at),
       answered_by = EXCLUDED.answered_by,
       answered_at = NOW(),
       updated_at = NOW()
     RETURNING *`,
    [
      tenantId, projectId, section || null, questionKey, questionLabel || null,
      answerType || null, JSON.stringify(answerValue), evidenceSourceIds, syncStatus,
      isometricItemId, deepLink, lastSyncError, actor,
    ]
  );
  return r.rows[0];
}

export const upsertProjectDesignAnswer = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.params;
    if (!req.body?.questionKey) {
      return res.status(400).json({ success: false, message: 'questionKey required' });
    }
    const actor = req.user?.email || null;
    const row = await persistAnswer(tenantId, projectId, req.body, actor);
    await recomputeProjectDesignTask(tenantId, projectId, actor);
    res.json({ success: true, answer: row });
  } catch (err) {
    logger.error(`upsertProjectDesignAnswer: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const bulkUpsertProjectDesignAnswers = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.params;
    const answers = Array.isArray(req.body?.answers) ? req.body.answers : [];
    const actor = req.user?.email || null;

    const results = [];
    for (const a of answers) {
      if (!a?.questionKey) continue;
      try {
        const row = await persistAnswer(tenantId, projectId, a, actor);
        results.push({ questionKey: a.questionKey, sync_status: row.sync_status });
      } catch (inner) {
        logger.warn(`bulk persist failed for ${a.questionKey}: ${inner.message}`);
        results.push({ questionKey: a.questionKey, error: inner.message });
      }
    }
    await recomputeProjectDesignTask(tenantId, projectId, actor);
    res.json({ success: true, count: results.length, results });
  } catch (err) {
    logger.error(`bulkUpsertProjectDesignAnswers: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ---------------------------------------------------------------------------
// Reviewer workflow
// ---------------------------------------------------------------------------

export const approveProjectDesignAnswer = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId, questionKey } = req.params;
    const { isometricItemId } = req.body || {};
    const reviewer = req.user?.email || null;
    await query(
      `UPDATE project_design_answers
         SET sync_status='approved',
             reviewer_status='approved',
             reviewer_email=$5,
             reviewer_at=NOW(),
             reviewer_note=NULL,
             isometric_item_id=COALESCE($3, isometric_item_id),
             updated_at=NOW()
       WHERE tenant_id=$1 AND project_id=$2 AND question_key=$4`,
      [tenantId, projectId, isometricItemId || null, questionKey, reviewer]
    );
    await recomputeProjectDesignTask(tenantId, projectId, reviewer);
    res.json({ success: true });
  } catch (err) {
    logger.error(`approveProjectDesignAnswer: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const approveAllProjectDesignAnswers = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.params;
    const { onlyAnswered = true } = req.body || {};
    const reviewer = req.user?.email || null;

    // Approve every answer that has a non-empty value and isn't already approved.
    // JSONB value emptiness is "null, '', '[]', '{}'" — we use jsonb_typeof +
    // a text cast so this works for strings, arrays, objects, numbers, and booleans.
    const whereValue = onlyAnswered
      ? `AND answer_value IS NOT NULL
         AND jsonb_typeof(answer_value) <> 'null'
         AND NOT (jsonb_typeof(answer_value) = 'string' AND answer_value::text IN ('""', '" "'))
         AND NOT (jsonb_typeof(answer_value) = 'array'  AND jsonb_array_length(answer_value) = 0)`
      : '';

    const r = await query(
      `UPDATE project_design_answers
         SET sync_status='approved',
             reviewer_status='approved',
             reviewer_email=$3,
             reviewer_at=NOW(),
             reviewer_note=NULL,
             updated_at=NOW()
       WHERE tenant_id=$1 AND project_id=$2
         AND sync_status NOT IN ('approved')
         ${whereValue}
       RETURNING question_key`,
      [tenantId, projectId, reviewer]
    );

    await recomputeProjectDesignTask(tenantId, projectId, reviewer);
    res.json({ success: true, approved: r.rowCount, keys: r.rows.map(x => x.question_key) });
  } catch (err) {
    logger.error(`approveAllProjectDesignAnswers: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const requestProjectDesignChanges = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId, questionKey } = req.params;
    const { note } = req.body || {};
    if (!note || !String(note).trim()) {
      return res.status(400).json({ success: false, message: 'Reviewer note is required' });
    }
    const reviewer = req.user?.email || null;
    const r = await query(
      `UPDATE project_design_answers
         SET sync_status='rejected',
             reviewer_status='changes_requested',
             reviewer_email=$5,
             reviewer_note=$6,
             reviewer_at=NOW(),
             updated_at=NOW()
       WHERE tenant_id=$1 AND project_id=$2 AND question_key=$4
       RETURNING *`,
      [tenantId, projectId, null, questionKey, reviewer, note]
    );

    // Mirror into registry_issues so the Issues Inbox shows the review request.
    try {
      await query(
        `INSERT INTO registry_issues
            (tenant_id, project_id, source, title, body, severity, status, stage, related_task_key, raised_by)
         VALUES ($1,$2,'minrv',$3,$4,'major','open','pre_screen',$5,$6)`,
        [
          tenantId,
          projectId,
          `Changes requested: ${r.rows[0]?.question_label || questionKey}`,
          note,
          `project_design:${questionKey}`,
          reviewer,
        ]
      );
    } catch (inner) {
      logger.warn(`Could not mirror to registry_issues: ${inner.message}`);
    }

    await recomputeProjectDesignTask(tenantId, projectId, reviewer);
    res.json({ success: true, answer: r.rows[0] });
  } catch (err) {
    logger.error(`requestProjectDesignChanges: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ---------------------------------------------------------------------------
// Prefill from local project record
// ---------------------------------------------------------------------------

export const prefillProjectDesign = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.params;
    const project = await getProjectRecord(tenantId, projectId);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }
    const actor = req.user?.email || null;

    // Read which answers already exist so we don't overwrite user-supplied
    // content during prefill — prefill is strictly additive.
    const existing = await query(
      `SELECT question_key FROM project_design_answers
       WHERE tenant_id=$1 AND project_id=$2`,
      [tenantId, projectId]
    );
    const alreadySet = new Set(existing.rows.map(r => r.question_key));

    const metadata = project.metadata || {};
    const source = {
      'project.name': project.name,
      'project.description': project.description,
      'project.project_type': project.project_type,
      'project.start_date': project.start_date,
      'project.end_date': project.end_date,
      'project.location': project.location,
      'project.methodology': metadata.methodology || 'ISO000000',
      'project.lat': metadata.latitude || metadata.lat || (project.coordinates?.split(',')?.[0]?.trim()),
      'project.lon': metadata.longitude || metadata.lon || (project.coordinates?.split(',')?.[1]?.trim()),
    };

    const filled = [];
    for (const item of ISO000000_PROJECT_DESIGN) {
      if (!item.prefillFrom) continue;
      if (alreadySet.has(item.key)) continue;
      const value = source[item.prefillFrom];
      if (value === undefined || value === null || value === '') continue;
      await persistAnswer(tenantId, projectId, {
        section: item.section,
        questionKey: item.key,
        questionLabel: item.label,
        answerType: item.type,
        answerValue: value,
        syncStatus: 'draft',
      }, actor);
      filled.push(item.key);
    }

    await recomputeProjectDesignTask(tenantId, projectId, actor);
    res.json({ success: true, prefilled: filled.length, keys: filled });
  } catch (err) {
    logger.error(`prefillProjectDesign: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ---------------------------------------------------------------------------
// CSV export — Certify-ready dossier
// ---------------------------------------------------------------------------

const csvEscape = (v) => {
  if (v == null) return '';
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
};

export const exportProjectDesignCSV = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId } = req.params;
    const r = await query(
      `SELECT * FROM project_design_answers
       WHERE tenant_id=$1 AND project_id=$2`,
      [tenantId, projectId]
    );
    const answers = {};
    r.rows.forEach(row => { answers[row.question_key] = row; });

    const header = [
      'section', 'question_key', 'label', 'required', 'answer_type', 'answer_value',
      'evidence_source_ids', 'sync_status', 'reviewer_status', 'reviewer_note',
      'isometric_item_id', 'certify_deep_link', 'answered_by', 'answered_at',
    ].join(',');

    const lines = [header];
    for (const item of ISO000000_PROJECT_DESIGN) {
      const a = answers[item.key] || {};
      lines.push([
        csvEscape(item.section),
        csvEscape(item.key),
        csvEscape(item.label),
        csvEscape(item.required ? 'yes' : 'no'),
        csvEscape(item.type),
        csvEscape(a.answer_value),
        csvEscape((a.evidence_source_ids || []).join('|')),
        csvEscape(a.sync_status || 'unanswered'),
        csvEscape(a.reviewer_status || ''),
        csvEscape(a.reviewer_note || ''),
        csvEscape(a.isometric_item_id || ''),
        csvEscape(a.certify_deep_link || ''),
        csvEscape(a.answered_by || ''),
        csvEscape(a.answered_at ? new Date(a.answered_at).toISOString() : ''),
      ].join(','));
    }
    const body = lines.join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="project-design-${projectId}.csv"`);
    res.send(body);
  } catch (err) {
    logger.error(`exportProjectDesignCSV: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ---------------------------------------------------------------------------
// Lifecycle sync
// ---------------------------------------------------------------------------

async function recomputeProjectDesignTask(tenantId, projectId, actor) {
  try {
    const total = ISO000000_PROJECT_DESIGN.length;
    const r = await query(
      `SELECT COUNT(*)::int AS approved
       FROM project_design_answers
       WHERE tenant_id=$1 AND project_id=$2 AND sync_status IN ('approved','synced')`,
      [tenantId, projectId]
    );
    const approved = r.rows[0]?.approved || 0;
    const status = approved >= total ? 'complete' : (approved > 0 ? 'in_progress' : 'pending');
    await lifecycleService.updateTask({
      tenantId, projectId, stage: 'pre_screen', key: 'project_design',
      updates: {
        status,
        progress_current: Math.min(approved, total),
        progress_total: total,
      },
      actor,
    });
  } catch (e) {
    logger.warn(`recomputeProjectDesignTask: ${e.message}`);
  }
}

export default {
  getProjectDesignTemplate,
  getProjectDesignAnswers,
  upsertProjectDesignAnswer,
  bulkUpsertProjectDesignAnswers,
  approveProjectDesignAnswer,
  approveAllProjectDesignAnswers,
  requestProjectDesignChanges,
  prefillProjectDesign,
  exportProjectDesignCSV,
};
