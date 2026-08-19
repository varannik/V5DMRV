/**
 * Puro.earth dMRV Connect API Client
 *
 * Backend-only HTTP client for https://api.portal.puro.earth
 * Auth: Bearer pcs_… (partner redeem only) or poa_… (all other calls)
 *
 * @see https://docs.api.puro.earth/dmrv/overview
 */

import { config as dotenvConfig } from 'dotenv';
import logger from '../logger.js';

dotenvConfig({ override: true });

const DEFAULT_BASE = 'https://api.portal.puro.earth';
const RETRYABLE = new Set([429, 500, 502, 503, 504]);

class PuroApiClient {
  constructor() {
    this.baseUrl = (process.env.PURO_API_BASE || DEFAULT_BASE).replace(/\/$/, '');
    this.partnerClientSecret = process.env.PURO_PARTNER_CLIENT_SECRET || '';
    this.accessToken = process.env.PURO_ACCESS_TOKEN || '';
    this.apiRoot = '/v0';
    logger.info(`Puro API Client initialized: ${this.baseUrl}`);
  }

  applyCredentials({ partnerClientSecret, accessToken, baseUrl } = {}) {
    if (partnerClientSecret != null) this.partnerClientSecret = partnerClientSecret;
    if (accessToken != null) this.accessToken = accessToken;
    if (baseUrl) this.baseUrl = String(baseUrl).replace(/\/$/, '');
  }

  clearAccessToken() {
    this.accessToken = '';
  }

  async _withRetry(fn, maxRetries = 3) {
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error;
        if (error.status && !RETRYABLE.has(error.status)) throw error;
        if (attempt >= maxRetries) throw error;
        const delayMs = Math.min(1000 * 2 ** attempt, 8000) + Math.random() * 500;
        logger.warn(`Puro retry in ${delayMs.toFixed(0)}ms (attempt ${attempt + 1}): ${error.message}`);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
    throw lastError;
  }

  _headers(token, { json = true, multipart = false } = {}) {
    if (!token) {
      throw new Error('Puro access token is not configured');
    }
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    // Omit Content-Type when there is no JSON body (Partner secret probe is an empty POST).
    if (json && !multipart) headers['Content-Type'] = 'application/json';
    return headers;
  }

  async _request(method, path, { token, body, query, multipart } = {}) {
    const bearer = token || this.accessToken;
    const url = new URL(`${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`);
    if (query && typeof query === 'object') {
      for (const [k, v] of Object.entries(query)) {
        if (v != null && v !== '') url.searchParams.set(k, String(v));
      }
    }

    const hasJsonBody = body !== undefined && !multipart;
    const headers = this._headers(bearer, {
      json: hasJsonBody,
      multipart: Boolean(multipart),
    });
    // form-data (Node) supplies its own Content-Type with boundary
    if (multipart && body && typeof body.getHeaders === 'function') {
      delete headers['Content-Type'];
      Object.assign(headers, body.getHeaders());
    }

    const init = { method, headers };
    if (body !== undefined) {
      init.body = multipart ? body : JSON.stringify(body);
    }

    return this._withRetry(async () => {
      const res = await fetch(url.toString(), init);
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      if (!res.ok) {
        const err = new Error(
          data?.message || data?.title || data?.detail || `Puro API Error: ${res.status}`,
        );
        err.status = res.status;
        err.body = data;
        throw err;
      }
      return data;
    });
  }

  // --------------------------------------------------------------------------
  // Auth (Partner)
  // --------------------------------------------------------------------------

  /**
   * Redeem Supplier authorization code → Partner Access Token (poa_…).
   * Use Partner Client Secret (pcs_…) as Bearer.
   * Empty body: valid pcs_ typically returns 400; invalid returns 401.
   */
  async createPartnerAccessToken(authorizationCode, partnerClientSecret) {
    const secret = partnerClientSecret || this.partnerClientSecret;
    const body =
      authorizationCode != null && String(authorizationCode).trim()
        ? { authorizationCode: String(authorizationCode).trim() }
        : undefined;
    return this._request('POST', `${this.apiRoot}/partners/auth/access-tokens`, {
      token: secret,
      body,
    });
  }

