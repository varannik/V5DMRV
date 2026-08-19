/**
 * Thin MRV aggregation endpoints for the Certify workspace UI.
 * Composes existing lifecycle / issues / documents services — no new domain model.
 */

import { query } from '../config/dbConnection.js';
import lifecycleService from '../service/lifecycleService.js';
import documentService from '../service/documentService.js';
import logger from '../logger.js';

const resolveTenantId = (req) =>
  req.tenantId ||
  req.user?.tenantId ||
  req.user?.tenant_id ||
  req.body?.tenantId ||
  req.query?.tenantId ||
  'default';

const STAGE_LABELS = {
  draft: 'Draft',
  pre_screen: 'Pre-screen',
  vvb_review: 'VVB Review',
  validated: 'Validated',
  awaiting_verification: 'Awaiting Verification',
  verified: 'Verified',
  issued: 'Issued',
};

function severityScore(openFindings, stage) {
  if (openFindings > 0) return 100 + openFindings;
  if (stage === 'vvb_review' || stage === 'awaiting_verification') return 40;
  if (stage === 'draft' || stage === 'pre_screen') return 20;
  return 0;
}

async function countOpenIssues(tenantId, projectId) {
  try {
    const r = await query(
      `SELECT COUNT(*)::int AS c FROM registry_issues
       WHERE tenant_id = $1 AND project_id = $2 AND status IN ('open','responded')`,
      [tenantId, projectId],
    );
    return r.rows[0]?.c || 0;
  } catch {
    return 0;
  }
}

async function docsSummary(tenantId, projectId, methodology) {
  try {
    const required = await documentService.getRequiredDocuments(methodology || null);
    const requiredList = [
      ...(required.required_reports || []),
      ...(required.supporting_documents || []),
    ];
    const docs = await documentService.getProjectDocuments(tenantId, projectId).catch(() => []);
    const uploaded = new Set((docs || []).map((d) => d.document_type));
    const missing = requiredList.filter((r) => {
      const type = typeof r === 'string' ? r : r.document_type || r.type;
      return type && !uploaded.has(type);
    }).length;
    return { docsMissing: missing, docsTotal: requiredList.length };
  } catch {
    return { docsMissing: 0, docsTotal: 0 };
  }
}

