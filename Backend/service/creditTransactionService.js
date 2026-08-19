import { query } from '../config/dbConnection.js';
import logger from '../logger.js';
import isometricCertifyService from './isometricCertifyService.js';
import { getLedgerAdapter } from './ledger/registryLedgerRouter.js';
import { resolveEnvironment, resolveTenantId } from './ledger/ledgerContext.js';

async function logCreditMutation(req, registry, operation, result, body) {
  try {
    const tenantId = resolveTenantId(req);
    const userId = req.user?.sub || req.user?.userId || req.user?.email || 'unknown';
    const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '';
    const inner = result?.data || {};
    const entityId = inner.id || inner.url || 'unknown';

    await query(
      `INSERT INTO audit_logs (tenant_id, user_id, action, entity_type, entity_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        tenantId,
        userId,
        `credit.${operation}`,
        `${registry}_credit`,
        entityId,
        JSON.stringify({
          registry,
          operation,
          entityId,
          quantityKg: body?.quantity_kg,
          batchCount: body?.credit_batch_quantities?.length,
        }),
        ip,
      ],
    );
  } catch (err) {
    logger.warn(`Credit audit log failed: ${err.message}`);
  }
}

async function scheduleBatchResync(tenantId, registry) {
  if (registry !== 'isometric') return;
  isometricCertifyService.syncCreditBatches(tenantId).catch((err) => {
    logger.warn(`Post-mutation credit batch sync failed: ${err.message}`);
  });
}

/**
 * Orchestrate ledger credit mutations with audit logging and batch re-sync.
 */
export async function executeCreditMutation(req, registry, operation, body) {
  const adapter = getLedgerAdapter(registry);
  if (!adapter) {
    const err = new Error(`Registry not supported: ${registry}`);
    err.status = 404;
    throw err;
  }

  const tenantId = resolveTenantId(req);
  const environment = resolveEnvironment(req);

  let result;
  switch (operation) {
    case 'delivery':
      result = await adapter.createDelivery(tenantId, environment, body);
      break;
    case 'transfer':
      result = await adapter.createTransfer(tenantId, environment, body);
      break;
    case 'retirement':
      result = await adapter.createRetirement(tenantId, environment, body);
      break;
    case 'stripe_checkout':
      result = await adapter.createStripeCheckout(tenantId, environment, body);
      break;
    default: {
      const err = new Error(`Unknown credit operation: ${operation}`);
      err.status = 400;
      throw err;
    }
  }

  await logCreditMutation(req, registry, operation, result, body);
  scheduleBatchResync(tenantId, registry);

  return result;
}

export default { executeCreditMutation };
