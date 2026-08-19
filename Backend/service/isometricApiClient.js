/**
 * Isometric API Client Service
 * 
 * Handles all communication with Isometric's Certify and Registry APIs.
 * Provides dual-header authentication, Relay-style pagination, error handling,
 * and typed methods for all endpoints.
 * 
 * Certify API: /mrv/v0/ - Submit dMRV data (sources, datapoints, components, removals, GHG statements)
 * Registry API: /registry/v0/ - Query credits, projects, issuances, deliveries, retirements
 * 
 * @see https://docs.isometric.com/api-reference/introduction
 */

import { config as dotenvConfig } from 'dotenv';
import logger from '../logger.js';
import {
  resolveDemoProjectId,
  emptyIsometricListResponse,
} from './stakeholderDemoGuard.js';

dotenvConfig({ override: true });

class IsometricApiClient {
  constructor() {
    this.baseUrl = process.env.ISOMETRIC_API_BASE || 'https://api.sandbox.isometric.com';
    this.accessToken = process.env.ISOMETRIC_ACCESS_TOKEN;
    this.clientSecret = process.env.ISOMETRIC_CLIENT_SECRET;

    // API version paths
    this.certifyBase = '/mrv/v0';
    this.registryBase = '/registry/v0';

    if (!this.accessToken) {
      logger.warn('ISOMETRIC_ACCESS_TOKEN not set — API calls will fail until credentials are provided');
    }
    if (!this.clientSecret) {
      logger.warn('ISOMETRIC_CLIENT_SECRET not set — API calls will fail until credentials are provided');
    }

    logger.info(`Isometric API Client initialized: ${this.baseUrl}`);
  }

  /**
   * Apply per-tenant credentials resolved from the database.
   * Falls back to env vars if none provided.
   */
  applyCredentials({ accessToken, clientSecret, baseUrl } = {}) {
    if (accessToken) this.accessToken = accessToken;
    if (clientSecret) this.clientSecret = clientSecret;
    if (baseUrl) this.baseUrl = baseUrl;
  }

  // ============================================================================
  // RETRY LOGIC — Exponential backoff for transient failures
  // ============================================================================

