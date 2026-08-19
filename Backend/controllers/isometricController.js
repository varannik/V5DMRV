/**
 * Isometric API Controller
 * 
 * Provides REST endpoints for the frontend to interact with both
 * Isometric Certify API (dMRV data submission) and Registry API (credit management).
 */

import isometricClient from '../service/isometricApiClient.js';
import { isometricProvider } from '../service/isometric/isometricProviderRegistry.js';
import registryService from '../service/registryService.js';
import isometricCertifyService from '../service/isometricCertifyService.js';
import { buildGhgEntryCalculationGraph } from '../service/ghgEntryCalculationService.js';
import isometricLedgerAdapter from '../service/ledger/isometricLedgerAdapter.js';
import {
  resolveForSubmission,
  hasIsometricSubmissionCredentials,
} from '../service/registryCredentials.js';
import {
  listGhgStatementsForProject,
  listRemovalsForProject,
  trackRemovalForProject,
} from '../service/isometricRemovalProjectScope.js';
import logger from '../logger.js';
import { query as dbQuery } from '../config/dbConnection.js';

// ============================================================================
// AUDIT LOGGING
// ============================================================================
const logAudit = async (req, action, entityType, entityId, details = {}) => {
  try {
    const tenantId = resolveTenantId(req);
    const userId = req.user?.sub || req.user?.userId || req.user?.email || 'unknown';
    const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '';
    await dbQuery(
      `INSERT INTO audit_logs (tenant_id, user_id, action, entity_type, entity_id, details, ip_address) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [tenantId, userId, action, entityType, entityId, JSON.stringify(details), ip]
    );
  } catch (err) {
    logger.warn(`Audit log failed: ${err.message}`);
  }
};

// ============================================================================
// HELPER: Resolve tenant ID from request (auth context or body/params)
// Replaces all hardcoded DEFAULT_TENANT_UUID instances
// ============================================================================
const DEFAULT_TENANT_UUID = '00000000-0000-0000-0000-000000000000';
const resolveTenantId = (req, explicitTenantId = null) => {
  // Priority: explicit > auth middleware > req.user > body > default
  const fromAuth = req.tenantId || req.user?.tenantId || req.user?.tenant_id;
  const candidate = explicitTenantId || fromAuth || req.body?.tenantId || req.params?.tenantId;
  if (candidate && candidate !== 'default' && candidate !== 'null' && candidate !== 'undefined') {
    return candidate;
  }
  return DEFAULT_TENANT_UUID;
};

/**
 * Extract a human-readable error detail string from Isometric API error bodies.
 * Isometric returns `detail` as either a string or an array of ValidationError
 * objects ({loc, msg, type}). This helper normalizes both forms.
 */
const extractApiDetail = (errorBody) => {
  const raw = errorBody?.detail;
  if (!raw) return errorBody?.message || '';
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw)) return raw.map(d => d.msg || JSON.stringify(d)).join('; ');
  return String(raw);
};

// ============================================================================
// CONNECTION & AUTH
// ============================================================================

/**
 * POST /api/isometric/connect
 * Test connection to Isometric using provided credentials
 */
const testConnection = async (req, res) => {
  try {
    const { accessToken, clientSecret } = req.body;

    if (!accessToken || !clientSecret) {
      return res.status(400).json({
        success: false,
        message: 'Both accessToken and clientSecret are required',
      });
    }

    const result = await registryService.verifyIsometricConnection(accessToken, clientSecret);
    
    if (result.success) {
      res.json(result);
    } else {
      res.status(401).json(result);
    }
  } catch (error) {
    logger.error(`Isometric connect error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/isometric/status
 * Submission (Certify) connection — real credentials / client, not ledger mock.
 */
const getConnectionStatus = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const environment = req.query?.environment || 'sandbox';
    const hasCreds = await hasIsometricSubmissionCredentials(tenantId, environment);
    if (!hasCreds) {
      return res.json({
        success: false,
        connected: false,
        message: 'Isometric Certify credentials not configured',
        environment,
        module: 'submission',
      });
    }
    await resolveForSubmission('isometric', tenantId, environment);
    const result = await isometricClient.testConnection();
    res.json({
      ...result,
      connected: Boolean(result?.success),
      environment,
      module: 'submission',
    });
  } catch (error) {
    logger.error(`Isometric status error: ${error.message}`);
    res.status(500).json({
      success: false,
      connected: false,
      message: error.message,
      module: 'submission',
    });
  }
};

// ============================================================================
// REGISTRY API - Projects
// ============================================================================

/**
 * GET /api/isometric/registry/projects
 */
const getRegistryProjects = async (req, res) => {
  try {
    const { first, after, last, before } = req.query;
    const params = {};
    if (first) params.first = parseInt(first);
    if (after) params.after = after;
    if (last) params.last = parseInt(last);
    if (before) params.before = before;

    const data = await isometricProvider.getProjects(params);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get registry projects error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/registry/projects/:projectId
 */
const getRegistryProject = async (req, res) => {
  try {
    const { projectId } = req.params;
    const data = await isometricProvider.getProject(projectId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get registry project error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/registry/projects/:projectId/documents.
 * Renamed from `getProjectDocuments` to avoid clashing with
 * documentController.getProjectDocuments, which reads from MinRV's own
 * document store.
 */
const getRegistryProjectDocuments = async (req, res) => {
  try {
    const { projectId } = req.params;
    const data = await isometricClient.getProjectDocuments(projectId, req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get project documents error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// REGISTRY API - Supplier
// ============================================================================

/**
 * GET /api/isometric/registry/supplier
 */
const getCurrentSupplier = async (req, res) => {
  try {
    const data = await isometricProvider.getCurrentSupplier();
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get current supplier error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/registry/supplier/projects
 */
const getSupplierProjects = async (req, res) => {
  try {
    // First get the supplier ID
    const supplier = await isometricProvider.getCurrentSupplier();
    const data = await isometricProvider.getSupplierProjects(supplier.id, req.query);
    res.json({ success: true, data, supplier });
  } catch (error) {
    logger.error(`Get supplier projects error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// REGISTRY API - Issuances
// ============================================================================

/**
 * GET /api/isometric/registry/issuances
 */
const getIssuances = async (req, res) => {
  try {
    const data = await isometricProvider.getIssuances(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get issuances error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/registry/issuances/:issuanceId
 */
const getIssuance = async (req, res) => {
  try {
    const { issuanceId } = req.params;
    const data = await isometricProvider.getIssuance(issuanceId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get issuance error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/registry/issuances/:issuanceId/credit-batches
 */
const getIssuanceCreditBatches = async (req, res) => {
  try {
    const { issuanceId } = req.params;
    const data = await isometricProvider.getIssuanceCreditBatches(issuanceId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get issuance credit batches error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// REGISTRY API - Credit Batches & Balance
// ============================================================================

/**
 * GET /api/isometric/registry/credit-balance
 */
const getCreditBalance = async (req, res) => {
  try {
    // Get org ID using testConnection (avoids private _get)
    const connResult = await isometricProvider.testConnection();
    if (!connResult.success) return res.status(401).json({ success: false, message: 'Not connected to Isometric' });
    const org = connResult.organisation;
    const data = await isometricProvider.getOrganisationCreditBalance(org.id);
    res.json({ success: true, data, organisation: org });
  } catch (error) {
    logger.error(`Get credit balance error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/registry/credit-batches
 */
const getCreditBatches = async (req, res) => {
  try {
    const connResult = await isometricProvider.testConnection();
    if (!connResult.success) return res.status(401).json({ success: false, message: 'Not connected to Isometric' });
    const org = connResult.organisation;
    const data = await isometricProvider.getOrganisationCreditBatches(org.id, req.query);
    res.json({ success: true, data, organisation: org });
  } catch (error) {
    logger.error(`Get credit batches error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// REGISTRY API - Orders
// ============================================================================

/**
 * GET /api/isometric/registry/orders
 */
const getOrders = async (req, res) => {
  try {
    const connResult = await isometricProvider.testConnection();
    if (!connResult.success) return res.status(401).json({ success: false, message: 'Not connected to Isometric' });
    const org = connResult.organisation;
    const data = await isometricProvider.getOrganisationOrders(org.id, req.query);
    res.json({ success: true, data, organisation: org });
  } catch (error) {
    logger.error(`Get orders error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// REGISTRY API - Deliveries
// ============================================================================

/**
 * GET /api/isometric/registry/deliveries
 */
const getDeliveries = async (req, res) => {
  try {
    const data = await isometricProvider.getDeliveries(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get deliveries error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * POST /api/isometric/registry/deliveries
 * @deprecated Prefer POST /api/ledger/isometric/deliveries — delegates to ledger adapter.
 */
const createDelivery = async (req, res) => {
  try {
    res.setHeader('Deprecation', 'true');
    res.setHeader('Link', '</api/ledger/isometric/deliveries>; rel="successor-version"');
    const tenantId = resolveTenantId(req);
    const environment = req.query?.environment || req.body?.environment || 'sandbox';
    const result = await isometricLedgerAdapter.createDelivery(tenantId, environment, req.body);
    res.json({ success: true, data: result.data, deprecated: true, use: '/api/ledger/isometric/deliveries' });
  } catch (error) {
    logger.error(`Create delivery error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// REGISTRY API - Transfers, reference data, Stripe
// ============================================================================

const getTransferees = async (req, res) => {
  try {
    const data = await isometricProvider.getTransferees(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get transferees error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, detail: error.body });
  }
};

const getBeneficiaries = async (req, res) => {
  try {
    const data = await isometricProvider.getBeneficiaries(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get beneficiaries error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, detail: error.body });
  }
};

const getTransfers = async (req, res) => {
  try {
    const data = await isometricProvider.getTransfers(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get transfers error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, detail: error.body });
  }
};

const getRegistryTransfer = async (req, res) => {
  try {
    const data = await isometricProvider.getTransfer(req.params.transferId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get transfer error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, detail: error.body });
  }
};

const getRegistryTransferCreditBatches = async (req, res) => {
  try {
    const data = await isometricProvider.getTransferCreditBatches(req.params.transferId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get transfer credit batches error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, detail: error.body });
  }
};

const getCreditBatchById = async (req, res) => {
  try {
    const data = await isometricProvider.getCreditBatch(req.params.batchId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get credit batch error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, detail: error.body });
  }
};

const getRegistryDeliveryCreditBatches = async (req, res) => {
  try {
    const data = await isometricProvider.getDeliveryCreditBatches(req.params.deliveryId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get delivery credit batches error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, detail: error.body });
  }
};

const getRegistryRetirementCreditBatches = async (req, res) => {
  try {
    const data = await isometricProvider.getRetirementCreditBatches(req.params.retirementId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get retirement credit batches error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, detail: error.body });
  }
};

const createRegistryTransfer = async (req, res) => {
  try {
    res.setHeader('Deprecation', 'true');
    res.setHeader('Link', '</api/ledger/isometric/transfers>; rel="successor-version"');
    const tenantId = resolveTenantId(req);
    const environment = req.query?.environment || req.body?.environment || 'sandbox';
    const result = await isometricLedgerAdapter.createTransfer(tenantId, environment, req.body);
    res.json({ success: true, data: result.data, deprecated: true, use: '/api/ledger/isometric/transfers' });
  } catch (error) {
    logger.error(`Create transfer error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, detail: error.body });
  }
};

const getStripeConfig = async (req, res) => {
  try {
    const data = await isometricProvider.getStripeConfig();
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get Stripe config error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, detail: error.body });
  }
};

const createStripeCheckout = async (req, res) => {
  try {
    res.setHeader('Deprecation', 'true');
    res.setHeader('Link', '</api/ledger/isometric/stripe/checkout>; rel="successor-version"');
    const tenantId = resolveTenantId(req);
    const environment = req.query?.environment || req.body?.environment || 'sandbox';
    const result = await isometricLedgerAdapter.createStripeCheckout(tenantId, environment, req.body);
    res.json({
      success: true,
      data: result.data,
      deprecated: true,
      use: '/api/ledger/isometric/stripe/checkout',
    });
  } catch (error) {
    logger.error(`Create Stripe checkout error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, detail: error.body });
  }
};

// ============================================================================
// REGISTRY API - Retirements
// ============================================================================

/**
 * GET /api/isometric/registry/retirements
 */
const getRetirements = async (req, res) => {
  try {
    const data = await isometricProvider.getRetirements(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get retirements error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * POST /api/isometric/registry/retirements
 * @deprecated Prefer POST /api/ledger/isometric/retirements
 */
const createRetirement = async (req, res) => {
  try {
    res.setHeader('Deprecation', 'true');
    res.setHeader('Link', '</api/ledger/isometric/retirements>; rel="successor-version"');
    const tenantId = resolveTenantId(req);
    const environment = req.query?.environment || req.body?.environment || 'sandbox';
    const result = await isometricLedgerAdapter.createRetirement(tenantId, environment, req.body);
    res.json({ success: true, data: result.data, deprecated: true, use: '/api/ledger/isometric/retirements' });
  } catch (error) {
    logger.error(`Create retirement error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Sources
// ============================================================================

/**
 * GET /api/isometric/certify/sources
 */
const getCertifySources = async (req, res) => {
  try {
    const data = await isometricClient.getSources(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get certify sources error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * POST /api/isometric/certify/sources
 * Creates a source and returns the presigned upload URL
 */
const createCertifySource = async (req, res) => {
  try {
    const data = await isometricClient.createSource(req.body);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Create certify source error: ${error.message} | Details: ${JSON.stringify(error.body)}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Datapoints
// ============================================================================

/**
 * GET /api/isometric/certify/datapoints
 */
const getCertifyDatapoints = async (req, res) => {
  try {
    const data = await isometricClient.getDatapoints(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get certify datapoints error: ${error.message} | Details: ${JSON.stringify(error.body)}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * POST /api/isometric/certify/datapoints
 * Forwards to Certify; normalizes required fields and persists a local mapping.
 */
const createCertifyDatapoint = async (req, res) => {
  try {
    const body = { ...(req.body || {}) };
    if (!body.project_id) {
      return res.status(400).json({
        success: false,
        message: 'project_id is required to create a Certify datapoint',
      });
    }
    if (!Array.isArray(body.source_ids)) {
      body.source_ids = [];
    }
    if (!body.supplier_reference_id) {
      body.supplier_reference_id = `minrv_dp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }
    if (!body.type) body.type = 'REPORTED';
    if (!body.description) {
      body.description = body.display_name || 'MinRV datapoint';
    }
    if (!body.display_name) {
      return res.status(400).json({
        success: false,
        message: 'display_name is required',
      });
    }
    if (!body.quantity || body.quantity.magnitude == null) {
      return res.status(400).json({
        success: false,
        message: 'quantity.magnitude and quantity.unit are required',
      });
    }

    // measured_at is optional. Isometric rejects any value ahead of their clock.
    // Drop the field unless the client sent a clearly past timestamp (≤ 1h ago).
    if (body.measured_at != null) {
      const measuredMs = Date.parse(body.measured_at);
      const oneHourAgo = Date.now() - 60 * 60 * 1000;
      if (!Number.isFinite(measuredMs) || measuredMs > oneHourAgo) {
        delete body.measured_at;
      }
    } else {
      delete body.measured_at;
    }

    const data = await isometricClient.createDatapoint(body);

    // Best-effort local mapping for audit / library
    try {
      const tenantId = resolveTenantId(req);
      const localProjectId = req.body?.local_project_id || null;
      if (data?.id) {
        const existing = await dbQuery(
          `SELECT id FROM isometric_datapoints WHERE isometric_datapoint_id = $1 LIMIT 1`,
          [data.id],
        );
        if (!existing.rows[0]) {
          await dbQuery(
            `INSERT INTO isometric_datapoints
               (tenant_id, local_project_id, local_parameter_name, isometric_datapoint_id,
                quantity_kind, unit, value, standard_deviation, source_ids, metadata)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
              tenantId,
              localProjectId,
              body.display_name,
              data.id,
              body.quantity_kind || null,
              body.quantity?.unit || null,
              body.quantity?.magnitude ?? null,
              body.quantity?.standard_deviation ?? null,
              body.source_ids,
              JSON.stringify(data),
            ],
          );
        }
      }
    } catch (persistErr) {
      logger.warn(`Datapoint local persist skipped: ${persistErr.message}`);
    }

    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Create certify datapoint error: ${error.message} | Details: ${JSON.stringify(error.body)}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Component Blueprints
// ============================================================================

/**
 * GET /api/isometric/certify/component-blueprints
 */
const getComponentBlueprints = async (req, res) => {
  try {
    const data = await isometricClient.getComponentBlueprints(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get component blueprints error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/certify/component-blueprints/:key
 */
const getComponentBlueprint = async (req, res) => {
  try {
    const { key } = req.params;
    const data = await isometricClient.getComponentBlueprint(key);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get component blueprint error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Components
// ============================================================================

/**
 * GET /api/isometric/certify/components
 */
const getCertifyComponents = async (req, res) => {
  try {
    const data = await isometricClient.getComponents(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get certify components error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/certify/components/:componentId
 */
const getCertifyComponent = async (req, res) => {
  try {
    const { componentId } = req.params;
    const data = await isometricClient.getComponent(componentId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get certify component error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * POST /api/isometric/certify/components
 */
const createCertifyComponent = async (req, res) => {
  try {
    const data = await isometricClient.createComponent(req.body);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Create certify component error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Removal Templates
// ============================================================================

/**
 * GET /api/isometric/certify/projects/:projectId/removal-templates
 */
const getRemovalTemplates = async (req, res) => {
  try {
    const { projectId } = req.params;
    const data = await isometricClient.getRemovalTemplates(projectId, req.query);
    // Log template structure for debugging removal creation
    if (data?.nodes?.length > 0) {
      logger.info(`Removal templates for ${projectId}: ${JSON.stringify(data.nodes.map(t => ({ id: t.id, key: t.key, components: t.removal_template_components || t.components })))}`);
    }
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get removal templates error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/certify/projects/:projectId/removal-templates/:templateId
 * Get a single removal template with full component details
 */
const getRemovalTemplateDetail = async (req, res) => {
  try {
    const { projectId, templateId } = req.params;
    const data = await isometricClient.getRemovalTemplate(projectId, templateId);
    logger.info(`Removal template detail: ${JSON.stringify(data)}`);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get removal template detail error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Removals
// ============================================================================

/**
 * GET /api/isometric/certify/removals
 *
 * Isometric GET /removals does not support project_id. When ?project_id=prj_… is
 * provided, MinRV scopes results via local mappings + GHG statements + components.
 */
const getCertifyRemovals = async (req, res) => {
  try {
    const projectId = req.query?.project_id ? String(req.query.project_id) : null;
    if (projectId) {
      const tenantId = resolveTenantId(req);
      const data = await listRemovalsForProject(tenantId, projectId);
      return res.json({ success: true, data });
    }
    // Unscoped list (legacy) — paginated passthrough without project_id
    const { project_id: _ignored, ...rest } = req.query || {};
    const data = await isometricClient.getRemovals(rest);
    return res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get certify removals error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * POST /api/isometric/certify/removals
 */
const createCertifyRemoval = async (req, res) => {
  try {
    // POST /removals requires project_id; GET /removals does not filter/return it.
    // Keep project_id in the Isometric payload, and also persist a local mapping.
    const projectId = req.body?.project_id ? String(req.body.project_id) : null;
    const componentCount = req.body?.removal_template_components?.length ?? 'none';
    logger.info(`Creating removal — template: ${req.body?.removal_template_id || 'none'}, components: ${componentCount}`);
    logger.info(`Removal request body: ${JSON.stringify(req.body)}`);
    const data = await isometricClient.createRemoval(req.body);
    logger.info(`✅ Removal created successfully: ${data?.id || JSON.stringify(data)}`);

    if (projectId && data?.id) {
      await trackRemovalForProject(resolveTenantId(req), projectId, data, {
        templateId: req.body?.removal_template_id,
      });
    }

    res.json({
      success: true,
      data: projectId && data ? { ...data, project_id: projectId } : data,
    });
  } catch (error) {
    const httpStatus = error.status || 500;
    const apiDetail = extractApiDetail(error.body);
    const fullMessage = apiDetail ? `${error.message} — ${apiDetail}` : error.message;
    logger.error(`❌ Create removal failed [HTTP ${httpStatus}]: ${fullMessage}`);
    logger.error(`   Request body was: ${JSON.stringify(req.body)}`);
    logger.error(`   Isometric error body: ${JSON.stringify(error.body)}`);
    res.status(httpStatus).json({
      success: false,
      message: fullMessage,
      details: error.body,
      httpStatus,
    });
  }
};

/**
 * PATCH /api/isometric/certify/removals/:removalId/components
 * Links emission components to a removal (populates Reporting period emissions)
 */
const updateRemovalComponents = async (req, res) => {
  try {
    const { removalId } = req.params;
    const data = await isometricClient.updateRemovalComponents(removalId, req.body);
    res.json({ success: true, data });
  } catch (error) {
    const apiDetail = extractApiDetail(error.body);
    const fullMessage = apiDetail ? `${error.message}: ${apiDetail}` : error.message;
    logger.error(`Update removal components error: ${fullMessage}`);
    res.status(error.status || 500).json({ success: false, message: fullMessage, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - GHG Statements
// ============================================================================

/** GET /api/isometric/certify/ghg-statements/:statementId */
const getCertifyGhgStatement = async (req, res) => {
  try {
    const { statementId } = req.params;
    const data = await isometricClient.getGhgStatement(statementId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get GHG statement error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/certify/ghg-statements
 *
 * Isometric GET /ghg_statements has no project_id query filter (pagination only).
 * When ?project_id=prj_… is provided, MinRV filters nodes by statement.project_id.
 */
const getGhgStatements = async (req, res) => {
  try {
    const projectId = req.query?.project_id ? String(req.query.project_id) : null;
    if (projectId) {
      const nodes = await listGhgStatementsForProject(projectId);
      return res.json({
        success: true,
        data: {
          nodes,
          total_count: nodes.length,
          page_info: {
            has_previous_page: false,
            has_next_page: false,
            start_cursor: null,
            end_cursor: null,
          },
        },
      });
    }
    const { project_id: _ignored, ...rest } = req.query || {};
    const data = await isometricClient.getGhgStatements(rest);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get GHG statements error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * POST /api/isometric/certify/ghg-statements
 */
const createGhgStatement = async (req, res) => {
  try {
    const data = await isometricClient.createGhgStatement(req.body);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Create GHG statement error: ${error.message} | Details: ${JSON.stringify(error.body)}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * POST /api/isometric/certify/ghg-statements/:statementId/submit
 */
const submitGhgStatement = async (req, res) => {
  try {
    const { statementId } = req.params;
    const data = await isometricClient.submitGhgStatement(statementId, req.body);
    logAudit(req, 'SUBMIT_GHG_STATEMENT', 'ghg_statement', statementId, { report_url: req.body?.report_url });
    res.json({ success: true, data });
  } catch (error) {
    const apiDetail = extractApiDetail(error.body);
    const fullMessage = apiDetail ? `${error.message}: ${apiDetail}` : error.message;
    logger.error(`Submit GHG statement error: ${fullMessage}`);
    res.status(error.status || 500).json({ success: false, message: fullMessage, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Certify Projects
// ============================================================================

/**
 * GET /api/isometric/certify/projects
 */
const getCertifyProjects = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const environment = req.query?.environment || 'sandbox';
    await isometricCertifyService.resolveAndApplyCredentials(tenantId, environment);

    const data = await isometricClient.getCertifyProjects(req.query);
    const count = Array.isArray(data?.nodes) ? data.nodes.length : Array.isArray(data) ? data.length : 0;
    logger.info(`Certify projects for tenant ${tenantId}: ${count} node(s)`);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get certify projects error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/certify/projects/:projectId
 */
const getCertifyProject = async (req, res) => {
  try {
    const { projectId } = req.params;
    const data = await isometricClient.getCertifyProject(projectId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get certify project ${req.params.projectId} error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Storage & Measurement Locations
// ============================================================================

/**
 * GET /api/isometric/certify/projects/:projectId/storage-locations
 */
const getStorageLocations = async (req, res) => {
  try {
    const { projectId } = req.params;
    const data = await isometricClient.getStorageLocations(projectId, req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get storage locations error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * POST /api/isometric/certify/projects/:projectId/storage-locations
 */
const createStorageLocation = async (req, res) => {
  try {
    const { projectId } = req.params;
    const data = await isometricClient.createStorageLocation(projectId, req.body);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Create storage location error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Sensors
// ============================================================================

/**
 * GET /api/isometric/certify/sensors
 */
const getSensors = async (req, res) => {
  try {
    const data = await isometricClient.getSensors(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get sensors error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * POST /api/isometric/certify/sensors
 */
const createSensor = async (req, res) => {
  try {
    const data = await isometricClient.createSensor(req.body);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Create sensor error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// COMPREHENSIVE DASHBOARD - Aggregated view
// ============================================================================

/**
 * GET /api/isometric/dashboard
 * Returns a comprehensive overview of the Isometric account.
 * Renamed from `getDashboard` to avoid a symbol collision with
 * monitorController.getDashboard.
 */
const getIsometricDashboard = async (req, res) => {
  try {
    const results = {
      connection: null,
      supplier: null,
      projects: null,
      issuances: null,
      creditBalance: null,
      orders: null,
      deliveries: null,
      retirements: null,
    };

    // Test connection and get org info
    const connectionResult = await isometricProvider.testConnection();
    results.connection = connectionResult;

    if (!connectionResult.success) {
      return res.json({ success: false, message: 'Not connected to Isometric', data: results });
    }

    const orgId = connectionResult.organisation?.id;

    // Fetch data in parallel where possible
    const [supplierResult, projectsResult, issuancesResult] = await Promise.allSettled([
      isometricProvider.getCurrentSupplier().catch(() => null),
      isometricProvider.getProjects({ first: 50 }).catch(() => ({ nodes: [], total_count: 0 })),
      isometricProvider.getIssuances({ first: 50 }).catch(() => ({ nodes: [], total_count: 0 })),
    ]);

    results.supplier = supplierResult.status === 'fulfilled' ? supplierResult.value : null;
    results.projects = projectsResult.status === 'fulfilled' ? projectsResult.value : { nodes: [], total_count: 0 };
    results.issuances = issuancesResult.status === 'fulfilled' ? issuancesResult.value : { nodes: [], total_count: 0 };

    // Fetch org-specific data if we have an org ID
    if (orgId) {
      const [balanceResult, ordersResult, deliveriesResult, retirementsResult, creditBatchesResult] = await Promise.allSettled([
        isometricProvider.getOrganisationCreditBalance(orgId).catch(() => null),
        isometricProvider.getOrganisationOrders(orgId, { first: 20 }).catch(() => ({ nodes: [], total_count: 0 })),
        isometricProvider.getDeliveries({ first: 20 }).catch(() => ({ nodes: [], total_count: 0 })),
        isometricProvider.getRetirements({ first: 20 }).catch(() => ({ nodes: [], total_count: 0 })),
        isometricProvider.getOrganisationCreditBatches(orgId, { first: 50 }).catch(() => ({ nodes: [], total_count: 0 })),
      ]);

      results.creditBalance = balanceResult.status === 'fulfilled' ? balanceResult.value : null;
      results.orders = ordersResult.status === 'fulfilled' ? ordersResult.value : { nodes: [], total_count: 0 };
      results.deliveries = deliveriesResult.status === 'fulfilled' ? deliveriesResult.value : { nodes: [], total_count: 0 };
      results.retirements = retirementsResult.status === 'fulfilled' ? retirementsResult.value : { nodes: [], total_count: 0 };
      results.creditBatches = creditBatchesResult.status === 'fulfilled' ? creditBatchesResult.value : { nodes: [], total_count: 0 };
    }

    res.json({ success: true, data: results });
  } catch (error) {
    logger.error(`Dashboard error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ============================================================================
// FULL SUBMISSION ORCHESTRATION
// ============================================================================

/**
 * POST /api/isometric/certify/submit-flow
 * Executes the complete Certify submission flow:
 * Sources -> Datapoints -> Components -> Removals -> GHG Statement -> Submit
 */
const submitFullFlow = async (req, res) => {
  try {
    const {
      tenantId,
      localProjectId,
      isometricProjectId,
      parameters,
      periodStart,
      periodEnd,
      sourceDocuments,
      blueprintKey,
      removalTemplateId,
    } = req.body;

    if (!isometricProjectId || !parameters || !periodStart || !periodEnd) {
      return res.status(400).json({
        success: false,
        message: 'isometricProjectId, parameters, periodStart, and periodEnd are required',
      });
    }

    const safeTenantId = resolveTenantId(req, tenantId);
    const result = await isometricCertifyService.submitFullCertifyFlow(
      safeTenantId,
      localProjectId,
      {
        isometricProjectId,
        parameters,
        periodStart,
        periodEnd,
        sourceDocuments: sourceDocuments || [],
        blueprintKey,
        removalTemplateId,
      }
    );

    logAudit(req, 'FULL_SUBMISSION', 'submission', isometricProjectId, { localProjectId, periodStart, periodEnd });
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error(`Full submission flow error: ${error.message}`);
    logAudit(req, 'FULL_SUBMISSION_FAILED', 'submission', req.body?.isometricProjectId, { error: error.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/isometric/credentials/save
 * Save Isometric credentials for a tenant
 */
const saveCredentials = async (req, res) => {
  try {
    const { tenantId, accessToken, clientSecret, environment, organisation, supplier } = req.body;
    if (!accessToken || !clientSecret) {
      return res.status(400).json({
        success: false,
        message: 'Both accessToken and clientSecret are required',
      });
    }
    const safeTenantId = resolveTenantId(req, tenantId);
    const result = await isometricCertifyService.saveCredentials(
      safeTenantId,
      { accessToken, clientSecret, environment, organisation, supplier }
    );
    // Apply immediately so subsequent Certify calls in this process use the new tokens
    isometricClient.applyCredentials({
      accessToken,
      clientSecret,
      baseUrl:
        (environment || 'sandbox') === 'production'
          ? 'https://api.isometric.com'
          : 'https://api.sandbox.isometric.com',
    });
    logAudit(req, 'UPDATE_CREDENTIALS', 'credentials', safeTenantId, { environment });
    res.json({ success: true, data: { ...result, tenant_id: safeTenantId } });
  } catch (error) {
    logger.error(`Save credentials error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/isometric/projects/map
 * Map a local project to an Isometric project (used by the "Import from
 * Isometric" flow). Also flips `certify_link_status='linked'` on the local
 * project row so the new Certify-mirrored UI converges on the same status
 * column for both create-with-certify and import-from-certify.
 */
const mapProject = async (req, res) => {
  try {
    const { tenantId, localProjectId, isometricProjectId, metadata } = req.body;
    const safeTenantId = resolveTenantId(req, tenantId);
    const result = await isometricCertifyService.mapProject(
      safeTenantId, localProjectId, isometricProjectId, metadata
    );

    // Mirror status into the projects table so the new card-status banner
    // can render off the same column for imports + create-with-certify.
    try {
      await dbQuery(
        `UPDATE projects
            SET certify_link_status = 'linked',
                metadata = COALESCE(metadata, '{}'::jsonb) || $2::jsonb,
                updated_at = NOW()
          WHERE project_id = $1 AND tenant_id = $3`,
        [
          localProjectId,
          JSON.stringify({
            isometric_project_id: isometricProjectId,
            isometric_project_name: metadata?.name,
            isometric_project_status: metadata?.status,
            linked_via: 'import',
            linked_at: new Date().toISOString(),
          }),
          safeTenantId,
        ]
      );
    } catch (e) {
      logger.warn(`mapProject: could not update projects.certify_link_status (${localProjectId}): ${e.message}`);
    }

    logAudit(req, 'MAP_PROJECT', 'project_mapping', localProjectId, { isometricProjectId });
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error(`Map project error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/isometric/projects/:localId/auto-link
 * Try to auto-link a `pending_link` MinRV project to a recently created
 * Certify project. See isometricCertifyService.tryAutoLinkPendingProject.
 */
const autoLinkPendingProject = async (req, res) => {
  try {
    const { localId } = req.params;
    const safeTenantId = resolveTenantId(req);
    const result = await isometricCertifyService.tryAutoLinkPendingProject(safeTenantId, localId);
    if (result.linked) {
      logAudit(req, 'AUTO_LINK_CERTIFY', 'project', localId, {
        isometricProjectId: result.isometricProjectId,
        score: result.score,
      });
    }
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error(`Auto-link error for ${req.params.localId}: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/isometric/projects/:localId/manual-link
 * Body: { isometricProjectId }
 */
const manualLinkPendingProject = async (req, res) => {
  try {
    const { localId } = req.params;
    const { isometricProjectId } = req.body || {};
    if (!isometricProjectId) {
      return res.status(400).json({ success: false, message: 'isometricProjectId is required' });
    }
    const safeTenantId = resolveTenantId(req);
    const result = await isometricCertifyService.manualLinkPendingProject(
      safeTenantId, localId, isometricProjectId
    );
    logAudit(req, 'MANUAL_LINK_CERTIFY', 'project', localId, { isometricProjectId });
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error(`Manual-link error for ${req.params.localId}: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/isometric/projects/mappings/:tenantId
 * Get all project mappings for a tenant
 */
const getProjectMappings = async (req, res) => {
  try {
    const safeTid = resolveTenantId(req);
    const result = await isometricCertifyService.getAllProjectMappings(safeTid);
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error(`Get project mappings error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/isometric/registry/sync-credits
 * Sync credit batches from Isometric to local cache
 */
const syncCreditBatches = async (req, res) => {
  try {
    const safeTid3 = resolveTenantId(req);
    const result = await isometricCertifyService.syncCreditBatches(safeTid3);
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error(`Sync credit batches error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/isometric/certify/ghg-statement-components
 * Creates a component AND links it to a GHG statement in one call.
 * This auto-attributes the component to all removals in the statement.
 * See: https://docs.isometric.com/api-reference/certify/post-ghg-statement-component
 */
const createGhgStatementComponent = async (req, res) => {
  try {
    const data = await isometricClient.createGhgStatementComponent(req.body);
    res.json({ success: true, data });
  } catch (error) {
    const apiDetail = extractApiDetail(error.body);
    const fullMessage = apiDetail ? `${error.message}: ${apiDetail}` : error.message;
    logger.error(`Create GHG statement component error: ${fullMessage}`);
    res.status(error.status || 500).json({ success: false, message: fullMessage, details: error.body });
  }
};

// ============================================================================
// LCA → Isometric Real-Time Sync
// ============================================================================

/**
 * POST /api/isometric/sync/lca
 * Pushes LCA emission entries to Isometric as Sources + Datapoints + Activity Components
 */
const syncLCAToIsometric = async (req, res) => {
  try {
    const { isometricProjectId, localProjectId, lcaEntries, projectStartDate, projectEndDate, force } = req.body;

    if (!isometricProjectId || !lcaEntries || !Array.isArray(lcaEntries)) {
      return res.status(400).json({
        success: false,
        message: 'isometricProjectId and lcaEntries[] are required',
      });
    }

    const safeTenantId = resolveTenantId(req);
    const safeLocalProjectId = localProjectId || 'default';

    logger.info(`🔄 LCA sync request — tenant: ${safeTenantId}, localProject: ${safeLocalProjectId}, isoProject: ${isometricProjectId}, entries: ${lcaEntries.length}, force: ${!!force}`);

    const result = await isometricCertifyService.syncLCAEmissions(
      safeTenantId,
      safeLocalProjectId,
      isometricProjectId,
      lcaEntries,
      projectStartDate,
      projectEndDate,
      !!force
    );

    res.json({ success: true, data: result });
  } catch (error) {
    logger.error(`LCA sync error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * DELETE /api/isometric/sync/lca
 * Deletes a previously synced LCA entry from Isometric
 */
const deleteSyncedLCAEntry = async (req, res) => {
  try {
    const { localProjectId, parameterName, isometricProjectId } = req.body;

    if (!parameterName) {
      return res.status(400).json({ success: false, message: 'parameterName is required' });
    }

    const safeTenantId = resolveTenantId(req);
    const safeLocalProjectId = localProjectId || 'default';

    const result = await isometricCertifyService.deleteSyncedLCAEntry(
      safeTenantId, safeLocalProjectId, parameterName, isometricProjectId
    );

    res.json({ success: true, data: result });
  } catch (error) {
    logger.error(`LCA delete sync error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/sync/lca-status
 * Returns the sync status of all LCA entries for a project
 */
const getLCASyncStatus = async (req, res) => {
  try {
    const { localProjectId } = req.query;
    const safeTenantId = resolveTenantId(req);
    const safeLocalProjectId = localProjectId || 'default';

    const result = await isometricCertifyService.getLCASyncStatus(safeTenantId, safeLocalProjectId);
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error(`LCA sync status error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

// ============================================================================
// LCA Template Pull & Bidirectional Sync
// ============================================================================

/** GET /api/isometric/lca/template/:projectId */
const pullLCATemplate = async (req, res) => {
  try {
    req.setTimeout(180000);
    res.setTimeout(180000);
    const { projectId } = req.params;
    if (!projectId) return res.status(400).json({ success: false, message: 'projectId is required' });
    const result = await isometricCertifyService.pullLCATemplate(projectId);
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error(`Pull LCA template error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/** POST /api/isometric/lca/ensure-initialized */
const ensureProjectLcaInitialized = async (req, res) => {
  try {
    const { projectId } = req.body;
    if (!projectId) return res.status(400).json({ success: false, message: 'projectId is required' });
    const result = await isometricCertifyService.ensureProjectLcaInitialized(projectId);
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error(`Ensure project LCA initialized error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/** POST /api/isometric/lca/sync */
const syncLCABidirectional = async (req, res) => {
  try {
    const { isometricProjectId, lcaEntries, projectStartDate, projectEndDate } = req.body;
    if (!isometricProjectId || !lcaEntries || !Array.isArray(lcaEntries)) {
      return res.status(400).json({ success: false, message: 'isometricProjectId and lcaEntries[] are required' });
    }
    const result = await isometricCertifyService.syncLCABidirectional(
      isometricProjectId, lcaEntries, projectStartDate, projectEndDate
    );
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error(`LCA bidirectional sync error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/** POST /api/isometric/lca/sync-inputs */
const syncLCAInputs = async (req, res) => {
  try {
    const { isometricProjectId, templateId, inputs, periodStart, periodEnd } = req.body;
    if (!isometricProjectId || !templateId || !inputs || !Array.isArray(inputs)) {
      return res.status(400).json({ success: false, message: 'isometricProjectId, templateId, and inputs[] are required' });
    }
    const result = await isometricCertifyService.syncLCAInputs(
      isometricProjectId, templateId, inputs, periodStart, periodEnd
    );
    const syncedCount = result?.synced?.length || 0;
    const errorCount = result?.errors?.length || 0;
    const partial = syncedCount > 0 && errorCount > 0;

    if (syncedCount === 0 && errorCount > 0) {
      return res.status(422).json({
        success: false,
        partial: false,
        message: 'No monitoring-period inputs were applied to Isometric Removal Data',
        data: result,
      });
    }

    return res.json({
      success: true,
      partial,
      data: result,
    });
  } catch (error) {
    logger.error(`LCA input sync error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// Unified Project Sync — merges Registry + Certify data
// ============================================================================

/**
 * POST /api/isometric/sync/project
 * Fetches a project from both Registry and Certify APIs, merges date
 * fields with Certify (sandbox) taking priority, and returns the result.
 */
const syncProjectData = async (req, res) => {
  try {
    const { isometricProjectId } = req.body;
    if (!isometricProjectId) {
      return res.status(400).json({ success: false, message: 'isometricProjectId is required' });
    }

    // Fetch from both APIs in parallel; either may fail (e.g. project only exists on one side)
    const [registryResult, certifyResult] = await Promise.allSettled([
      isometricProvider.getProject(isometricProjectId),
      isometricClient.getCertifyProject(isometricProjectId),
    ]);

    const registryData = registryResult.status === 'fulfilled' ? registryResult.value : null;
    const certifyData = certifyResult.status === 'fulfilled' ? certifyResult.value : null;

    if (!registryData && !certifyData) {
      return res.status(404).json({ success: false, message: 'Project not found on either Registry or Certify API' });
    }

    // --- Extract dates from both sources ---
    // Certify: crediting_periods array
    const cp = certifyData?.crediting_periods?.[0];
    const certifyStart = cp?.start_date || cp?.started_on || null;
    const certifyEnd = cp?.end_date || cp?.ended_on || null;

    // Registry: flat fields
    const registryStart = registryData?.crediting_period_start || null;
    const registryEnd = registryData?.crediting_period_end || null;

    // Certify takes priority (sandbox is where the user edits)
    const start_date = certifyStart || registryStart || null;
    const end_date = certifyEnd || registryEnd || null;

    // Merge general fields (Registry is usually richer for display fields)
    const merged = {
      ...(registryData || {}),
      ...(certifyData || {}),
      // Overwrite with authoritative dates
      start_date,
      end_date,
      // Keep originals for debugging
      _registry: registryData ? {
        crediting_period_start: registryStart,
        crediting_period_end: registryEnd,
        status: registryData.status,
      } : null,
      _certify: certifyData ? {
        crediting_periods: certifyData.crediting_periods,
        status: certifyData.status,
      } : null,
    };

    logger.info(`Sync project ${isometricProjectId}: dates ${start_date} → ${end_date} (certify: ${certifyStart}→${certifyEnd}, registry: ${registryStart}→${registryEnd})`);
    res.json({ success: true, data: merged });
  } catch (error) {
    logger.error(`Sync project data error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Monitoring Requirements
// ============================================================================

/**
 * GET /api/isometric/certify/projects/:projectId/monitoring-requirements
 */
const getMonitoringRequirements = async (req, res) => {
  try {
    const { projectId } = req.params;
    const data = await isometricClient.getMonitoringRequirements(projectId, req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Monitoring requirements error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Measurement Locations
// ============================================================================

/** GET /api/isometric/certify/projects/:projectId/measurement-locations */
const getMeasurementLocations = async (req, res) => {
  try {
    const { projectId } = req.params;
    const data = await isometricClient.getMeasurementLocations(projectId, req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get measurement locations error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/** POST /api/isometric/certify/projects/:projectId/measurement-locations */
const createMeasurementLocation = async (req, res) => {
  try {
    const { projectId } = req.params;
    if (!req.body.display_name) {
      return res.status(400).json({ success: false, message: 'display_name is required' });
    }
    const data = await isometricClient.createMeasurementLocation(projectId, req.body);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Create measurement location error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Monitoring Submissions
// ============================================================================

/** POST /api/isometric/certify/monitoring-submissions */
const createMonitoringSubmission = async (req, res) => {
  try {
    const { project_id, monitoring_requirement_id } = req.body;
    if (!project_id || !monitoring_requirement_id) {
      return res.status(400).json({ success: false, message: 'project_id and monitoring_requirement_id are required' });
    }
    const data = await isometricClient.createMonitoringSubmission(req.body);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Create monitoring submission error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Data Upload Submissions
// ============================================================================

/** POST /api/isometric/certify/data-upload-submissions */
const createDataUploadSubmission = async (req, res) => {
  try {
    const data = await isometricClient.createDataUploadSubmission(req.body);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Create data upload submission error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/** GET /api/isometric/certify/data-upload-submissions */
const getDataUploadSubmissions = async (req, res) => {
  try {
    const data = await isometricClient.getDataUploadSubmissions(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get data upload submissions error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Source Document Upload (via presigned URL)
// ============================================================================

/** POST /api/isometric/certify/sources/:sourceId/upload-url */
const getSourceUploadUrl = async (req, res) => {
  try {
    const { sourceId } = req.params;
    const { filename, content_type } = req.body;
    if (!filename || !content_type) {
      return res.status(400).json({ success: false, message: 'filename and content_type are required' });
    }
    const data = await isometricClient.getSignedUploadUrl(sourceId, { filename, content_type });
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get source upload URL error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Individual Entity CRUD (update/delete)
// ============================================================================

/** PATCH /api/isometric/certify/datapoints/:datapointId */
const updateCertifyDatapoint = async (req, res) => {
  try {
    const { datapointId } = req.params;
    const body = { ...(req.body || {}) };
    if (body.source_ids != null && !Array.isArray(body.source_ids)) {
      return res.status(400).json({
        success: false,
        message: 'source_ids must be an array',
      });
    }
    const data = await isometricClient.updateDatapoint(datapointId, body);

    if (Array.isArray(body.source_ids)) {
      try {
        await dbQuery(
          `UPDATE isometric_datapoints
           SET source_ids = $2, metadata = COALESCE(metadata, '{}'::jsonb) || $3::jsonb, updated_at = NOW()
           WHERE isometric_datapoint_id = $1`,
          [datapointId, body.source_ids, JSON.stringify({ source_ids: body.source_ids })],
        );
      } catch (persistErr) {
        logger.warn(`Datapoint source_ids persist skipped: ${persistErr.message}`);
      }
    }

    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Update datapoint error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/** DELETE /api/isometric/certify/datapoints/:datapointId */
const deleteCertifyDatapoint = async (req, res) => {
  try {
    const { datapointId } = req.params;
    await isometricClient.deleteDatapoint(datapointId);
    res.json({ success: true, message: 'Datapoint deleted' });
  } catch (error) {
    logger.error(`Delete datapoint error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/** PATCH /api/isometric/certify/components/:componentId */
const updateCertifyComponent = async (req, res) => {
  try {
    const { componentId } = req.params;
    const data = await isometricClient.updateComponent(componentId, req.body);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Update component error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/** DELETE /api/isometric/certify/components/:componentId */
const deleteCertifyComponent = async (req, res) => {
  try {
    const { componentId } = req.params;
    await isometricClient.deleteComponent(componentId);
    res.json({ success: true, message: 'Component deleted' });
  } catch (error) {
    logger.error(`Delete component error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/** GET /api/isometric/certify/removals/:removalId */
const getCertifyRemoval = async (req, res) => {
  try {
    const { removalId } = req.params;
    const data = await isometricClient.getRemoval(removalId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get removal error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/**
 * GET /api/isometric/certify/removals/:removalId/calculation
 * Builds a calculation DAG (nodes + edges) from Certify attributions/components/blueprints.
 */
const getCertifyRemovalCalculation = async (req, res) => {
  try {
    const { removalId } = req.params;
    const data = await buildGhgEntryCalculationGraph(removalId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get removal calculation error: ${error.message}`);
    res.status(error.status || 500).json({
      success: false,
      message: error.message || 'Failed to build calculation graph',
      details: error.body,
    });
  }
};

/** GET /api/isometric/certify/removals/:removalId/component-attributions */
const getCertifyRemovalComponentAttributions = async (req, res) => {
  try {
    const { removalId } = req.params;
    const data = await isometricClient.getRemovalComponents(removalId);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get removal component attributions error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/** DELETE /api/isometric/certify/removals/:removalId */
const deleteCertifyRemoval = async (req, res) => {
  try {
    const { removalId } = req.params;
    await isometricClient.deleteRemoval(removalId);
    try {
      await dbQuery(`DELETE FROM isometric_removals WHERE isometric_removal_id = $1`, [
        String(removalId),
      ]);
    } catch (cleanupErr) {
      logger.warn(`deleteCertifyRemoval local cleanup: ${cleanupErr.message}`);
    }
    res.json({ success: true, message: 'GHG entry deleted' });
  } catch (error) {
    logger.error(`Delete removal error: ${error.message}`);
    const status = error.status || 500;
    const detail =
      extractApiDetail(error.body) ||
      error.message ||
      'Failed to delete GHG entry';
    const hint =
      status === 409 || status === 422
        ? ' Isometric only allows deleting draft GHG entries (not linked to a submitted statement). Delete the draft GHG statement first, or contact Isometric for submitted data.'
        : '';
    res.status(status).json({
      success: false,
      message: `${detail}${hint}`,
      details: error.body,
    });
  }
};

/** DELETE /api/isometric/certify/sources/:sourceId */
const deleteCertifySource = async (req, res) => {
  try {
    const { sourceId } = req.params;
    await isometricClient.deleteSource(sourceId);
    res.json({ success: true, message: 'Source deleted' });
  } catch (error) {
    logger.error(`Delete source error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// CERTIFY API - Feedstock
// ============================================================================

/** GET /api/isometric/certify/feedstock-types */
const getFeedstockTypes = async (req, res) => {
  try {
    const data = await isometricClient.getFeedstockTypes(req.query);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Get feedstock types error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

/** POST /api/isometric/certify/feedstock-batches */
const createFeedstockBatch = async (req, res) => {
  try {
    const data = await isometricClient.createFeedstockBatch(req.body);
    res.json({ success: true, data });
  } catch (error) {
    logger.error(`Create feedstock batch error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

// ============================================================================
// Project Emissions — Certify "Project Emissions" tab replication
// ============================================================================

const listProjectEmissionBlueprints = async (req, res) => {
  try {
    const blueprints = await isometricCertifyService.listProjectEmissionBlueprints();
    res.json({ success: true, data: blueprints });
  } catch (error) {
    logger.error(`List project-emission blueprints error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

const pullExistingProjectEmissions = async (req, res) => {
  try {
    const { projectId } = req.params;
    if (!projectId) return res.status(400).json({ success: false, message: 'projectId is required' });
    const result = await isometricCertifyService.pullExistingProjectEmissions(projectId);
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error(`Pull project emissions error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

const addProjectEmissionComponent = async (req, res) => {
  try {
    const { isometricProjectId, blueprintKey, inputs, allocationStrategy, periodStart, periodEnd } = req.body;
    if (!isometricProjectId || !blueprintKey || !inputs || !Array.isArray(inputs)) {
      return res.status(400).json({ success: false, message: 'isometricProjectId, blueprintKey, and inputs[] are required' });
    }
    const result = await isometricCertifyService.addProjectEmissionComponent(
      isometricProjectId, blueprintKey, inputs, allocationStrategy, periodStart, periodEnd
    );
    if (!result.success) {
      return res.status(422).json(result);
    }
    res.json(result);
  } catch (error) {
    logger.error(`Add project emission component error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message, details: error.body });
  }
};

const deleteProjectEmissionComponent = async (req, res) => {
  try {
    const { componentId } = req.params;
    if (!componentId) return res.status(400).json({ success: false, message: 'componentId is required' });
    const result = await isometricCertifyService.deleteProjectEmissionComponent(componentId);
    if (!result.success) {
      return res.status(422).json(result);
    }
    res.json(result);
  } catch (error) {
    logger.error(`Delete project emission component error: ${error.message}`);
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

export {
  testConnection,
  getConnectionStatus,
  getRegistryProjects,
  getRegistryProject,
  getRegistryProjectDocuments,
  getCurrentSupplier,
  getSupplierProjects,
  getIssuances,
  getIssuance,
  getIssuanceCreditBatches,
  getCreditBalance,
  getCreditBatches,
  getOrders,
  getDeliveries,
  createDelivery,
  getRetirements,
  createRetirement,
  getTransferees,
  getBeneficiaries,
  getTransfers,
  getRegistryTransfer,
  getRegistryTransferCreditBatches,
  getCreditBatchById,
  getRegistryDeliveryCreditBatches,
  getRegistryRetirementCreditBatches,
  createRegistryTransfer,
  getStripeConfig,
  createStripeCheckout,
  getCertifySources,
  createCertifySource,
  deleteCertifySource,
  getCertifyDatapoints,
  createCertifyDatapoint,
  updateCertifyDatapoint,
  deleteCertifyDatapoint,
  getComponentBlueprints,
  getComponentBlueprint,
  getCertifyComponents,
  getCertifyComponent,
  createCertifyComponent,
  updateCertifyComponent,
  deleteCertifyComponent,
  getRemovalTemplates,
  getRemovalTemplateDetail,
  getCertifyRemovals,
  getCertifyRemoval,
  getCertifyRemovalCalculation,
  getCertifyRemovalComponentAttributions,
  createCertifyRemoval,
  deleteCertifyRemoval,
  updateRemovalComponents,
  getGhgStatements,
  getCertifyGhgStatement,
  createGhgStatement,
  submitGhgStatement,
  createGhgStatementComponent,
  getCertifyProjects,
  getCertifyProject,
  getStorageLocations,
  createStorageLocation,
  getMeasurementLocations,
  createMeasurementLocation,
  getSensors,
  createSensor,
  getMonitoringRequirements,
  createMonitoringSubmission,
  createDataUploadSubmission,
  getDataUploadSubmissions,
  getSourceUploadUrl,
  getFeedstockTypes,
  createFeedstockBatch,
  getIsometricDashboard,
  // Keep the legacy alias so existing route imports continue to work.
  getIsometricDashboard as getDashboard,
  submitFullFlow,
  saveCredentials,
  mapProject,
  autoLinkPendingProject,
  manualLinkPendingProject,
  getProjectMappings,
  syncCreditBatches,
  syncProjectData,
  syncLCAToIsometric,
  deleteSyncedLCAEntry,
  getLCASyncStatus,
  pullLCATemplate,
  ensureProjectLcaInitialized,
  syncLCABidirectional,
  syncLCAInputs,
  listProjectEmissionBlueprints,
  pullExistingProjectEmissions,
  addProjectEmissionComponent,
  deleteProjectEmissionComponent,
  getUserState,
  saveUserState,
  getAuditLogs,
  getWebhookSubscriptions,
  createWebhookSubscription,
  deleteWebhookSubscription,
  testWebhook,
  getGeochemistrySamples,
  createGeochemistrySample,
  getAIPreCheck,
};

// ============================================================================
// USER STATE PERSISTENCE
// ============================================================================

const getUserState = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { stateKey, projectId } = req.query;
    if (!stateKey) return res.status(400).json({ success: false, message: 'stateKey is required' });

    const result = await dbQuery(
      `SELECT state_value, updated_at FROM user_state WHERE tenant_id = $1 AND state_key = $2 AND project_id = $3 LIMIT 1`,
      [tenantId, stateKey, projectId || '__none__']
    );
    if (result.rows.length === 0) return res.json({ success: true, data: null });
    res.json({ success: true, data: result.rows[0].state_value, updated_at: result.rows[0].updated_at });
  } catch (error) {
    logger.error(`Get user state error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

const getAuditLogs = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { limit = 50, offset = 0, action, entityType } = req.query;
    let sql = `SELECT * FROM audit_logs WHERE tenant_id = $1`;
    const params = [tenantId];
    let idx = 2;
    if (action) { sql += ` AND action = $${idx++}`; params.push(action); }
    if (entityType) { sql += ` AND entity_type = $${idx++}`; params.push(entityType); }
    sql += ` ORDER BY created_at DESC LIMIT $${idx++} OFFSET $${idx}`;
    params.push(parseInt(limit), parseInt(offset));
    const result = await dbQuery(sql, params);
    res.json({ success: true, data: result.rows });
  } catch (error) {
    logger.error(`Get audit logs error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

const saveUserState = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { stateKey, projectId, stateValue } = req.body;
    if (!stateKey) return res.status(400).json({ success: false, message: 'stateKey is required' });

    await dbQuery(
      `INSERT INTO user_state (tenant_id, state_key, project_id, state_value, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (tenant_id, state_key, project_id) DO UPDATE SET state_value = $4, updated_at = NOW()`,
      [tenantId, stateKey, projectId || '__none__', JSON.stringify(stateValue)]
    );
    res.json({ success: true });
  } catch (error) {
    logger.error(`Save user state error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ============================================================================
// WEBHOOK SUBSCRIPTIONS
// ============================================================================

const WEBHOOK_EVENT_TYPES = [
  'submission.status_changed',
  'credit.issued',
  'anomaly.detected',
  'dqr.threshold_breached',
  'verification.completed',
  'data.ingested',
];

const getWebhookSubscriptions = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const result = await dbQuery(
      `SELECT * FROM webhook_subscriptions WHERE tenant_id = $1 ORDER BY created_at DESC`,
      [tenantId]
    );
    res.json({ success: true, data: result.rows, eventTypes: WEBHOOK_EVENT_TYPES });
  } catch (error) {
    logger.error(`Get webhooks error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

const createWebhookSubscription = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { eventType, url, description } = req.body;
    if (!eventType || !url) return res.status(400).json({ success: false, message: 'eventType and url are required' });
    if (!WEBHOOK_EVENT_TYPES.includes(eventType)) return res.status(400).json({ success: false, message: `Invalid event type. Valid: ${WEBHOOK_EVENT_TYPES.join(', ')}` });

    const { randomBytes, createHmac } = await import('crypto');
    const secret = randomBytes(32).toString('hex');

    const result = await dbQuery(
      `INSERT INTO webhook_subscriptions (tenant_id, event_type, url, secret, description) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [tenantId, eventType, url, secret, description || '']
    );
    await logAudit(req, 'webhook_created', 'webhook', result.rows[0].id, { eventType, url });
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    logger.error(`Create webhook error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

const deleteWebhookSubscription = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { id } = req.params;
    await dbQuery(`DELETE FROM webhook_subscriptions WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);
    res.json({ success: true });
  } catch (error) {
    logger.error(`Delete webhook error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

const testWebhook = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { id } = req.params;
    const sub = await dbQuery(`SELECT * FROM webhook_subscriptions WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);
    if (sub.rows.length === 0) return res.status(404).json({ success: false, message: 'Webhook not found' });

    const webhook = sub.rows[0];
    const payload = { event: 'test', timestamp: new Date().toISOString(), message: 'MinRV webhook test delivery' };
    const { createHmac } = await import('crypto');
    const signature = createHmac('sha256', webhook.secret).update(JSON.stringify(payload)).digest('hex');

    try {
      const response = await fetch(webhook.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-MinRV-Signature': signature },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });
      await dbQuery(
        `INSERT INTO webhook_deliveries (subscription_id, event_type, payload, response_status, attempts, delivered_at) VALUES ($1, $2, $3, $4, 1, NOW())`,
        [webhook.id, 'test', JSON.stringify(payload), response.status]
      );
      res.json({ success: true, status: response.status });
    } catch (fetchErr) {
      res.json({ success: false, message: `Delivery failed: ${fetchErr.message}` });
    }
  } catch (error) {
    logger.error(`Test webhook error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ============================================================================
// GEOCHEMISTRY SAMPLES
// ============================================================================

const getGeochemistrySamples = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId } = req.query;
    let sql = `SELECT * FROM geochemistry_samples WHERE tenant_id = $1`;
    const params = [tenantId];
    if (projectId) { sql += ` AND project_id = $2`; params.push(projectId); }
    sql += ` ORDER BY sample_date DESC`;
    const result = await dbQuery(sql, params);
    res.json({ success: true, data: result.rows });
  } catch (error) {
    logger.error(`Get geochemistry samples error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

const createGeochemistrySample = async (req, res) => {
  try {
    const tenantId = resolveTenantId(req);
    const { projectId, sampleDate, sampleType, feedstockBatch, totalCarbonPct, inorganicCarbonPct, carbonateFraction, mineralizationRate, replicates, rsdPct, labName, labAccreditation, notes, rawData } = req.body;
    if (!projectId || !sampleDate || !sampleType) return res.status(400).json({ success: false, message: 'projectId, sampleDate, and sampleType are required' });

    const result = await dbQuery(
      `INSERT INTO geochemistry_samples (tenant_id, project_id, sample_date, sample_type, feedstock_batch, total_carbon_pct, inorganic_carbon_pct, carbonate_fraction, mineralization_rate, replicates, rsd_pct, lab_name, lab_accreditation, notes, raw_data)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING *`,
      [tenantId, projectId, sampleDate, sampleType, feedstockBatch || null, totalCarbonPct || null, inorganicCarbonPct || null, JSON.stringify(carbonateFraction || {}), mineralizationRate || null, replicates || 1, rsdPct || null, labName || null, labAccreditation || null, notes || '', JSON.stringify(rawData || {})]
    );
    await logAudit(req, 'geochemistry_sample_created', 'geochemistry', result.rows[0].id, { sampleType, projectId });
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    logger.error(`Create geochemistry sample error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ============================================================================
// AI VERIFICATION PRE-CHECK
// ============================================================================

const getAIPreCheck = async (req, res) => {
  try {
    const { projectId, submissionData } = req.body;
    if (!submissionData) return res.status(400).json({ success: false, message: 'submissionData is required' });

    const checks = [];
    let score = 0;
    const maxScore = 100;
    const data = submissionData;

    // Check 1: Net removal is positive
    const netRemoval = data.netCO2Removal || data.net_co2_removal || 0;
    if (netRemoval > 0) {
      checks.push({ check: 'Net CO2 Removal', status: 'pass', detail: `${netRemoval.toFixed(4)} tCO2 — positive`, weight: 20 });
      score += 20;
    } else {
      checks.push({ check: 'Net CO2 Removal', status: 'fail', detail: 'Net removal is zero or negative — submission will be rejected', weight: 20 });
    }

    // Check 2: Monitoring data exists
    if (data.datapointCount > 0 || data.hasMonitoringData) {
      checks.push({ check: 'Monitoring Data', status: 'pass', detail: `${data.datapointCount || 'Available'} datapoints ready`, weight: 15 });
      score += 15;
    } else {
      checks.push({ check: 'Monitoring Data', status: 'fail', detail: 'No monitoring data — upload data in the Data Ingestion step', weight: 15 });
    }

    // Check 3: LCA components exist
    if (data.componentCount > 0 || data.hasLCA) {
      checks.push({ check: 'LCA Components', status: 'pass', detail: `${data.componentCount || 'Available'} emission components configured`, weight: 15 });
      score += 15;
    } else {
      checks.push({ check: 'LCA Components', status: 'warning', detail: 'No LCA components — submission may lack emission accounting', weight: 15 });
      score += 5;
    }

    // Check 4: Date ranges valid
    if (data.startDate && data.endDate) {
      const start = new Date(data.startDate);
      const end = new Date(data.endDate);
      if (end > start) {
        checks.push({ check: 'Reporting Period', status: 'pass', detail: `${data.startDate} to ${data.endDate}`, weight: 10 });
        score += 10;
      } else {
        checks.push({ check: 'Reporting Period', status: 'fail', detail: 'End date must be after start date', weight: 10 });
      }
    } else {
      checks.push({ check: 'Reporting Period', status: 'warning', detail: 'Date range not specified — Isometric requires reporting_period_start and reporting_period_end', weight: 10 });
      score += 3;
    }

    // Check 5: Project ID linked
    if (data.isometricProjectId || projectId) {
      checks.push({ check: 'Project Linked', status: 'pass', detail: `Project ID: ${data.isometricProjectId || projectId}`, weight: 10 });
      score += 10;
    } else {
      checks.push({ check: 'Project Linked', status: 'fail', detail: 'No Isometric project linked — import one in Project Setup', weight: 10 });
    }

    // Check 6: Verifier assigned
    if (data.hasVerifier) {
      checks.push({ check: 'Verifier Assigned', status: 'pass', detail: 'VVB assigned to project', weight: 15 });
      score += 15;
    } else {
      checks.push({ check: 'Verifier Assigned', status: 'warning', detail: 'No verifier assigned yet — submission can be saved but not finalized', weight: 15 });
      score += 5;
    }

    // Check 7: Data quality
    if (data.dqrScore >= 80) {
      checks.push({ check: 'Data Quality', status: 'pass', detail: `DQR score: ${data.dqrScore}%`, weight: 15 });
      score += 15;
    } else if (data.dqrScore > 0) {
      checks.push({ check: 'Data Quality', status: 'warning', detail: `DQR score: ${data.dqrScore}% — consider improving data quality`, weight: 15 });
      score += 8;
    } else {
      checks.push({ check: 'Data Quality', status: 'warning', detail: 'DQR not completed — run Data Quality Review first', weight: 15 });
    }

    const readinessScore = Math.round((score / maxScore) * 100);
    const prediction = readinessScore >= 80 ? 'likely_pass' : readinessScore >= 50 ? 'needs_attention' : 'likely_fail';

    res.json({
      success: true,
      data: {
        readinessScore,
        prediction,
        predictionLabel: prediction === 'likely_pass' ? 'Likely to Pass' : prediction === 'needs_attention' ? 'Needs Attention' : 'Likely to Fail',
        checks,
        summary: readinessScore >= 80
          ? 'Your submission looks ready for verification. All critical checks passed.'
          : readinessScore >= 50
            ? 'Some issues need attention before submission. Review the warnings below.'
            : 'Several critical issues must be resolved before submission can succeed.',
      },
    });
  } catch (error) {
    logger.error(`AI PreCheck error: ${error.message}`);
    res.status(500).json({ success: false, message: error.message });
  }
};
