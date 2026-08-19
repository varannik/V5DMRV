/**
 * Puro.earth dMRV Connect orchestration service
 *
 * Tenant credentials (pcs_ / poa_), facility listing, period setup, evidence,
 * and audit-package submission — all proxied via puroApiClient.
 */

import FormData from 'form-data';
import puroApiClient from './puroApiClient.js';
import { query } from '../config/dbConnection.js';
import logger from '../logger.js';
import {
  DEFAULT_METHODOLOGY_CODE,
  findCatalogMatch,
  getSetupForMethodology,
} from '../config/puroFrameworkMatrix.js';

const redact = (value) => {
  if (!value || typeof value !== 'string') return value;
  if (value.length <= 8) return '***';
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
};

class PuroService {
  isIntegrationEnabled() {
    return String(process.env.ENABLE_PURO_INTEGRATION || '').toLowerCase() === 'true';
  }

  allowProductionWrites() {
    return String(process.env.PURO_ALLOW_PRODUCTION_WRITES || '').toLowerCase() === 'true';
  }

  assertEnabled() {
    if (!this.isIntegrationEnabled()) {
      const err = new Error('Puro integration is disabled (ENABLE_PURO_INTEGRATION≠true)');
      err.status = 503;
      throw err;
    }
  }

  assertWritesAllowed() {
    this.assertEnabled();
    if (!this.allowProductionWrites()) {
      const err = new Error(
        'Puro production writes are disabled (set PURO_ALLOW_PRODUCTION_WRITES=true)',
      );
      err.status = 403;
      throw err;
    }
  }

  async getCredentialsRow(tenantId) {
    const { rows } = await query(
      `SELECT * FROM puro_credentials WHERE tenant_id = $1 AND is_active = true LIMIT 1`,
      [tenantId],
    );
    return rows[0] || null;
  }

  /**
   * Tenant credentials win; server env is the fallback so a single-tenant
   * deployment can be configured entirely from .env.
   *
   * A credential-store outage is reported rather than thrown so connection
   * diagnostics still work when Postgres is unavailable.
   */
  async resolveTokens(tenantId) {
    let row = null;
    let credentialStoreError = null;
    try {
      row = await this.getCredentialsRow(tenantId);
    } catch (err) {
      // pg surfaces connection failures as an AggregateError with an empty message.
      credentialStoreError = err.message || err.code || 'credential store unavailable';
      logger.warn(`Puro credential lookup failed for tenant ${tenantId}: ${credentialStoreError}`);
    }

    const hasRowCredentials = Boolean(row?.access_token || row?.partner_client_secret);
    const partnerClientSecret = hasRowCredentials
      ? row.partner_client_secret || ''
      : process.env.PURO_PARTNER_CLIENT_SECRET || '';
    const accessToken = hasRowCredentials
      ? row.access_token || ''
      : process.env.PURO_ACCESS_TOKEN || '';

    let tokenSource = 'none';
    if (accessToken) tokenSource = hasRowCredentials ? 'tenant' : 'env';

    return { row, partnerClientSecret, accessToken, tokenSource, credentialStoreError };
  }

  async resolveAndApplyCredentials(tenantId) {
    const { row, partnerClientSecret, accessToken } = await this.resolveTokens(tenantId);
    puroApiClient.applyCredentials({ partnerClientSecret, accessToken });
    return row;
  }

  async savePartnerSecret(tenantId, partnerClientSecret) {
    this.assertEnabled();
    const secret = String(partnerClientSecret || '').trim();
    if (!secret.startsWith('pcs_')) {
      const err = new Error('Partner Client Secret must start with pcs_');
      err.status = 400;
      throw err;
    }

    const probe = await puroApiClient.validatePartnerClientSecret(secret);
    if (!probe.valid) {
      const err = new Error('Invalid Partner Client Secret (Puro returned 401)');
      err.status = 401;
      err.body = probe.body;
      throw err;
    }

    await query(
      `INSERT INTO puro_credentials (tenant_id, partner_client_secret, last_verified_at, updated_at, is_active)
       VALUES ($1, $2, NOW(), NOW(), true)
       ON CONFLICT (tenant_id) DO UPDATE SET
         partner_client_secret = EXCLUDED.partner_client_secret,
         last_verified_at = NOW(),
         updated_at = NOW(),
         is_active = true`,
      [tenantId, secret],
    );

    logger.info(`Puro partner secret saved for tenant ${tenantId} (${redact(secret)})`);
    return { valid: true, validatedStatus: probe.status };
  }

