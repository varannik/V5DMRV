import { isometricProvider } from '../isometric/isometricProviderRegistry.js';
import {
  getIsometricCredentials,
  resolveForLedger,
} from '../registryCredentials.js';
import { buildStripeRedirectUrls, sanitizeRelayQuery } from './ledgerContext.js';

export const REGISTRY = 'isometric';

export function getSupportedOperations() {
  return ['balance', 'batches', 'deliver', 'transfer', 'retire', 'buy'];
}

export function getLedgerMode() {
  return isometricProvider.isMock ? 'mock' : 'live';
}

async function ensureOrganisation(tenantId, environment) {
  if (isometricProvider.isMock) {
    const conn = await isometricProvider.testConnection();
    if (!conn.success) {
      const err = new Error(conn.message || 'Not connected to Isometric');
      err.status = 403;
      err.code = 'REGISTRY_NOT_CONNECTED';
      throw err;
    }
    return conn.organisation;
  }

  await resolveForLedger('isometric', tenantId, environment);
  const conn = await isometricProvider.testConnection();
  if (!conn.success) {
    const err = new Error(conn.message || 'Not connected to Isometric');
    err.status = 403;
    err.code = 'REGISTRY_NOT_CONNECTED';
    throw err;
  }
  return conn.organisation;
}

export async function isConnected(tenantId, environment = 'sandbox') {
  if (isometricProvider.isMock) return true;
  const creds = await getIsometricCredentials(tenantId, environment);
  return !!(creds && creds.access_token && creds.client_secret);
}

export async function getCreditBalance(tenantId, environment) {
  const org = await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getOrganisationCreditBalance(org.id);
  return { registry: REGISTRY, organisation: org, data };
}

export async function getCreditBatches(tenantId, environment, query = {}) {
  const org = await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getOrganisationCreditBatches(org.id, sanitizeRelayQuery(query));
  return { registry: REGISTRY, organisation: org, data };
}

export async function getTransferees(tenantId, environment, query = {}) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getTransferees(sanitizeRelayQuery(query));
  return { registry: REGISTRY, data };
}

export async function getBeneficiaries(tenantId, environment, query = {}) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getBeneficiaries(sanitizeRelayQuery(query));
  return { registry: REGISTRY, data };
}

export async function getTransfers(tenantId, environment, query = {}) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getTransfers(sanitizeRelayQuery(query));
  return { registry: REGISTRY, data };
}

export async function getTransferById(tenantId, environment, transferId) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getTransfer(transferId);
  return { registry: REGISTRY, data };
}

export async function getTransferCreditBatches(tenantId, environment, transferId) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getTransferCreditBatches(transferId);
  return { registry: REGISTRY, data };
}

export async function getCreditBatchById(tenantId, environment, batchId) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getCreditBatch(batchId);
  return { registry: REGISTRY, data };
}

export async function getDeliveryById(tenantId, environment, deliveryId) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getDelivery(deliveryId);
  return { registry: REGISTRY, data };
}

export async function getRetirementById(tenantId, environment, retirementId) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getRetirement(retirementId);
  return { registry: REGISTRY, data };
}

export async function getDeliveryCreditBatches(tenantId, environment, deliveryId) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getDeliveryCreditBatches(deliveryId);
  return { registry: REGISTRY, data };
}

export async function getRetirementCreditBatches(tenantId, environment, retirementId) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getRetirementCreditBatches(retirementId);
  return { registry: REGISTRY, data };
}

export async function getDeliveries(tenantId, environment, query = {}) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getDeliveries(sanitizeRelayQuery(query));
  return { registry: REGISTRY, data };
}

export async function getRetirements(tenantId, environment, query = {}) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getRetirements(sanitizeRelayQuery(query));
  return { registry: REGISTRY, data };
}

export async function getOrders(tenantId, environment, query = {}) {
  const org = await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getOrganisationOrders(org.id, sanitizeRelayQuery(query));
  return { registry: REGISTRY, organisation: org, data };
}

async function loadCreds(tenantId, environment) {
  if (isometricProvider.isMock) {
    const conn = await isometricProvider.testConnection();
    const supplier = await isometricProvider.getCurrentSupplier();
    return {
      organisation_id: conn.organisation.id,
      supplier_id: supplier.id,
    };
  }

  await resolveForLedger('isometric', tenantId, environment);
  const creds = await getIsometricCredentials(tenantId, environment);
  if (!creds?.organisation_id || !creds?.supplier_id) {
    const err = new Error('Isometric organisation/supplier credentials are not configured');
    err.status = 422;
    throw err;
  }
  return creds;
}

export async function createDelivery(tenantId, environment, body) {
  await loadCreds(tenantId, environment);
  const data = await isometricProvider.createDelivery(body);
  return { registry: REGISTRY, data };
}

export async function createTransfer(tenantId, environment, body) {
  const creds = await loadCreds(tenantId, environment);
  const payload = {
    ...body,
    from_organisation_id: creds.organisation_id,
    supplier_id: creds.supplier_id,
  };
  const data = await isometricProvider.createTransfer(payload);
  return { registry: REGISTRY, data };
}

export async function createRetirement(tenantId, environment, body) {
  const creds = await loadCreds(tenantId, environment);
  const payload = {
    ...body,
    owner_organisation_id: creds.organisation_id,
    supplier_id: creds.supplier_id,
  };
  const data = await isometricProvider.createRetirement(payload);
  return { registry: REGISTRY, data };
}

export async function getStripeConfig(tenantId, environment) {
  await ensureOrganisation(tenantId, environment);
  const data = await isometricProvider.getStripeConfig();
  return { registry: REGISTRY, data };
}

export async function createStripeCheckout(tenantId, environment, body) {
  await ensureOrganisation(tenantId, environment);
  const redirects = buildStripeRedirectUrls();
  const payload = {
    ...body,
    ...redirects,
    isometric_terms_and_conditions_accepted: true,
  };
  const data = await isometricProvider.createStripeCheckout(payload);
  return { registry: REGISTRY, data };
}

export default {
  REGISTRY,
  getSupportedOperations,
  getLedgerMode,
  isConnected,
  getCreditBalance,
  getCreditBatches,
  getTransferees,
  getBeneficiaries,
  getTransfers,
  getTransferById,
  getDeliveryById,
  getRetirementById,
  getTransferCreditBatches,
  getCreditBatchById,
  getDeliveryCreditBatches,
  getRetirementCreditBatches,
  getDeliveries,
  getRetirements,
  getOrders,
  createDelivery,
  createTransfer,
  createRetirement,
  getStripeConfig,
  createStripeCheckout,
};
