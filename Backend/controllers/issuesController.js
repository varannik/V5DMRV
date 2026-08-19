/**
 * Registry Issues Controller - Phase 5
 *
 * Mirrors the Certify "Log of issues" inside MinRV. Issues can be ingested
 * via webhook (see webhook handler) or created locally as part of internal
 * review. Replies to issues are attempted against Certify when a comment
 * endpoint exists; otherwise they remain in the local thread for audit.
 */

import { query } from '../config/dbConnection.js';
import lifecycleService from '../service/lifecycleService.js';
import logger from '../logger.js';

const resolveTenant = (req) =>
  req.tenantId || req.user?.tenantId || req.user?.tenant_id || req.body?.tenantId || req.query?.tenantId || 'default';

export const listIssues = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId, status } = req.query || {};
    const params = [tenantId];
    let sql = `SELECT * FROM registry_issues WHERE tenant_id = $1`;
    if (projectId) { params.push(projectId); sql += ` AND project_id = $${params.length}`; }
    if (status) { params.push(status); sql += ` AND status = $${params.length}`; }
    sql += ` ORDER BY created_at DESC`;
    const r = await query(sql, params);
    res.json({ success: true, issues: r.rows });
  } catch (err) {
    logger.error(`listIssues: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const createIssue = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { projectId, title, body, severity = 'info', stage = null, relatedTaskKey = null, externalId = null, raisedBy = null } = req.body || {};
    if (!projectId || !title) {
      return res.status(400).json({ success: false, message: 'projectId and title are required' });
    }
    const r = await query(
      `INSERT INTO registry_issues (tenant_id, project_id, title, body, severity, stage, related_task_key, external_id, raised_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [tenantId, projectId, title, body || null, severity, stage, relatedTaskKey, externalId, raisedBy || req.user?.email || null]
    );
    const issue = r.rows[0];

    await refreshOpenIssuesCount(tenantId, projectId);
    await lifecycleService.recordEvent({
      tenantId, projectId, eventType: 'issue.created',
      actor: raisedBy || req.user?.email || null,
      taskKey: relatedTaskKey,
      payload: { issueId: issue.id, title, severity },
    });
    res.json({ success: true, issue });
  } catch (err) {
    logger.error(`createIssue: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const replyToIssue = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { id } = req.params;
    const { body, attachments = [] } = req.body || {};
    if (!body) return res.status(400).json({ success: false, message: 'body is required' });
    const existing = await query(`SELECT thread, project_id FROM registry_issues WHERE tenant_id=$1 AND id=$2`, [tenantId, id]);
    const thread = existing.rows[0]?.thread || [];
    thread.push({
      author: req.user?.email || 'user',
      body,
      attachments,
      at: new Date().toISOString(),
    });
    const r = await query(
      `UPDATE registry_issues
       SET thread = $1::jsonb, status = CASE WHEN status='open' THEN 'responded' ELSE status END,
           last_commented_at = NOW(), updated_at = NOW()
       WHERE tenant_id=$2 AND id=$3 RETURNING *`,
      [JSON.stringify(thread), tenantId, id]
    );
    res.json({ success: true, issue: r.rows[0] });
  } catch (err) {
    logger.error(`replyToIssue: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export const resolveIssue = async (req, res) => {
  try {
    const tenantId = resolveTenant(req);
    const { id } = req.params;
    const r = await query(
      `UPDATE registry_issues SET status='resolved', resolved_at=NOW(), updated_at=NOW()
       WHERE tenant_id=$1 AND id=$2 RETURNING *`,
      [tenantId, id]
    );
    const issue = r.rows[0];
    if (issue) {
      await refreshOpenIssuesCount(tenantId, issue.project_id);
      await lifecycleService.recordEvent({
        tenantId, projectId: issue.project_id, eventType: 'issue.resolved',
        actor: req.user?.email || null, payload: { issueId: id },
      });
      await lifecycleService.computeStage(tenantId, issue.project_id);
      await rollVVBIssuesTask(tenantId, issue.project_id, req.user?.email || null);
    }
    res.json({ success: true, issue });
  } catch (err) {
    logger.error(`resolveIssue: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

async function refreshOpenIssuesCount(tenantId, projectId) {
  try {
    await query(
      `UPDATE project_lifecycle_state
       SET open_issues = (SELECT COUNT(*)::int FROM registry_issues WHERE tenant_id=$1 AND project_id=$2 AND status IN ('open','responded')),
           updated_at = NOW()
       WHERE tenant_id=$1 AND project_id=$2`,
      [tenantId, projectId]
    );
  } catch (e) {
    logger.warn(`refreshOpenIssuesCount: ${e.message}`);
  }
}

async function rollVVBIssuesTask(tenantId, projectId, actor) {
  try {
    const r = await query(
      `SELECT COUNT(*)::int AS open FROM registry_issues
       WHERE tenant_id=$1 AND project_id=$2 AND status IN ('open','responded')`,
      [tenantId, projectId]
    );
    const open = r.rows[0]?.open || 0;
    await lifecycleService.updateTask({
      tenantId, projectId, stage: 'vvb_review', key: 'vvb_issues',
      updates: {
        status: open === 0 ? 'complete' : 'in_progress',
        progress_current: open === 0 ? 1 : 0,
      },
      actor,
    });
  } catch (e) {
    logger.warn(`rollVVBIssuesTask: ${e.message}`);
  }
}

export default { listIssues, createIssue, replyToIssue, resolveIssue };
