/**
 * Issuance Poller (= Issuance Bridge worker)
 *
 * THE ONLY cross-module job between Registry Submission and Registry Ledger.
 *
 * Polls Isometric Registry for supplier/project-scoped issuances and credit_batches
 * on lifecycle projects at `awaiting_verification` or later. New issuances are
 * persisted to mirrors and emit `credits.issued` via the IssuanceBridge event shape
 * (`Backend/service/ledger/issuanceBridge.js`).
 *
 * Does NOT call Certify submit APIs or ledger deliver/transfer/retire.
 *
 * When ISOMETRIC_LEDGER_MODE=mock (default): mirrors still update for lifecycle;
 * ledger UI continues to show mock inventory until live credits + mode=live.
 *
 * Enabled via `ENABLE_ISSUANCE_POLLER=true` and scheduled by `server.js`.
 */

import { query } from '../config/dbConnection.js';
import { isometricProvider } from './isometric/isometricProviderRegistry.js';
import lifecycleService from './lifecycleService.js';
import { toIssuanceBridgeEvent } from './ledger/issuanceBridge.js';
import logger from '../logger.js';

const POLL_INTERVAL_MS = Number(process.env.ISSUANCE_POLL_INTERVAL_MS || 60_000);

async function resolveIsometricProjectId(tenantId, projectId) {
  try {
    const r = await query(
      `SELECT isometric_project_id FROM isometric_project_mapping
       WHERE local_project_id::text = $1::text
         AND tenant_id::text = $2::text
       LIMIT 1`,
      [String(projectId), String(tenantId || 'default')]
    );
    if (r.rows[0]?.isometric_project_id) return r.rows[0].isometric_project_id;
  } catch { /* noop */ }
  try {
    const r2 = await query(
      `SELECT isometric_project_id FROM isometric_project_mapping
       WHERE local_project_id::text = $1::text LIMIT 1`,
      [String(projectId)]
    );
    return r2.rows[0]?.isometric_project_id || null;
  } catch { return null; }
}

async function resolveSupplierId(isometricProjectId) {
  try {
    const resp = await isometricProvider.getProject(isometricProjectId);
    // Registry returns { supplier: { id } } on the project payload.
    return resp?.supplier?.id || resp?.supplier_id || null;
  } catch (e) {
    logger.warn(`resolveSupplierId(${isometricProjectId}): ${e.message}`);
    return null;
  }
}