export const getPortfolio = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const projectsRes = await query(
      `SELECT project_id, name, status, methodology, registry
       FROM projects WHERE tenant_id = $1 ORDER BY name ASC`,
      [tenantId],
    ).catch(() => ({ rows: [] }));

    const rows = [];
    for (const p of projectsRes.rows || []) {
      const projectId = String(p.project_id);
      let stage = 'draft';
      let nextAction = 'Open overview';
      let openFindings = 0;
      try {
        const life = await lifecycleService.getLifecycle(tenantId, projectId);
        stage = life?.state?.stage || 'draft';
        const incomplete = (life?.tasks || []).find(
          (t) => t.status !== 'complete' && t.status !== 'approved',
        );
        if (incomplete?.title) nextAction = incomplete.title;
        else if (incomplete?.key) nextAction = incomplete.key;
        openFindings = await countOpenIssues(tenantId, projectId);
        if (openFindings > 0) {
          nextAction = `Resolve ${openFindings} finding${openFindings === 1 ? '' : 's'}`;
        }
      } catch (err) {
        logger.warn(`portfolio project ${projectId}: ${err.message}`);
      }

      rows.push({
        id: projectId,
        name: p.name || 'Untitled',
        registry: p.registry || 'Isometric',
        stage,
        stageLabel: STAGE_LABELS[stage] || stage,
        nextAction,
        openFindings,
        severity: severityScore(openFindings, stage),
      });
    }

    rows.sort((a, b) => b.severity - a.severity);
    res.json({ success: true, data: rows });
  } catch (err) {
    logger.error(`getPortfolio: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getProjectOverview = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId } = req.params;
    if (!projectId) {
      return res.status(400).json({ success: false, message: 'projectId required' });
    }

    const [lifecycle, openFindings, eventsRes, projectRes] = await Promise.all([
      lifecycleService.getLifecycle(tenantId, projectId).catch(() => null),
      countOpenIssues(tenantId, projectId),
      query(
        `SELECT id, event_type AS type, payload, created_at
         FROM lifecycle_event_log
         WHERE tenant_id = $1 AND project_id = $2
         ORDER BY created_at DESC LIMIT 8`,
        [tenantId, projectId],
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT methodology, name FROM projects WHERE tenant_id = $1 AND project_id = $2 LIMIT 1`,
        [tenantId, projectId],
      ).catch(() => ({ rows: [] })),
    ]);

    const methodology = projectRes.rows[0]?.methodology;
    const { docsMissing, docsTotal } = await docsSummary(tenantId, projectId, methodology);

    let readiness = null;
    try {
      const eng = await query(
        `SELECT * FROM vvb_engagements WHERE tenant_id = $1 AND project_id = $2
         ORDER BY created_at DESC LIMIT 1`,
        [tenantId, projectId],
      ).catch(() => ({ rows: [] }));
      readiness = {
        mode: eng.rows[0] ? 'engaged' : 'none',
        label: eng.rows[0] ? 'VVB engaged' : 'No VVB',
        tone: eng.rows[0] ? 'green' : 'amber',
      };
    } catch {
      readiness = { mode: 'none', label: 'No VVB', tone: 'amber' };
    }

    const incomplete = (lifecycle?.tasks || []).find(
      (t) => t.status !== 'complete' && t.status !== 'approved',
    );

    let nextAction = null;
    if (openFindings > 0) {
      nextAction = {
        label: `Resolve ${openFindings} open finding${openFindings === 1 ? '' : 's'}`,
        href: `/p/${projectId}/submissions`,
      };
    } else if (docsMissing > 0) {
      nextAction = {
        label: `Upload ${docsMissing} missing document${docsMissing === 1 ? '' : 's'}`,
        href: `/p/${projectId}/evidence`,
      };
    } else if (incomplete) {
      nextAction = {
        label: incomplete.title || incomplete.key || 'Continue setup',
        href: `/p/${projectId}/overview`,
      };
    } else {
      nextAction = {
        label: 'Review monitoring data for this period',
        href: `/p/${projectId}/monitoring`,
      };
    }

    const recentEvents = (eventsRes.rows || []).map((e) => ({
      id: e.id,
      type: e.type,
      message: e.payload?.message || e.type,
      created_at: e.created_at,
    }));

    res.json({
      success: true,
      data: {
        lifecycle,
        readiness,
        openFindings,
        docsMissing,
        docsTotal,
        nextAction,
        recentEvents,
        projectName: projectRes.rows[0]?.name || null,
      },
    });
  } catch (err) {
    logger.error(`getProjectOverview: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getSubmitGate = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId } = req.params;
    if (!projectId) {
      return res.status(400).json({ success: false, message: 'projectId required' });
    }

    const lifecycle = await lifecycleService.getLifecycle(tenantId, projectId).catch(() => null);
    const openFindings = await countOpenIssues(tenantId, projectId);
    const projectRes = await query(
      `SELECT methodology FROM projects WHERE tenant_id = $1 AND project_id = $2 LIMIT 1`,
      [tenantId, projectId],
    ).catch(() => ({ rows: [] }));
    const { docsMissing } = await docsSummary(
      tenantId,
      projectId,
      projectRes.rows[0]?.methodology,
    );

    const reasons = [];
    if (openFindings > 0) {
      reasons.push({
        key: 'findings',
        message: `${openFindings} open finding(s)`,
        href: `/p/${projectId}/submissions`,
        severity: 'block',
      });
    }
    if (docsMissing > 0) {
      reasons.push({
        key: 'docs_missing',
        message: `${docsMissing} required document(s) missing`,
        href: `/p/${projectId}/evidence`,
        severity: 'block',
      });
    }

    let dq = null;
    try {
      const { getLatestPreflight, getPreflightHealth } = await import(
        '../service/datasentinel/preflightService.js'
      );
      const health = await getPreflightHealth();
      const latest = await getLatestPreflight({
        tenantId,
        localProjectId: projectId,
        periodKey: req.query.periodKey || req.query.period || undefined,
      });
      if (health.enabled && health.configured) {
        if (!latest || latest.status !== 'completed') {
          reasons.push({
            key: 'dq_preflight_required',
            message: 'Run Pre-flight before submit',
            href: `/p/${projectId}/preflight`,
            severity: 'block',
          });
          dq = {
            mode: 'datasentinel',
            hasRun: Boolean(latest),
            status: latest?.status || null,
            gatePassed: null,
            highViolationCount: latest?.highViolationCount ?? 0,
            readinessScore: latest?.readinessScore ?? null,
          };
        } else {
          const high =
            (latest.highViolationCount || 0) + (latest.criticalViolationCount || 0);
          const gateFailed = latest.gatePassed === false || high > 0;
          if (gateFailed) {
            reasons.push({
              key: 'dq_gate',
              message:
                high > 0
                  ? `${high} high/critical DQ violation(s)`
                  : 'Data quality gate failed',
              href: `/p/${projectId}/preflight`,
              severity: 'block',
            });
          }
          dq = {
            mode: 'datasentinel',
            hasRun: true,
            status: latest.status,
            gatePassed: latest.gatePassed,
            highViolationCount: high,
            readinessScore: latest.readinessScore,
          };
        }
      }
    } catch (err) {
      logger.warn(`getSubmitGate DQ: ${err.message}`);
    }

    // Raw-derived inputs must trace to a DQ run that passed, or carry a recorded
    // override reason. An input that traces to neither is unverifiable.
    let rawData = null;
    try {
      const res = await query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (
                  WHERE r.gate_passed IS NOT TRUE AND a.override_reason IS NULL
                )::int AS untraced,
                COUNT(*) FILTER (WHERE a.override_reason IS NOT NULL)::int AS overridden,
                COUNT(DISTINCT a.batch_id)::int AS batches
         FROM monitoring_applied_inputs a
         LEFT JOIN preflight_runs r ON r.id = a.dq_run_id
         WHERE a.tenant_id = $1 AND a.local_project_id = $2`,
        [tenantId, projectId],
      );
      const row = res.rows[0];
      if (row && row.total > 0) {
        rawData = {
          appliedInputs: row.total,
          batches: row.batches,
          untraced: row.untraced,
          overridden: row.overridden,
        };
        if (row.untraced > 0) {
          reasons.push({
            key: 'raw_data_dq_untraced',
            message: `${row.untraced} raw-derived input(s) do not trace to a passing data quality run`,
            href: `/p/${projectId}/monitoring`,
            severity: 'block',
          });
        }
        if (row.overridden > 0) {
          reasons.push({
            key: 'raw_data_dq_overridden',
            message: `${row.overridden} raw-derived input(s) were applied with a data quality override`,
            href: `/p/${projectId}/monitoring`,
            severity: 'warn',
          });
        }
      }
    } catch (err) {
      logger.warn(`getSubmitGate raw data: ${err.message}`);
    }

    const hardBlock = reasons.some((r) => r.severity === 'block');
    res.json({
      success: true,
      data: {
        canSubmit: !hardBlock,
        mode: 'block',
        reasons,
        lifecycleStage: lifecycle?.state?.stage || null,
        docsMissing,
        openFindings,
        dq,
        rawData,
      },
    });
  } catch (err) {
    logger.error(`getSubmitGate: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};