  /**
   * Single un-retried round trip used by connection tests.
   *
   * Retries and thrown errors are deliberately avoided so the caller can tell
   * "Puro is unreachable" apart from "Puro rejected these credentials".
   *
   * @returns {{ reachable: boolean, authenticated: boolean, status: number,
   *             latencyMs: number, body: any, error: string|null }}
   */
  async probeConnection(token, { timeoutMs = 15000 } = {}) {
    const startedAt = Date.now();
    try {
      const res = await fetch(`${this.baseUrl}${this.apiRoot}/facilities`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await res.text();
      let body = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = text;
      }
      return {
        reachable: true,
        authenticated: res.ok,
        status: res.status,
        latencyMs: Date.now() - startedAt,
        body,
        error: res.ok ? null : body?.message || body?.title || `HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        reachable: false,
        authenticated: false,
        status: 0,
        latencyMs: Date.now() - startedAt,
        body: null,
        error: err.name === 'TimeoutError' ? `Puro API timed out after ${timeoutMs}ms` : err.message,
      };
    }
  }

  /**
   * Probe Partner Client Secret validity (empty redeem body).
   * @returns {{ valid: boolean, status: number, body?: any }}
   */
  async validatePartnerClientSecret(partnerClientSecret) {
    const secret = partnerClientSecret || this.partnerClientSecret;
    try {
      await this._request('POST', `${this.apiRoot}/partners/auth/access-tokens`, {
        token: secret,
        body: undefined,
      });
      // Unexpected success without code
      return { valid: true, status: 200 };
    } catch (err) {
      if (err.status === 400) return { valid: true, status: 400, body: err.body };
      if (err.status === 401) return { valid: false, status: 401, body: err.body };
      throw err;
    }
  }

  // --------------------------------------------------------------------------
  // Facilities
  // --------------------------------------------------------------------------

  listFacilities(query = {}) {
    return this._request('GET', `${this.apiRoot}/facilities`, { query });
  }

  getFacility(facilityId) {
    return this._request('GET', `${this.apiRoot}/facilities/${facilityId}`);
  }

  // --------------------------------------------------------------------------
  // Monitoring periods
  // --------------------------------------------------------------------------

  listMonitoringPeriods(query = {}) {
    return this._request('GET', `${this.apiRoot}/monitoring-periods`, { query });
  }

  getMonitoringPeriod(id) {
    return this._request('GET', `${this.apiRoot}/monitoring-periods/${id}`);
  }

  createMonitoringPeriod(body) {
    return this._request('POST', `${this.apiRoot}/monitoring-periods`, { body });
  }

  updateMonitoringPeriod(id, body) {
    return this._request('PATCH', `${this.apiRoot}/monitoring-periods/${id}`, { body });
  }

  deleteMonitoringPeriod(id) {
    return this._request('DELETE', `${this.apiRoot}/monitoring-periods/${id}`);
  }

  duplicateMonitoringPeriod(id, body) {
    return this._request('POST', `${this.apiRoot}/monitoring-periods/${id}/duplicate`, { body });
  }

  // --------------------------------------------------------------------------
  // Frameworks
  // --------------------------------------------------------------------------

  listFrameworks(query = {}) {
    return this._request('GET', `${this.apiRoot}/frameworks`, { query });
  }

  getFramework(id) {
    return this._request('GET', `${this.apiRoot}/frameworks/${id}`);
  }

  createFrameworkInstance(monitoringPeriodId, body) {
    return this._request('POST', `${this.apiRoot}/monitoring-periods/${monitoringPeriodId}/framework-instances`, {
      body,
    });
  }

  listFrameworkInstances(query = {}) {
    return this._request('GET', `${this.apiRoot}/framework-instances`, { query });
  }

  getFrameworkInstance(id) {
    return this._request('GET', `${this.apiRoot}/framework-instances/${id}`);
  }

  deleteFrameworkInstance(id) {
    return this._request('DELETE', `${this.apiRoot}/framework-instances/${id}`);
  }

  // --------------------------------------------------------------------------
  // Documents
  // --------------------------------------------------------------------------

  listDocuments(query = {}) {
    return this._request('GET', `${this.apiRoot}/documents`, { query });
  }

  getDocument(id) {
    return this._request('GET', `${this.apiRoot}/documents/${id}`);
  }

  createDocumentInstance(body) {
    return this._request('POST', `${this.apiRoot}/document-instances`, { body });
  }

  listDocumentInstances(query = {}) {
    return this._request('GET', `${this.apiRoot}/document-instances`, { query });
  }

  getDocumentInstance(id) {
    return this._request('GET', `${this.apiRoot}/document-instances/${id}`);
  }

  listEvidenceTemplates(query = {}) {
    return this._request('GET', `${this.apiRoot}/evidence-templates`, { query });
  }

  getEvidenceTemplate(id) {
    return this._request('GET', `${this.apiRoot}/evidence-templates/${id}`);
  }

  // --------------------------------------------------------------------------
  // Expected fields & models
  // --------------------------------------------------------------------------

  createExpectedField(body) {
    return this._request('POST', `${this.apiRoot}/expected-fields`, { body });
  }

  listExpectedFields(query = {}) {
    return this._request('GET', `${this.apiRoot}/expected-fields`, { query });
  }

  getExpectedField(id) {
    return this._request('GET', `${this.apiRoot}/expected-fields/${id}`);
  }

  updateExpectedField(id, body) {
    return this._request('PATCH', `${this.apiRoot}/expected-fields/${id}`, { body });
  }

  deleteExpectedField(id) {
    return this._request('DELETE', `${this.apiRoot}/expected-fields/${id}`);
  }

  listModelTemplates(query = {}) {
    return this._request('GET', `${this.apiRoot}/model-templates`, { query });
  }

  createModel(monitoringPeriodId, body) {
    return this._request('POST', `${this.apiRoot}/monitoring-periods/${monitoringPeriodId}/models`, {
      body,
    });
  }

  listModels(monitoringPeriodId) {
    return this._request('GET', `${this.apiRoot}/monitoring-periods/${monitoringPeriodId}/models`);
  }

  getModel(id) {
    return this._request('GET', `${this.apiRoot}/models/${id}`);
  }

  updateModel(id, body) {
    return this._request('PATCH', `${this.apiRoot}/models/${id}`, { body });
  }

  deleteModel(id) {
    return this._request('DELETE', `${this.apiRoot}/models/${id}`);
  }

  // --------------------------------------------------------------------------
  // Evidence requests, values, batches
  // --------------------------------------------------------------------------

  createEvidenceRequest(body) {
    return this._request('POST', `${this.apiRoot}/evidence-requests`, { body });
  }

  listEvidenceRequests(query = {}) {
    return this._request('GET', `${this.apiRoot}/evidence-requests`, { query });
  }

  getEvidenceRequest(id) {
    return this._request('GET', `${this.apiRoot}/evidence-requests/${id}`);
  }

  updateEvidenceRequest(id, body) {
    return this._request('PATCH', `${this.apiRoot}/evidence-requests/${id}`, { body });
  }

  deleteEvidenceRequest(id) {
    return this._request('DELETE', `${this.apiRoot}/evidence-requests/${id}`);
  }

  /**
   * Upload evidence file (multipart). Pass a FormData instance from the service layer.
   */
  uploadEvidence(evidenceRequestId, formData) {
    return this._request('POST', `${this.apiRoot}/evidence-requests/${evidenceRequestId}/evidence`, {
      body: formData,
      multipart: true,
    });
  }

  createExpectedFieldValue(evidenceRequestId, body) {
    return this._request('POST', `${this.apiRoot}/evidence-requests/${evidenceRequestId}/values`, {
      body,
    });
  }

  listExpectedFieldValues(query = {}) {
    return this._request('GET', `${this.apiRoot}/expected-field-values`, { query });
  }

  getExpectedFieldValue(id) {
    return this._request('GET', `${this.apiRoot}/expected-field-values/${id}`);
  }

  updateExpectedFieldValue(id, body) {
    return this._request('PATCH', `${this.apiRoot}/expected-field-values/${id}`, { body });
  }

  deleteExpectedFieldValue(id) {
    return this._request('DELETE', `${this.apiRoot}/expected-field-values/${id}`);
  }

  createBatch(monitoringPeriodId) {
    return this._request('POST', `${this.apiRoot}/monitoring-periods/${monitoringPeriodId}/batches`, {
      body: {},
    });
  }

  listBatchItems(evidenceRequestId) {
    return this._request('GET', `${this.apiRoot}/evidence-requests/${evidenceRequestId}/batch-items`);
  }

  deleteBatch(id) {
    return this._request('DELETE', `${this.apiRoot}/batches/${id}`);
  }

  // --------------------------------------------------------------------------
  // Audit packages
  // --------------------------------------------------------------------------

  createAuditPackage(facilityId, body) {
    return this._request('POST', `${this.apiRoot}/facilities/${facilityId}/audit-packages`, { body });
  }

  listAuditPackages(query = {}) {
    return this._request('GET', `${this.apiRoot}/audit-packages`, { query });
  }

  getAuditPackage(id) {
    return this._request('GET', `${this.apiRoot}/audit-packages/${id}`);
  }

  listAuditReports(query = {}) {
    return this._request('GET', `${this.apiRoot}/audit-reports`, { query });
  }

  getAuditReport(id) {
    return this._request('GET', `${this.apiRoot}/audit-reports/${id}`);
  }
}

const puroApiClient = new PuroApiClient();
export default puroApiClient;