async function pollProject({ tenantId, projectId, isometricProjectId }) {
  if (!isometricProjectId) return { newIssuances: 0 };

  const supplierId = await resolveSupplierId(isometricProjectId);

  let issuanceNodes = [];
  try {
    if (supplierId) {
      const resp = await isometricProvider.getSupplierIssuances(supplierId, { first: 50 });
      issuanceNodes = resp?.nodes || resp?.data?.nodes || [];
    } else {
      const resp = await isometricProvider.getIssuances({ first: 50 });
      issuanceNodes = resp?.nodes || resp?.data?.nodes || [];
    }
  } catch (e) {
    logger.warn(`pollProject getIssuances(${isometricProjectId}): ${e.message}`);
    return { newIssuances: 0, error: e.message };
  }

  const relevant = issuanceNodes.filter((n) => {
    const pid = n.project?.id || n.project_id;
    return pid && String(pid) === String(isometricProjectId);
  });

  let newCount = 0;
  let newBatchCount = 0;
  for (const iss of relevant) {
    const issuanceId = iss.id;
    if (!issuanceId) continue;

    const upsert = await query(
      `INSERT INTO isometric_issuances_mirror
         (tenant_id, project_id, isometric_project_id, certify_issuance_id, tonnes, vintage_year, issued_at, raw, last_seen_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,NOW())
       ON CONFLICT (tenant_id, project_id, certify_issuance_id)
       DO UPDATE SET last_seen_at = NOW(), raw = EXCLUDED.raw
       RETURNING (xmax = 0) AS inserted`,
      [
        tenantId || 'default',
        String(projectId),
        isometricProjectId,
        issuanceId,
        Number(iss.amount?.credits || iss.credits || iss.tonnes || 0) || null,
        Number(iss.vintage_year || iss.vintage || new Date(iss.issued_at || Date.now()).getUTCFullYear()) || null,
        iss.issued_at || iss.created_at || null,
        JSON.stringify(iss || {}),
      ]
    );
    const wasInserted = upsert.rows[0]?.inserted;
    if (wasInserted) newCount += 1;

    const batchIdsForEvent = [];
    // Pull credit batches for this issuance.
    try {
      const batchResp = await isometricProvider.getIssuanceCreditBatches(issuanceId);
      const batchNodes = batchResp?.nodes || batchResp?.data?.nodes || batchResp || [];
      const batches = Array.isArray(batchNodes) ? batchNodes : [];
      for (const b of batches) {
        const batchId = b.id || b.credit_batch_id;
        if (!batchId) continue;
        batchIdsForEvent.push(String(batchId));
        const ins = await query(
          `INSERT INTO isometric_credit_batches_mirror
             (tenant_id, project_id, certify_issuance_id, certify_batch_id, credits, vintage_year, status, url, raw, last_seen_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,NOW())
           ON CONFLICT (tenant_id, project_id, certify_batch_id)
           DO UPDATE SET last_seen_at = NOW(), raw = EXCLUDED.raw, status = EXCLUDED.status
           RETURNING (xmax = 0) AS inserted`,
          [
            tenantId || 'default',
            String(projectId),
            issuanceId,
            batchId,
            Number(b.credits || b.amount?.credits || 0) || null,
            Number(b.vintage_year || b.vintage || null) || null,
            b.status || null,
            b.url || null,
            JSON.stringify(b || {}),
          ]
        );
        if (ins.rows[0]?.inserted) newBatchCount += 1;
      }
    } catch (e) {
      logger.warn(`pollProject batches(${issuanceId}): ${e.message}`);
    }

    if (wasInserted) {
      const bridgeEvent = toIssuanceBridgeEvent({
        registry: 'isometric',
        projectId,
        registryProjectId: isometricProjectId,
        issuanceId,
        creditBatchIds: batchIdsForEvent,
        issuedAt: iss.issued_at || iss.created_at || null,
        tonnes: iss.amount?.credits || iss.credits || iss.tonnes || null,
        vintageYear: iss.vintage_year || iss.vintage || null,
      });
      try {
        await lifecycleService.recordEvent({
          tenantId: tenantId || 'default',
          projectId,
          eventType: 'credits.issued',
          actor: 'issuance-bridge',
          payload: bridgeEvent,
        });
      } catch { /* noop */ }
    }
  }

  // If we now have any mirrored issuance, mark the lifecycle task + stage.
  if (relevant.length > 0) {
    try {
      await lifecycleService.markTask({
        tenantId: tenantId || 'default',
        projectId,
        stage: 'issued',
        key: 'credits_issued',
        status: 'complete',
        progressCurrent: 1,
        evidence: relevant.slice(0, 10).map((r) => ({ type: 'certify_issuance', id: r.id })),
        actor: 'issuance-poller',
      });
      const totals = await query(
        `SELECT COALESCE(SUM(credits),0) AS issued_credits
         FROM isometric_credit_batches_mirror
         WHERE tenant_id = $1 AND project_id = $2`,
        [tenantId || 'default', String(projectId)]
      );
      await query(
        `UPDATE project_lifecycle_state
         SET issued_credits = $1, last_synced_at = NOW(), updated_at = NOW()
         WHERE tenant_id = $2 AND project_id = $3`,
        [Number(totals.rows[0]?.issued_credits || 0), tenantId || 'default', String(projectId)]
      );
    } catch (e) {
      logger.warn(`pollProject lifecycle bump: ${e.message}`);
    }
  }

  return { newIssuances: newCount, newBatches: newBatchCount };
}

export async function runPollCycle() {
  try {
    const eligible = await query(
      `SELECT tenant_id, project_id FROM project_lifecycle_state
       WHERE stage IN ('awaiting_verification','verified','issued')
          OR is_sandbox = TRUE`
    );
    if (eligible.rows.length === 0) return;

    let totalNew = 0;
    for (const row of eligible.rows) {
      const isoId = await resolveIsometricProjectId(row.tenant_id, row.project_id);
      if (!isoId) continue;
      const result = await pollProject({
        tenantId: row.tenant_id,
        projectId: row.project_id,
        isometricProjectId: isoId,
      });
      totalNew += result.newIssuances || 0;
    }
    if (totalNew > 0) {
      logger.info(`issuancePoller: mirrored ${totalNew} new issuance(s) across ${eligible.rows.length} project(s)`);
    }
  } catch (e) {
    logger.warn(`issuancePoller cycle failed: ${e.message}`);
  }
}

let timer = null;
export function startIssuancePoller() {
  if (timer) return;
  logger.info(`🔁 Issuance poller started (every ${Math.round(POLL_INTERVAL_MS / 1000)}s)`);
  // First run shortly after boot, then on interval.
  setTimeout(() => { runPollCycle().catch(() => {}); }, 10_000);
  timer = setInterval(() => {
    runPollCycle().catch((e) => logger.warn(`issuancePoller: ${e.message}`));
  }, POLL_INTERVAL_MS);
}

export function stopIssuancePoller() {
  if (timer) clearInterval(timer);
  timer = null;
}

export default {
  startIssuancePoller,
  stopIssuancePoller,
  runPollCycle,
};
