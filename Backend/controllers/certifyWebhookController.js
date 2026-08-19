/**
 * Certify Inbound Webhook Handler - Phase 7
 *
 * Receives webhooks from Isometric, validates the signature, updates the
 * MinRV lifecycle state accordingly, broadcasts to SSE subscribers, and
 * persists a delivery record.
 *
 * Supported events (ignore unknown):
 *   - project.status_changed
 *   - ghg_statement.submitted / verified / rejected
 *   - issue.created / issue.resolved
 *   - issuance.created
 *   - retirement.created / delivery.created / transfer.created (informational)
 */

import crypto from 'crypto';
import { query } from '../config/dbConnection.js';
import lifecycleService from '../service/lifecycleService.js';
import lifecycleStream from './lifecycleStreamController.js';
import logger from '../logger.js';

// Production webhook delivery MUST be signed. In production we fail closed
// when ISOMETRIC_WEBHOOK_SECRET is missing to avoid accepting spoofed events.
// In non-production environments we accept unsigned payloads so local dev and
// staging harnesses keep working, but we surface a warning so the gap is loud.
const verifySignature = (req) => {
  const secret = process.env.ISOMETRIC_WEBHOOK_SECRET;
  const isProd = process.env.NODE_ENV === 'production';
  if (!secret) {
    if (isProd) return false;
    logger.warn(
      'ISOMETRIC_WEBHOOK_SECRET is unset — accepting webhook without HMAC (non-prod only).'
    );
    return true;
  }
  const sig = req.headers['x-isometric-signature'] || req.headers['x-signature'];
  if (!sig) return false;
  try {
    const raw = JSON.stringify(req.body);
    const hmac = crypto.createHmac('sha256', secret).update(raw).digest('hex');
    const expected = Buffer.from(hmac);
    const provided = Buffer.from(String(sig));
    if (expected.length !== provided.length) return false;
    return crypto.timingSafeEqual(expected, provided);
  } catch {
    return false;
  }
};

const findLocalProjectId = async (tenantId, isometricProjectId) => {
  if (!isometricProjectId) return null;
  try {
    const r = await query(
      `SELECT local_project_id FROM isometric_project_mapping
       WHERE tenant_id=$1 AND isometric_project_id=$2 LIMIT 1`,
      [tenantId, isometricProjectId]
    );
    return r.rows[0]?.local_project_id || null;
  } catch {
    return null;
  }
};

export const handleCertifyWebhook = async (req, res) => {
  try {
    if (!verifySignature(req)) {
      return res.status(401).json({ success: false, message: 'invalid signature' });
    }
    const event = req.body || {};
    const type = event.type || event.event_type || 'unknown';
    const tenantId = req.headers['x-tenant-id'] || 'default';
    const isoProjectId = event?.data?.project_id || event?.project_id;
    const localProjectId = isoProjectId ? await findLocalProjectId(tenantId, isoProjectId) : null;

    await query(
      `INSERT INTO webhook_deliveries (event_type, payload, response_status, response_body, attempts, delivered_at)
       VALUES ($1, $2, 200, 'accepted', 1, NOW())`,
      [type, JSON.stringify(event)]
    );

    if (!localProjectId) {
      return res.json({ success: true, accepted: true, note: 'no project mapping' });
    }

    switch (type) {
      case 'project.status_changed': {
        const status = String(event?.data?.status || '').toLowerCase();
        if (status.includes('validated')) {
          await lifecycleService.markTask({ tenantId, projectId: localProjectId, stage: 'validated', key: 'validated_state', status: 'complete' });
        }
        break;
      }
      case 'ghg_statement.submitted':
        await lifecycleService.markTask({ tenantId, projectId: localProjectId, stage: 'awaiting_verification', key: 'ghg_statement', status: 'complete' });
        break;
      case 'ghg_statement.verified':
        await lifecycleService.markTask({ tenantId, projectId: localProjectId, stage: 'verified', key: 'verification_complete', status: 'complete' });
        break;
      case 'issuance.created':
        await lifecycleService.markTask({ tenantId, projectId: localProjectId, stage: 'issued', key: 'credits_issued', status: 'complete' });
        break;
      case 'issue.created':
        await query(
          `INSERT INTO registry_issues (tenant_id, project_id, source, external_id, title, body, severity, stage, status)
           VALUES ($1,$2,'isometric',$3,$4,$5,$6,$7,'open')
           ON CONFLICT DO NOTHING`,
          [tenantId, localProjectId, event?.data?.id || null, event?.data?.title || 'Issue raised', event?.data?.body || '', event?.data?.severity || 'info', event?.data?.stage || null]
        );
        await query(
          `UPDATE project_lifecycle_state SET open_issues = open_issues + 1, updated_at=NOW() WHERE tenant_id=$1 AND project_id=$2`,
          [tenantId, localProjectId]
        );
        break;
      case 'issue.resolved':
        await query(
          `UPDATE registry_issues SET status='resolved', resolved_at=NOW(), updated_at=NOW()
           WHERE tenant_id=$1 AND project_id=$2 AND external_id=$3`,
          [tenantId, localProjectId, event?.data?.id || null]
        );
        await query(
          `UPDATE project_lifecycle_state SET open_issues = GREATEST(0, open_issues - 1), updated_at=NOW() WHERE tenant_id=$1 AND project_id=$2`,
          [tenantId, localProjectId]
        );
        break;
      default:
        break;
    }

    await lifecycleService.recordEvent({
      tenantId, projectId: localProjectId,
      eventType: `webhook.${type}`,
      payload: event?.data || event || {},
    });

    const fresh = await lifecycleService.getLifecycle(tenantId, localProjectId);
    lifecycleStream.publish(localProjectId, { type: 'update', data: fresh });

    res.json({ success: true, accepted: true });
  } catch (err) {
    logger.error(`handleCertifyWebhook: ${err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export default { handleCertifyWebhook };