  async redeemAccessToken(tenantId, authorizationCode) {
    this.assertEnabled();
    const code = String(authorizationCode || '').trim();
    if (!code) {
      const err = new Error('authorizationCode is required');
      err.status = 400;
      throw err;
    }

    const row = await this.getCredentialsRow(tenantId);
    const secret = row?.partner_client_secret || process.env.PURO_PARTNER_CLIENT_SECRET;
    if (!secret) {
      const err = new Error('Save a Partner Client Secret before redeeming');
      err.status = 400;
      throw err;
    }

    const result = await puroApiClient.createPartnerAccessToken(code, secret);
    const accessToken =
      result?.accessToken ||
      result?.access_token ||
      result?.token ||
      (typeof result === 'string' ? result : null);

    if (!accessToken || typeof accessToken !== 'string') {
      const err = new Error('Puro redeem did not return an access token');
      err.status = 502;
      err.body = result;
      throw err;
    }

    await query(
      `INSERT INTO puro_credentials (tenant_id, partner_client_secret, access_token, redeemed_at, meta, last_verified_at, updated_at, is_active)
       VALUES ($1, $2, $3, NOW(), $4::jsonb, NOW(), NOW(), true)
       ON CONFLICT (tenant_id) DO UPDATE SET
         access_token = EXCLUDED.access_token,
         redeemed_at = NOW(),
         meta = COALESCE(puro_credentials.meta, '{}'::jsonb) || EXCLUDED.meta,
         last_verified_at = NOW(),
         updated_at = NOW(),
         is_active = true`,
      [
        tenantId,
        secret,
        accessToken,
        JSON.stringify({ lastRedeemResponseKeys: Object.keys(result || {}) }),
      ],
    );

    puroApiClient.applyCredentials({ partnerClientSecret: secret, accessToken });
    logger.info(`Puro access token redeemed for tenant ${tenantId} (${redact(accessToken)})`);
    return { connected: true, redeemedAt: new Date().toISOString() };
  }

  /**
   * Store an API Bearer token after a live /facilities probe.
   *
   * Partner redeem returns `poa_…` ([Redeeming Partner Access Tokens](https://docs.api.puro.earth/dmrv/guides/getting-access/redeeming-access-tokens)).
   * Puro’s auth examples also show `pcs_…` as Bearer for API calls
   * ([Authentication](https://docs.api.puro.earth/dmrv/concepts/authentication)), so we accept
   * any token that Puro actually authorizes — prefix is advisory, live probe is authoritative.
   */
  async saveAccessToken(tenantId, accessToken) {
    this.assertEnabled();
    const token = String(accessToken || '').trim();
    if (!token) {
      const err = new Error('Access token is required');
      err.status = 400;
      throw err;
    }

    const probe = await puroApiClient.probeConnection(token);
    if (!probe.reachable) {
      const err = new Error(probe.error || 'Could not reach the Puro API');
      err.status = 503;
      throw err;
    }
    if (!probe.authenticated) {
      const err = new Error(
        probe.status === 401 || probe.status === 403
          ? 'Puro rejected this access token (HTTP ' +
            probe.status +
            '). For Partner mode you need the Partner Access Token from redeem (usually poa_…), not the Partner Client Secret alone.'
          : `Puro API returned HTTP ${probe.status}: ${probe.error}`,
      );
      err.status = probe.status || 401;
      err.body = probe.body;
      throw err;
    }

    const row = await this.getCredentialsRow(tenantId);
    const partnerClientSecret =
      row?.partner_client_secret || process.env.PURO_PARTNER_CLIENT_SECRET || null;

    await query(
      `INSERT INTO puro_credentials (tenant_id, partner_client_secret, access_token, redeemed_at, meta, last_verified_at, updated_at, is_active)
       VALUES ($1, $2, $3, NOW(), $4::jsonb, NOW(), NOW(), true)
       ON CONFLICT (tenant_id) DO UPDATE SET
         access_token = EXCLUDED.access_token,
         redeemed_at = NOW(),
         meta = COALESCE(puro_credentials.meta, '{}'::jsonb) || EXCLUDED.meta,
         last_verified_at = NOW(),
         updated_at = NOW(),
         is_active = true`,
      [
        tenantId,
        partnerClientSecret,
        token,
        JSON.stringify({
          source: 'direct_paste',
          tokenPrefix: token.slice(0, 4),
          facilityCount: this._normalizeFacilityList(probe.body).length,
        }),
      ],
    );

    puroApiClient.applyCredentials({
      partnerClientSecret: partnerClientSecret || '',
      accessToken: token,
    });
    const facilityCount = this._normalizeFacilityList(probe.body).length;
    logger.info(
      `Puro access token saved for tenant ${tenantId} (${redact(token)}, ${facilityCount} facilities)`,
    );
    return {
      connected: true,
      facilityCount,
      verifiedAt: new Date().toISOString(),
    };
  }

