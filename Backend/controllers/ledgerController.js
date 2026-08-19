import logger from '../logger.js';
import { getCreditBatchesForTenant } from '../service/creditBatchService.js';
import { executeCreditMutation } from '../service/creditTransactionService.js';
import { getLedgerAdapter } from '../service/ledger/registryLedgerRouter.js';
import { getIsometricCredentials } from '../service/registryCredentials.js';
import isometricLedgerAdapter from '../service/ledger/isometricLedgerAdapter.js';
import {
  ensureTenantCredentials,
  resolveEnvironment,
  resolveTenantId,
} from '../service/ledger/ledgerContext.js';

function adapterFor(req, res) {
  const adapter = getLedgerAdapter(req.params.registry);
  if (!adapter) {
    res.status(404).json({ success: false, message: 'Registry not supported for ledger operations' });
    return null;
  }
  return adapter;
}

function handleError(res, error, label) {
  logger.error(`${label}: ${error.message}`);
  let status = error.status || 500;
  // JWT auth already passed middleware — 401 here is upstream registry auth, not MinRV session
  if (status === 401) {
    status = 502;
  }
  res.status(status).json({
    success: false,
    message: error.message,
    code: error.code,
    detail: error.body,
  });
}

export const getConnectedRegistries = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const environment = resolveEnvironment(req);
    const connected = [];

    if (await isometricLedgerAdapter.isConnected(tenantId, environment)) {
      const creds = await getIsometricCredentials(tenantId, environment);
      const generatedAt = creds?.token_generated_at || creds?.last_verified_at || creds?.created_at;
      let tokenExpiresAt = null;
      if (generatedAt) {
        const expiry = new Date(generatedAt);
        expiry.setFullYear(expiry.getFullYear() + 1);
        tokenExpiresAt = expiry.toISOString();
      }
      connected.push({
        registry: 'isometric',
        environment,
        operations: isometricLedgerAdapter.getSupportedOperations(),
        ledgerMode: isometricLedgerAdapter.getLedgerMode?.() || 'mock',
        tokenExpiresAt,
      });
    }

    res.json({ success: true, data: connected });
  } catch (error) {
    handleError(res, error, 'getConnectedRegistries');
  }
};

export const getLedgerSummary = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const environment = resolveEnvironment(req);
    const rows = [];

    if (await isometricLedgerAdapter.isConnected(tenantId, environment)) {
      const balance = await isometricLedgerAdapter.getCreditBalance(tenantId, environment);
      rows.push({
        registry: 'isometric',
        balance: balance.data,
        organisation: balance.organisation,
      });
    }

    res.json({ success: true, data: { registries: rows } });
  } catch (error) {
    handleError(res, error, 'getLedgerSummary');
  }
};

export const getLedgerBalance = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getCreditBalance(resolveTenantId(req), resolveEnvironment(req));
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerBalance');
  }
};

export const getLedgerBatches = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const tenantId = resolveTenantId(req);
    const environment = resolveEnvironment(req);
    const data = await getCreditBatchesForTenant(
      tenantId,
      req.params.registry,
      environment,
      req.query,
      { projectId: req.query.projectId },
    );
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerBatches');
  }
};

export const getLedgerTransferees = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getTransferees(resolveTenantId(req), resolveEnvironment(req), req.query);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerTransferees');
  }
};

export const getLedgerBeneficiaries = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getBeneficiaries(resolveTenantId(req), resolveEnvironment(req), req.query);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerBeneficiaries');
  }
};

export const getLedgerTransfers = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getTransfers(resolveTenantId(req), resolveEnvironment(req), req.query);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerTransfers');
  }
};

export const getLedgerTransfer = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getTransferById(resolveTenantId(req), resolveEnvironment(req), req.params.transferId);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerTransfer');
  }
};

export const getLedgerTransferCreditBatches = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getTransferCreditBatches(
      resolveTenantId(req),
      resolveEnvironment(req),
      req.params.transferId,
    );
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerTransferCreditBatches');
  }
};

export const getLedgerCreditBatch = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getCreditBatchById(resolveTenantId(req), resolveEnvironment(req), req.params.batchId);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerCreditBatch');
  }
};

export const getLedgerDeliveryCreditBatches = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getDeliveryCreditBatches(
      resolveTenantId(req),
      resolveEnvironment(req),
      req.params.deliveryId,
    );
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerDeliveryCreditBatches');
  }
};

export const getLedgerRetirementCreditBatches = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getRetirementCreditBatches(
      resolveTenantId(req),
      resolveEnvironment(req),
      req.params.retirementId,
    );
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerRetirementCreditBatches');
  }
};

export const getLedgerDeliveries = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getDeliveries(resolveTenantId(req), resolveEnvironment(req), req.query);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerDeliveries');
  }
};

export const getLedgerDelivery = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    if (!adapter.getDeliveryById) {
      return res.status(404).json({ success: false, message: 'Delivery lookup not supported for this registry' });
    }
    const data = await adapter.getDeliveryById(
      resolveTenantId(req),
      resolveEnvironment(req),
      req.params.deliveryId,
    );
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerDelivery');
  }
};

export const getLedgerRetirements = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getRetirements(resolveTenantId(req), resolveEnvironment(req), req.query);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerRetirements');
  }
};

export const getLedgerRetirement = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    if (!adapter.getRetirementById) {
      return res.status(404).json({ success: false, message: 'Retirement lookup not supported for this registry' });
    }
    const data = await adapter.getRetirementById(
      resolveTenantId(req),
      resolveEnvironment(req),
      req.params.retirementId,
    );
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerRetirement');
  }
};

export const getLedgerOrders = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getOrders(resolveTenantId(req), resolveEnvironment(req), req.query);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerOrders');
  }
};

export const createLedgerDelivery = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await executeCreditMutation(req, req.params.registry, 'delivery', req.body);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'createLedgerDelivery');
  }
};

export const createLedgerTransfer = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await executeCreditMutation(req, req.params.registry, 'transfer', req.body);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'createLedgerTransfer');
  }
};

export const createLedgerRetirement = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await executeCreditMutation(req, req.params.registry, 'retirement', req.body);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'createLedgerRetirement');
  }
};

export const getLedgerStripeConfig = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await adapter.getStripeConfig(resolveTenantId(req), resolveEnvironment(req));
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'getLedgerStripeConfig');
  }
};

export const createLedgerStripeCheckout = async (req, res) => {
  try {
    const adapter = adapterFor(req, res);
    if (!adapter) return;
    await ensureTenantCredentials(req);
    const data = await executeCreditMutation(req, req.params.registry, 'stripe_checkout', req.body);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, 'createLedgerStripeCheckout');
  }
};