  /**
   * Wrap an async function with exponential backoff retry logic.
   * Retries on network errors and transient HTTP errors (429, 500, 502, 503, 504).
   * Does NOT retry on 400/401/403/404/422 (client errors — retrying won't help).
   *
   * @param {Function} fn     - Async function to call
   * @param {number}   maxRetries - Max retry attempts (default: 3)
   * @returns {Promise<any>}
   */
  async _withRetry(fn, maxRetries = 3) {
    const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
    let lastError;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error;

        // Don't retry client errors (they won't succeed on retry)
        if (error.status && !RETRYABLE_STATUS.has(error.status)) {
          throw error;
        }

        // Don't retry on last attempt
        if (attempt >= maxRetries) {
          throw error;
        }

        // Exponential backoff: 1s, 2s, 4s
        const delayMs = Math.min(1000 * Math.pow(2, attempt), 8000);
        const jitter = Math.random() * 500;
        logger.warn(`⏳ Retrying after ${(delayMs + jitter).toFixed(0)}ms (attempt ${attempt + 1}/${maxRetries}): ${error.message || 'network error'}`);
        await new Promise(resolve => setTimeout(resolve, delayMs + jitter));
      }
    }

    throw lastError;
  }

  // ============================================================================
  // CORE HTTP METHODS
  // ============================================================================

  /**
   * Build authentication headers required for every Isometric API call
   * @param {string} [accessTokenOverride] - Optional override for the access token
   * @param {string} [clientSecretOverride] - Optional override for the client secret
   */
  _getHeaders(accessTokenOverride = null, clientSecretOverride = null) {
    const token = accessTokenOverride || this.accessToken;
    const secret = clientSecretOverride || this.clientSecret;

    if (!token) {
      throw new Error('Isometric access token is not configured. Please set ISOMETRIC_ACCESS_TOKEN or provide credentials.');
    }
    if (!secret) {
      throw new Error('Isometric client secret is not configured. Please set ISOMETRIC_CLIENT_SECRET or provide credentials.');
    }

    return {
      'Authorization': `Bearer ${token}`,
      'X-Client-Secret': secret,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
  }

  /**
   * Make a GET request to the Isometric API (with automatic retry on transient failures)
   */
  async _get(path, params = {}, options = {}) {
    const demoProjectId = resolveDemoProjectId(path, params);
    if (demoProjectId) {
      logger.info(`Stakeholder demo project ${demoProjectId} — skipping Isometric GET ${path}`);
      return emptyIsometricListResponse();
    }

    return this._withRetry(async () => {
      const url = new URL(`${this.baseUrl}${path}`);
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          url.searchParams.append(key, String(value));
        }
      });

      const headers = this._getHeaders(options.accessToken, options.clientSecret);

      logger.info(`Isometric GET: ${url.pathname}${url.search}`);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch(url.toString(), {
          method: 'GET',
          headers,
          signal: controller.signal,
        });
        clearTimeout(timeout);

        const data = await response.json().catch(() => null);

        if (!response.ok) {
          const error = new Error(`Isometric API Error: ${response.status} ${response.statusText}`);
          error.status = response.status;
          error.body = data;
          logger.error(`❌ Isometric GET ${path} failed: ${response.status} | Body: ${JSON.stringify(data)}`);
          throw error;
        }

        logger.info(`✅ Isometric GET ${path}: ${response.status}`);
        return data;
      } catch (error) {
        clearTimeout(timeout);
        if (!error.status) {
          logger.error(`❌ Isometric GET ${path} network error: ${error.message}`);
        }
        throw error;
      }
    });
  }

  /**
   * Make a POST request to the Isometric API (with automatic retry on transient failures)
   */
  async _post(path, body = {}, options = {}) {
    return this._withRetry(async () => {
      const url = `${this.baseUrl}${path}`;
      const headers = this._getHeaders(options.accessToken, options.clientSecret);

      logger.info(`Isometric POST: ${path}`);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        const data = await response.json().catch(() => null);

        if (!response.ok) {
          const error = new Error(`Isometric API Error: ${response.status} ${response.statusText}`);
          error.status = response.status;
          error.body = data;
          logger.error(`❌ Isometric POST ${path} failed: ${response.status} | Body: ${JSON.stringify(data)}`);
          throw error;
        }

        logger.info(`✅ Isometric POST ${path}: ${response.status}`);
        return data;
      } catch (error) {
        clearTimeout(timeout);
        if (!error.status) {
          logger.error(`❌ Isometric POST ${path} network error: ${error.message}`);
        }
        throw error;
      }
    });
  }

  /**
   * Make a PATCH request to the Isometric API (with automatic retry on transient failures)
   */
  async _patch(path, body = {}, options = {}) {
    return this._withRetry(async () => {
      const url = `${this.baseUrl}${path}`;
      const headers = this._getHeaders(options.accessToken, options.clientSecret);

      logger.info(`Isometric PATCH: ${path}`);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch(url, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        const data = await response.json().catch(() => null);

        if (!response.ok) {
          const error = new Error(`Isometric API Error: ${response.status} ${response.statusText}`);
          error.status = response.status;
          error.body = data;
          logger.error(`❌ Isometric PATCH ${path} failed: ${response.status} | Body: ${JSON.stringify(data)}`);
          throw error;
        }

        logger.info(`✅ Isometric PATCH ${path}: ${response.status}`);
        return data;
      } catch (error) {
        clearTimeout(timeout);
        if (!error.status) {
          logger.error(`❌ Isometric PATCH ${path} network error: ${error.message}`);
        }
        throw error;
      }
    });
  }

  /**
   * Make a DELETE request to the Isometric API
   */
  async _delete(path, options = {}) {
    const url = `${this.baseUrl}${path}`;
    const headers = this._getHeaders(options.accessToken, options.clientSecret);

    logger.info(`📤 Isometric DELETE: ${path}`);

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      const response = await fetch(url, {
        method: 'DELETE',
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (response.status === 204) {
        logger.info(`✅ Isometric DELETE ${path}: 204 No Content`);
        return null;
      }

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        const error = new Error(`Isometric API Error: ${response.status} ${response.statusText}`);
        error.status = response.status;
        error.body = data;
        logger.error(`❌ Isometric DELETE ${path} failed: ${response.status} | Body: ${JSON.stringify(data)}`);
        throw error;
      }

      logger.info(`✅ Isometric DELETE ${path}: ${response.status}`);
      return data;
    } catch (error) {
      if (!error.status) {
        logger.error(`❌ Isometric DELETE ${path} network error: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Upload a file to a presigned URL (used for source document uploads)
   */
  async _uploadToPresignedUrl(presignedUrl, fileBuffer, contentType) {
    logger.info(`📤 Uploading file to presigned URL (${contentType})`);

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120000); // 2min for file uploads
      const response = await fetch(presignedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        body: fileBuffer,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`Upload failed: ${response.status} ${response.statusText}`);
      }

      logger.info(`✅ File uploaded successfully`);
      return true;
    } catch (error) {
      logger.error(`❌ File upload error: ${error.message}`);
      throw error;
    }
  }

  // ============================================================================
  // PAGINATION HELPER (Relay-style cursor pagination)
  // ============================================================================

  /**
   * Fetch all pages of a paginated endpoint
   * @param {Function} fetchFn - Function that takes pagination params and returns a page
   * @param {number} [maxPages=10] - Max number of pages to fetch
   */
  async _fetchAllPages(fetchFn, maxPages = 10) {
    const allNodes = [];
    let cursor = null;
    let page = 0;

    while (page < maxPages) {
      const result = await fetchFn(cursor);
      if (result.nodes) {
        allNodes.push(...result.nodes);
      }
      if (!result.page_info?.has_next_page) {
        break;
      }
      cursor = result.page_info.end_cursor;
      page++;
    }

    return {
      nodes: allNodes,
      total_count: allNodes.length,
    };
  }

  // ============================================================================
  // CONNECTION TEST
  // ============================================================================

  /**
   * Test connection to Isometric API by fetching the current organisation
   * @param {Object} [credentials] - Optional credential overrides
   */
  async testConnection(credentials = {}) {
    try {
      const options = {
        accessToken: credentials.accessToken,
        clientSecret: credentials.clientSecret,
      };

      const org = await this._get(`${this.registryBase}/organisation`, {}, options);
      logger.info(`✅ Isometric connection verified: ${org.name} (${org.id})`);
      return {
        success: true,
        organisation: org,
        message: `Connected to ${org.name}`,
      };
    } catch (error) {
      logger.error(`❌ Isometric connection test failed: ${error.message}`);
      return {
        success: false,
        organisation: null,
        message: error.body?.detail?.[0]?.msg || error.message || 'Connection failed',
      };
    }
  }

  /**
   * Get the current supplier info (for Supplier accounts)
   */
  async getCurrentSupplier(options = {}) {
    return this._get(`${this.registryBase}/supplier`, {}, options);
  }

  // ============================================================================
  // REGISTRY API - Projects
  // ============================================================================

  async getProjects(params = {}, options = {}) {
    return this._get(`${this.registryBase}/projects`, params, options);
  }

  async getProject(projectId, options = {}) {
    return this._get(`${this.registryBase}/projects/${projectId}`, {}, options);
  }

  async getProjectDocuments(projectId, params = {}, options = {}) {
    return this._get(`${this.registryBase}/projects/${projectId}/documents`, params, options);
  }

  async getSupplierProjects(supplierId, params = {}, options = {}) {
    return this._get(`${this.registryBase}/suppliers/${supplierId}/projects`, params, options);
  }

  // ============================================================================
  // REGISTRY API - Suppliers
  // ============================================================================

  async getSuppliers(params = {}, options = {}) {
    return this._get(`${this.registryBase}/suppliers`, params, options);
  }

  async getSupplier(supplierId, options = {}) {
    return this._get(`${this.registryBase}/suppliers/${supplierId}`, {}, options);
  }

  // ============================================================================
  // REGISTRY API - Issuances
  // ============================================================================

  async getIssuances(params = {}, options = {}) {
    return this._get(`${this.registryBase}/issuances`, params, options);
  }

  async getIssuance(issuanceId, options = {}) {
    return this._get(`${this.registryBase}/issuances/${issuanceId}`, {}, options);
  }

  async getIssuanceCreditBatches(issuanceId, options = {}) {
    return this._get(`${this.registryBase}/issuances/${issuanceId}/credit_batches`, {}, options);
  }

  async getSupplierIssuances(supplierId, params = {}, options = {}) {
    return this._get(`${this.registryBase}/suppliers/${supplierId}/issuances`, params, options);
  }

  // ============================================================================
  // REGISTRY API - Credit Batches and Balance
  // ============================================================================

  async getCreditBatch(batchId, options = {}) {
    return this._get(`${this.registryBase}/credit_batches/${batchId}`, {}, options);
  }

  async getOrganisationCreditBalance(orgId, options = {}) {
    return this._get(`${this.registryBase}/organisations/${orgId}/credit_balance`, {}, options);
  }

  async getOrganisationCreditBatches(orgId, params = {}, options = {}) {
    return this._get(`${this.registryBase}/organisations/${orgId}/credit_batches`, params, options);
  }

  // ============================================================================
  // REGISTRY API - Orders
  // ============================================================================

  async getOrder(orderId, options = {}) {
    return this._get(`${this.registryBase}/orders/${orderId}`, {}, options);
  }

  async getOrganisationOrders(orgId, params = {}, options = {}) {
    return this._get(`${this.registryBase}/organisations/${orgId}/orders`, params, options);
  }

  async getSupplierOrders(supplierId, params = {}, options = {}) {
    return this._get(`${this.registryBase}/suppliers/${supplierId}/orders`, params, options);
  }

  async getOrderDeliveries(orderId, params = {}, options = {}) {
    return this._get(`${this.registryBase}/orders/${orderId}/deliveries`, params, options);
  }

  // ============================================================================
  // REGISTRY API - Deliveries
  // ============================================================================

  async getDeliveries(params = {}, options = {}) {
    return this._get(`${this.registryBase}/deliveries`, params, options);
  }

  async getDelivery(deliveryId, options = {}) {
    return this._get(`${this.registryBase}/deliveries/${deliveryId}`, {}, options);
  }

  async getDeliveryCreditBatches(deliveryId, options = {}) {
    return this._get(`${this.registryBase}/deliveries/${deliveryId}/credit_batches`, {}, options);
  }

  async createDelivery(body, options = {}) {
    return this._post(`${this.registryBase}/deliveries`, body, options);
  }

  async getSupplierDeliveries(supplierId, params = {}, options = {}) {
    return this._get(`${this.registryBase}/suppliers/${supplierId}/deliveries`, params, options);
  }

  // ============================================================================
  // REGISTRY API - Retirements
  // ============================================================================

  async getRetirements(params = {}, options = {}) {
    return this._get(`${this.registryBase}/retirements`, params, options);
  }

  async getRetirement(retirementId, options = {}) {
    return this._get(`${this.registryBase}/retirements/${retirementId}`, {}, options);
  }

  async getRetirementCreditBatches(retirementId, options = {}) {
    return this._get(`${this.registryBase}/retirements/${retirementId}/credit_batches`, {}, options);
  }

  async createRetirement(body, options = {}) {
    return this._post(`${this.registryBase}/retirements`, body, options);
  }

  async createRetirementFromOldest(body, options = {}) {
    return this._post(`${this.registryBase}/retirements/from_oldest_credits`, body, options);
  }

  // ============================================================================
  // REGISTRY API - Transfers
  // ============================================================================

  async createTransfer(body, options = {}) {
    return this._post(`${this.registryBase}/transfers`, body, options);
  }

  async getTransfer(transferId, options = {}) {
    return this._get(`${this.registryBase}/transfers/${transferId}`, {}, options);
  }

  async getTransferCreditBatches(transferId, options = {}) {
    return this._get(`${this.registryBase}/transfers/${transferId}/credit_batches`, {}, options);
  }

  async getTransferees(params = {}, options = {}) {
    return this._get(`${this.registryBase}/transferees`, params, options);
  }

  async getBeneficiaries(params = {}, options = {}) {
    return this._get(`${this.registryBase}/beneficiaries`, params, options);
  }

  async getTransfers(params = {}, options = {}) {
    return this._get(`${this.registryBase}/transfers`, params, options);
  }

  async getStripeConfig(options = {}) {
    return this._get(`${this.registryBase}/stripe/config`, {}, options);
  }

  async createStripeCheckout(body, options = {}) {
    return this._post(`${this.registryBase}/stripe/checkout`, body, options);
  }

  // ============================================================================
  // CERTIFY API - Project Design (DORMANT)
  // ----------------------------------------------------------------------------
  // The 62-item project design questionnaire is not yet exposed through a
  // documented Isometric Certify endpoint. These methods are wired against the
  // proposed paths so that, the moment Isometric publishes them and we flip
  // `ISOMETRIC_DESIGN_SYNC=true`, outbound sync starts working without a
  // deploy. Until then, calls will surface a 404 / 405 / network error which
  // projectDesignController.js catches and records as `last_sync_error`.
  // ============================================================================

  async listProjectDesignItems(projectId, params = {}, options = {}) {
    return this._get(`${this.certifyBase}/projects/${projectId}/project_design_items`, params, options);
  }

  async createProjectDesignSubmission(body, options = {}) {
    return this._post(`${this.certifyBase}/project_design_submissions`, body, options);
  }

  async updateProjectDesignSubmission(submissionId, body, options = {}) {
    return this._patch(`${this.certifyBase}/project_design_submissions/${submissionId}`, body, options);
  }

  // ============================================================================
  // CERTIFY API - Sources
  // ============================================================================

  async getSources(params = {}, options = {}) {
    return this._get(`${this.certifyBase}/sources`, params, options);
  }

  async getSource(sourceId, options = {}) {
    return this._get(`${this.certifyBase}/sources/${sourceId}`, {}, options);
  }

  async createSource(body, options = {}) {
    return this._post(`${this.certifyBase}/sources`, body, options);
  }

  async deleteSource(sourceId, options = {}) {
    return this._delete(`${this.certifyBase}/sources/${sourceId}`, options);
  }

  async getSignedUploadUrl(sourceId, options = {}) {
    return this._post(`${this.certifyBase}/sources/${sourceId}/signed_upload_url`, {}, options);
  }

  // ============================================================================
  // CERTIFY API - Datapoints
  // ============================================================================

  async getDatapoints(params = {}, options = {}) {
    return this._get(`${this.certifyBase}/datapoints`, params, options);
  }

  async getDatapoint(datapointId, options = {}) {
    return this._get(`${this.certifyBase}/datapoints/${datapointId}`, {}, options);
  }

  async createDatapoint(body, options = {}) {
    return this._post(`${this.certifyBase}/datapoints`, body, options);
  }

  async updateDatapoint(datapointId, body, options = {}) {
    return this._patch(`${this.certifyBase}/datapoints/${datapointId}`, body, options);
  }

  async deleteDatapoint(datapointId, options = {}) {
    return this._delete(`${this.certifyBase}/datapoints/${datapointId}`, options);
  }

  // ============================================================================
  // CERTIFY API - Component Blueprints
  // ============================================================================

  async getComponentBlueprints(params = {}, options = {}) {
    return this._get(`${this.certifyBase}/component_blueprints`, params, options);
  }

  async getComponentBlueprint(key, options = {}) {
    return this._get(`${this.certifyBase}/component_blueprints/${key}`, {}, options);
  }

  // ============================================================================
  // CERTIFY API - Components
  // ============================================================================

  async getComponents(params = {}, options = {}) {
    return this._get(`${this.certifyBase}/components`, params, options);
  }

  async getComponent(componentId, options = {}) {
    return this._get(`${this.certifyBase}/components/${componentId}`, {}, options);
  }

  async createComponent(body, options = {}) {
    return this._post(`${this.certifyBase}/components`, body, options);
  }

  /**
   * Create a project-scoped component (appears in "Project emissions" on the Certify dashboard).
   * POST /mrv/v0/project_components
   * @param {object} body - { allocation_strategy, component_data: { ...CreateComponentRequest } }
   */
  async createProjectComponent(body, options = {}) {
    return this._post(`${this.certifyBase}/project_components`, body, options);
  }

  async updateComponent(componentId, body, options = {}) {
    return this._patch(`${this.certifyBase}/components/${componentId}`, body, options);
  }

  async deleteComponent(componentId, options = {}) {
    return this._delete(`${this.certifyBase}/components/${componentId}`, options);
  }

  // ============================================================================
  // CERTIFY API - Removal Templates
  // ============================================================================

  async getRemovalTemplates(projectId, params = {}, options = {}) {
    return this._get(`${this.certifyBase}/projects/${projectId}/removal_templates`, params, options);
  }

  async getRemovalTemplate(projectId, templateId, options = {}) {
    return this._get(`${this.certifyBase}/projects/${projectId}/removal_templates/${templateId}`, {}, options);
  }

  // ============================================================================
  // CERTIFY API - Removals
  // ============================================================================

  async getRemovals(params = {}, options = {}) {
    return this._get(`${this.certifyBase}/removals`, params, options);
  }

  async getRemoval(removalId, options = {}) {
    return this._get(`${this.certifyBase}/removals/${removalId}`, {}, options);
  }

  async createRemoval(body, options = {}) {
    return this._post(`${this.certifyBase}/removals`, body, options);
  }

  async updateRemoval(removalId, body, options = {}) {
    return this._patch(`${this.certifyBase}/removals/${removalId}`, body, options);
  }

  /**
   * Delete a draft GHG entry. Prefer /ghg_entries (current); fall back to
   * deprecated /removals if needed. Isometric rejects non-draft entries.
   */
  async deleteRemoval(removalId, options = {}) {
    try {
      return await this._delete(`${this.certifyBase}/ghg_entries/${removalId}`, options);
    } catch (err) {
      if (err?.status === 404 || err?.status === 405) {
        return this._delete(`${this.certifyBase}/removals/${removalId}`, options);
      }
      throw err;
    }
  }

  async getRemovalComponents(removalId, options = {}) {
    // Certify API list endpoint for removal component attributions
    // ("/components" returns 404 in current API shape).
    return this._get(`${this.certifyBase}/removals/${removalId}/component_attributions`, { first: 50 }, options);
  }

  async updateRemovalComponents(removalId, body, options = {}) {
    // Correct Isometric endpoint: /component_attributions (NOT /components)
    // See: https://docs.isometric.com/api-reference/certify/patch-removal-components
    return this._patch(`${this.certifyBase}/removals/${removalId}/component_attributions`, body, options);
  }

  // ============================================================================
  // CERTIFY API - GHG Statements
  // ============================================================================

  async getGhgStatements(params = {}, options = {}) {
    return this._get(`${this.certifyBase}/ghg_statements`, params, options);
  }

  async getGhgStatement(statementId, options = {}) {
    return this._get(`${this.certifyBase}/ghg_statements/${statementId}`, {}, options);
  }

  async createGhgStatement(body, options = {}) {
    return this._post(`${this.certifyBase}/ghg_statements`, body, options);
  }

  async submitGhgStatement(statementId, body = {}, options = {}) {
    return this._post(`${this.certifyBase}/ghg_statements/${statementId}/submit`, body, options);
  }

  /**
   * Not supported by Isometric Certify OpenAPI (only GET on /ghg_statements/{id}).
   * Kept for callers that still invoke it — always throws 405-equivalent.
   */
  async deleteGhgStatement(statementId, options = {}) {
    const err = new Error(
      'Isometric does not support DELETE /ghg_statements/{id}. Delete draft GHG entries instead.',
    );
    err.status = 405;
    err.body = { detail: 'Method Not Allowed' };
    throw err;
  }

  async createGhgStatementComponent(body, options = {}) {
    return this._post(`${this.certifyBase}/ghg_statement_components`, body, options);
  }

  // ============================================================================
  // CERTIFY API - Projects (Certify-side)
  // ============================================================================

  /**
   * List Certify projects for the authenticated organisation.
   * Always walks Relay pages (Isometric default page size is 10, max first=50).
   */
  async getCertifyProjects(params = {}, options = {}) {
    const pageSize = Math.min(
      50,
      Math.max(1, Number(params.first) || 50),
    );
    // Caller already paginating manually — return a single page.
    if (params.after != null || params.before != null || params.last != null) {
      return this._get(`${this.certifyBase}/projects`, { ...params, first: pageSize }, options);
    }

    return this._fetchAllPages(
      (cursor) =>
        this._get(
          `${this.certifyBase}/projects`,
          {
            first: pageSize,
            ...(cursor ? { after: cursor } : {}),
          },
          options,
        ),
      Number(params.maxPages) || 20,
    );
  }

  async getCertifyProject(projectId, options = {}) {
    return this._get(`${this.certifyBase}/projects/${projectId}`, {}, options);
  }

  async getCertifyOrganisation(options = {}) {
    return this._get(`${this.certifyBase}/organisation`, {}, options);
  }

  // ============================================================================
  // CERTIFY API - Storage Locations
  // ============================================================================

  async getStorageLocations(projectId, params = {}, options = {}) {
    return this._get(`${this.certifyBase}/projects/${projectId}/storage_locations`, params, options);
  }

  async createStorageLocation(projectId, body, options = {}) {
    return this._post(`${this.certifyBase}/projects/${projectId}/storage_locations`, body, options);
  }

  // ============================================================================
  // CERTIFY API - Measurement Locations
  // ============================================================================

  async getMeasurementLocations(params = {}, options = {}) {
    return this._get(`${this.certifyBase}/measurement_locations`, params, options);
  }

  async createMeasurementLocation(body, options = {}) {
    return this._post(`${this.certifyBase}/measurement_locations`, body, options);
  }

  // ============================================================================
  // CERTIFY API - Sensors
  // ============================================================================

  async getSensors(params = {}, options = {}) {
    return this._get(`${this.certifyBase}/sensors`, params, options);
  }

  async createSensor(body, options = {}) {
    return this._post(`${this.certifyBase}/sensors`, body, options);
  }

  // ============================================================================
  // CERTIFY API - Monitoring
  // ============================================================================

  async getMonitoringRequirements(projectId, params = {}, options = {}) {
    return this._get(`${this.certifyBase}/projects/${projectId}/monitoring_requirements`, params, options);
  }

  async createMonitoringSubmission(body, options = {}) {
    return this._post(`${this.certifyBase}/monitoring_submissions`, body, options);
  }

  // ============================================================================
  // CERTIFY API - Data Uploads
  // ============================================================================

  async createDataUploadSubmission(body, options = {}) {
    return this._post(`${this.certifyBase}/data_upload_submissions`, body, options);
  }

  async getDataUploadSubmissions(params = {}, options = {}) {
    return this._get(`${this.certifyBase}/data_upload_submissions`, params, options);
  }

  // ============================================================================
  // CERTIFY API - Feedstock
  // ============================================================================

  async getFeedstockTypes(params = {}, options = {}) {
    return this._get(`${this.certifyBase}/feedstock_types`, params, options);
  }

  async createFeedstockBatch(body, options = {}) {
    return this._post(`${this.certifyBase}/feedstock_batches`, body, options);
  }

  // ============================================================================
  // CERTIFY API - Labels
  // ============================================================================

  async getLabels(params = {}, options = {}) {
    return this._get(`${this.certifyBase}/labels`, params, options);
  }

  async createLabel(body, options = {}) {
    return this._post(`${this.certifyBase}/labels`, body, options);
  }
}

// Export singleton instance
const isometricClient = new IsometricApiClient();
export default isometricClient;