  /**
   * Live connection status.
   *
   * `connected` means Puro accepted our access token on this call — it is never
   * inferred from a stored token, so a revoked or expired token reads as
   * disconnected. Pass `{ live: false }` to skip the network round trip.
   */
  async getStatus(tenantId, { live = true } = {}) {
    const enabled = this.isIntegrationEnabled();
    const { row, partnerClientSecret, accessToken, tokenSource, credentialStoreError } =
      await this.resolveTokens(tenantId);

    const base = {
      enabled,
      hasPartnerSecret: Boolean(partnerClientSecret),
      hasAccessToken: Boolean(accessToken),
      tokenSource,
      credentialStoreError,
      redeemedAt: row?.redeemed_at || null,
      lastVerifiedAt: row?.last_verified_at || null,
      allowProductionWrites: this.allowProductionWrites(),
      baseUrl: process.env.PURO_API_BASE || 'https://api.portal.puro.earth',
      environment: 'production',
      connected: false,
      reachable: null,
      facilityCount: null,
      httpStatus: null,
      latencyMs: null,
      checkedAt: null,
      error: null,
    };

    if (!enabled) {
      return {
        ...base,
        reason: 'integration_disabled',
        message:
          'Puro integration is turned off. Set ENABLE_PURO_INTEGRATION=true in the backend environment and restart.',
      };
    }

    if (!accessToken) {
      // No token to authenticate with, but confirming the API answers at all
      // separates "we have not connected yet" from "Puro is down".
      const probe = live ? await puroApiClient.probeConnection('') : null;
      let reason = partnerClientSecret ? 'no_access_token' : 'no_credentials';
      if (credentialStoreError) reason = 'credential_store_unavailable';

      const messages = {
        credential_store_unavailable: `Stored Puro credentials could not be read (${credentialStoreError}), and no server-side token is configured. The Puro API itself is ${
          probe?.reachable ? 'reachable' : 'not reachable'
        }.`,
        no_access_token:
          'Partner Client Secret saved. Redeem a Supplier authorization code from MyPuro to finish connecting.',
        no_credentials:
          'No Puro credentials yet. Save a Partner Client Secret (pcs_…), then redeem a Supplier authorization code.',
      };

      return {
        ...base,
        reachable: probe ? probe.reachable : null,
        httpStatus: probe?.status ?? null,
        latencyMs: probe?.latencyMs ?? null,
        checkedAt: probe ? new Date().toISOString() : null,
        reason,
        error: credentialStoreError,
        message: messages[reason],
      };
    }

    if (!live) {
      return {
        ...base,
        reason: 'not_verified',
        message: 'Stored access token present; connection not verified on this request.',
      };
    }

    puroApiClient.applyCredentials({ partnerClientSecret, accessToken });
    const probe = await puroApiClient.probeConnection(accessToken);
    const checked = {
      ...base,
      reachable: probe.reachable,
      httpStatus: probe.status || null,
      latencyMs: probe.latencyMs,
      checkedAt: new Date().toISOString(),
    };

    if (!probe.reachable) {
      logger.warn(`Puro connection test unreachable: ${probe.error}`);
      return {
        ...checked,
        reason: 'unreachable',
        error: probe.error,
        message: `Could not reach the Puro API at ${checked.baseUrl}. Check network or outbound egress.`,
      };
    }

    if (!probe.authenticated) {
      const invalidToken = probe.status === 401 || probe.status === 403;
      logger.warn(`Puro connection test rejected (HTTP ${probe.status}): ${probe.error}`);
      return {
        ...checked,
        reason: invalidToken ? 'invalid_token' : 'api_error',
        error: probe.error,
        message: invalidToken
          ? 'Puro rejected the stored access token (HTTP ' +
            probe.status +
            '). Redeem a new Supplier authorization code.'
          : `Puro API returned HTTP ${probe.status}: ${probe.error}`,
      };
    }

    const facilityCount = this._normalizeFacilityList(probe.body).length;

    if (row?.id) {
      await query(
        `UPDATE puro_credentials SET last_verified_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [row.id],
      ).catch((err) => logger.warn(`Puro last_verified_at update failed: ${err.message}`));
    }

    return {
      ...checked,
      connected: true,
      facilityCount,
      lastVerifiedAt: checked.checkedAt,
      reason: 'connected',
      message: `Connected to Puro.earth — ${facilityCount} facilit${
        facilityCount === 1 ? 'y' : 'ies'
      } visible for this supplier.`,
    };
  }

  _normalizeFacilityList(raw) {
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.items)) return raw.items;
    if (Array.isArray(raw?.data)) return raw.data;
    if (Array.isArray(raw?.facilities)) return raw.facilities;
    return [];
  }

  async listFacilities(tenantId, { skipCacheWrite = false } = {}) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    const raw = await puroApiClient.listFacilities();
    const list = this._normalizeFacilityList(raw).map((f) => ({
      id: String(f.id || f.facilityId || ''),
      label: String(f.label || f.name || f.id || ''),
      status: f.status ? String(f.status) : undefined,
      raw: f,
    })).filter((f) => f.id);

    if (!skipCacheWrite && list.length) {
      for (const f of list) {
        await query(
          `INSERT INTO puro_facility_cache (tenant_id, facility_id, label, payload, synced_at)
           VALUES ($1, $2, $3, $4::jsonb, NOW())
           ON CONFLICT (tenant_id, facility_id) DO UPDATE SET
             label = EXCLUDED.label,
             payload = EXCLUDED.payload,
             synced_at = NOW()`,
          [tenantId, f.id, f.label, JSON.stringify(f.raw || {})],
        );
      }
    }

    return list;
  }

  async getFacility(tenantId, facilityId) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.getFacility(facilityId);
  }

  // --------------------------------------------------------------------------
  // Monitoring periods
  // --------------------------------------------------------------------------

  async listMonitoringPeriods(tenantId, queryParams = {}) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.listMonitoringPeriods(queryParams);
  }

  async getMonitoringPeriod(tenantId, id) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.getMonitoringPeriod(id);
  }

  async createMonitoringPeriod(tenantId, body) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.createMonitoringPeriod(body);
  }

  async updateMonitoringPeriod(tenantId, id, body) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.updateMonitoringPeriod(id, body);
  }

  async deleteMonitoringPeriod(tenantId, id) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.deleteMonitoringPeriod(id);
  }

  async duplicateMonitoringPeriod(tenantId, id, body = {}) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.duplicateMonitoringPeriod(id, body);
  }

  // --------------------------------------------------------------------------
  // Frameworks / documents / fields / models
  // --------------------------------------------------------------------------

  async listFrameworks(tenantId, queryParams = {}) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.listFrameworks(queryParams);
  }

  async createFrameworkInstance(tenantId, monitoringPeriodId, body) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.createFrameworkInstance(monitoringPeriodId, body);
  }

  async listFrameworkInstances(tenantId, queryParams = {}) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.listFrameworkInstances(queryParams);
  }

  async listDocuments(tenantId, queryParams = {}) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.listDocuments(queryParams);
  }

  async createDocumentInstance(tenantId, body) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.createDocumentInstance(body);
  }

  async listDocumentInstances(tenantId, queryParams = {}) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.listDocumentInstances(queryParams);
  }

  async createExpectedField(tenantId, body) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.createExpectedField(body);
  }

  async listExpectedFields(tenantId, queryParams = {}) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.listExpectedFields(queryParams);
  }

  async listModelTemplates(tenantId, queryParams = {}) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.listModelTemplates(queryParams);
  }

  async createModel(tenantId, monitoringPeriodId, body) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    // Puro docs: label/description null when creating from template
    const payload = {
      label: body?.label ?? null,
      description: body?.description ?? null,
      ...body,
    };
    return puroApiClient.createModel(monitoringPeriodId, payload);
  }

  async listModels(tenantId, monitoringPeriodId) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.listModels(monitoringPeriodId);
  }

  /**
   * Apply frameworks + LCA/CORC models for a methodology using the frameworks matrix.
   */
  async ensurePeriodSetup(tenantId, periodId, methodologyCode = DEFAULT_METHODOLOGY_CODE) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);

    const setup = getSetupForMethodology(methodologyCode);
    const frameworksRaw = await puroApiClient.listFrameworks();
    const frameworks = this._asArray(frameworksRaw);
    const templatesRaw = await puroApiClient.listModelTemplates();
    const templates = this._asArray(templatesRaw);

    const createdFrameworks = [];
    for (const name of setup.frameworks) {
      const match = findCatalogMatch(frameworks, name);
      if (!match?.id) {
        logger.warn(`Puro framework not found for "${name}"`);
        continue;
      }
      try {
        const fi = await puroApiClient.createFrameworkInstance(periodId, {
          frameworkId: match.id,
        });
        createdFrameworks.push(fi);
      } catch (err) {
        logger.warn(`Framework instance ${name}: ${err.message}`);
      }
    }

    const createdModels = [];
    for (const name of setup.models) {
      const match = findCatalogMatch(templates, name);
      if (!match?.id) {
        logger.warn(`Puro model template not found for "${name}"`);
        continue;
      }
      try {
        const model = await puroApiClient.createModel(periodId, {
          modelTemplateId: match.id,
          label: null,
          description: null,
        });
        createdModels.push(model);
      } catch (err) {
        logger.warn(`Model ${name}: ${err.message}`);
      }
    }

    return {
      methodologyCode,
      setup,
      frameworkInstances: createdFrameworks,
      models: createdModels,
    };
  }

  // --------------------------------------------------------------------------
  // Evidence
  // --------------------------------------------------------------------------

  async createEvidenceRequest(tenantId, body) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.createEvidenceRequest(body);
  }

  async listEvidenceRequests(tenantId, queryParams = {}) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.listEvidenceRequests(queryParams);
  }

  async getEvidenceRequest(tenantId, id) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.getEvidenceRequest(id);
  }

  async updateEvidenceRequest(tenantId, id, body) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.updateEvidenceRequest(id, body);
  }

  async uploadEvidence(tenantId, evidenceRequestId, file, { localDocId } = {}) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);

    const form = new FormData();
    form.append('file', file.buffer, {
      filename: file.originalname || file.filename || 'evidence.bin',
      contentType: file.mimetype || 'application/octet-stream',
    });

    const result = await puroApiClient.uploadEvidence(evidenceRequestId, form);
    const puroId = result?.id || result?.evidenceId || result?.evidence_id;

    if (localDocId && puroId) {
      await query(
        `INSERT INTO puro_id_mappings (tenant_id, mapping_type, local_id, puro_id, meta)
         VALUES ($1, 'evidence', $2, $3, $4::jsonb)
         ON CONFLICT (tenant_id, mapping_type, local_id) DO UPDATE SET
           puro_id = EXCLUDED.puro_id,
           meta = EXCLUDED.meta,
           updated_at = NOW()`,
        [
          tenantId,
          String(localDocId),
          String(puroId),
          JSON.stringify({ evidenceRequestId }),
        ],
      );
    }

    return result;
  }

  async createExpectedFieldValue(tenantId, evidenceRequestId, body, { localMeasurementId } = {}) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    const result = await puroApiClient.createExpectedFieldValue(evidenceRequestId, body);
    const puroId = result?.id || result?.expectedFieldValueId;

    if (localMeasurementId && puroId) {
      await query(
        `INSERT INTO puro_id_mappings (tenant_id, mapping_type, local_id, puro_id, meta)
         VALUES ($1, 'expected_field_value', $2, $3, $4::jsonb)
         ON CONFLICT (tenant_id, mapping_type, local_id) DO UPDATE SET
           puro_id = EXCLUDED.puro_id,
           meta = EXCLUDED.meta,
           updated_at = NOW()`,
        [
          tenantId,
          String(localMeasurementId),
          String(puroId),
          JSON.stringify({ evidenceRequestId }),
        ],
      );
    }

    return result;
  }

  async updateExpectedFieldValue(tenantId, id, body) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.updateExpectedFieldValue(id, body);
  }

  async listExpectedFieldValues(tenantId, queryParams = {}) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.listExpectedFieldValues(queryParams);
  }

  async createBatch(tenantId, monitoringPeriodId) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.createBatch(monitoringPeriodId);
  }

  async listBatchItems(tenantId, evidenceRequestId) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.listBatchItems(evidenceRequestId);
  }

  // --------------------------------------------------------------------------
  // Preflight + audit packages
  // --------------------------------------------------------------------------

  async getReadiness(tenantId, { facilityId, monitoringPeriodId }) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);

    const [requestsRaw, fieldsRaw, frameworksRaw, modelsRaw] = await Promise.all([
      puroApiClient.listEvidenceRequests({ monitoringPeriodId }).catch(() => []),
      puroApiClient.listExpectedFields({ monitoringPeriodId }).catch(() => []),
      puroApiClient.listFrameworkInstances({ monitoringPeriodId }).catch(() => []),
      monitoringPeriodId
        ? puroApiClient.listModels(monitoringPeriodId).catch(() => [])
        : Promise.resolve([]),
    ]);

    const requests = this._asArray(requestsRaw);
    const fields = this._asArray(fieldsRaw);
    const frameworks = this._asArray(frameworksRaw);
    const models = this._asArray(modelsRaw);

    const incompleteRequests = requests.filter((r) => {
      const status = String(r.status || '').toUpperCase();
      return status === 'PENDING' || status === '' || status === 'IN_PROGRESS';
    });

    const checks = [
      {
        id: 'frameworks',
        label: 'Framework instances',
        passed: frameworks.length > 0,
        detail: `${frameworks.length} attached`,
      },
      {
        id: 'models',
        label: 'Models (LCA / CORC)',
        passed: models.length > 0,
        detail: `${models.length} attached`,
      },
      {
        id: 'evidence_requests',
        label: 'Evidence requests complete',
        passed: incompleteRequests.length === 0 && requests.length > 0,
        detail:
          requests.length === 0
            ? 'No evidence requests'
            : `${incompleteRequests.length} incomplete of ${requests.length}`,
      },
      {
        id: 'expected_fields',
        label: 'Expected fields defined',
        passed: fields.length > 0,
        detail: `${fields.length} fields`,
      },
    ];

    const passed = checks.every((c) => c.passed);
    return {
      facilityId,
      monitoringPeriodId,
      ready: passed,
      checks,
      incompleteRequestIds: incompleteRequests.map((r) => r.id).filter(Boolean),
      subjects: [
        ...frameworks.map((f) => ({
          id: f.id,
          type: 'FRAMEWORK_INSTANCE',
          label: f.label || f.name || f.id,
        })),
        ...models.map((m) => ({
          id: m.id,
          type: 'MODEL',
          label: m.label || m.name || m.id,
        })),
      ],
    };
  }

  async createAuditPackage(tenantId, facilityId, body) {
    this.assertWritesAllowed();
    await this.resolveAndApplyCredentials(tenantId);

    const result = await puroApiClient.createAuditPackage(facilityId, body);
    const auditPackageId = result?.id || result?.auditPackageId;

    const { rows } = await query(
      `INSERT INTO puro_audit_submissions
         (tenant_id, facility_id, monitoring_period_id, audit_package_id, status, subjects, payload)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)
       RETURNING *`,
      [
        tenantId,
        facilityId,
        body?.monitoringPeriodId || null,
        auditPackageId || null,
        result?.status || 'submitted',
        JSON.stringify(body?.subjects || []),
        JSON.stringify(result || {}),
      ],
    );

    return { puro: result, local: rows[0] };
  }

  async getAuditPackage(tenantId, id) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    const puro = await puroApiClient.getAuditPackage(id);

    await query(
      `UPDATE puro_audit_submissions
       SET status = $2, payload = $3::jsonb, last_polled_at = NOW(), updated_at = NOW()
       WHERE tenant_id = $1 AND audit_package_id = $4`,
      [tenantId, puro?.status || 'unknown', JSON.stringify(puro || {}), id],
    );

    return puro;
  }

  async listAuditPackages(tenantId, queryParams = {}) {
    this.assertEnabled();
    await this.resolveAndApplyCredentials(tenantId);
    return puroApiClient.listAuditPackages(queryParams);
  }

  async listLocalSubmissions(tenantId, facilityId) {
    const { rows } = await query(
      `SELECT * FROM puro_audit_submissions
       WHERE tenant_id = $1 AND ($2::text IS NULL OR facility_id = $2)
       ORDER BY created_at DESC
       LIMIT 50`,
      [tenantId, facilityId || null],
    );
    return rows;
  }

  _asArray(raw) {
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.items)) return raw.items;
    if (Array.isArray(raw?.data)) return raw.data;
    if (Array.isArray(raw?.nodes)) return raw.nodes;
    return [];
  }
}

const puroService = new PuroService();
export default puroService;
