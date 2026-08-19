/**
 * Isometric API Service
 * 
 * Frontend service for communicating with the Isometric integration endpoints
 * on our backend. All calls go through our backend which proxies to Isometric.
 */

import apiClient from '../schema';

// ============================================================================
// TYPES
// ============================================================================

export interface IsometricOrganisation {
  id: string;
  name: string;
  domain?: string;
}

export interface IsometricSupplier {
  id: string;
  name?: string;
  organisation?: IsometricOrganisation;
}

export interface IsometricProject {
  id: string;
  name: string;
  supplier?: IsometricSupplier;
  status?: string;
  location?: {
    country_code: string;
    country_name: string;
    latitude: number;
    longitude: number;
    description?: string;
  };
  pathway?: string;
  crediting_periods?: any[];
  credits_issued?: any;
  credits_retired?: any;
}

export interface IsometricCreditQuantity {
  credits: number;
  credit_kgs: number;
}

export interface IsometricCreditBatch {
  id: string;
  serial_number: string;
  status: 'active' | 'split' | 'retired';
  size: IsometricCreditQuantity;
  issued_at: string;
  retired_at?: string;
  delivered_at?: string;
  sequestered_on: string;
  country_of_issue: string;
  supplier_id: string;
  project_id: string;
  owner: IsometricOrganisation;
  carbon_removal_data?: {
    gross_carbon_removed_kg: number;
    net_carbon_removed_kg: number;
    emissions_kg: number;
    counterfactuals_kg: number;
    losses_kg: number;
  };
}

export interface IsometricIssuance {
  id: string;
  issued_at: string;
  supplier: IsometricSupplier;
  project_id: string;
  supplier_credit_batch_size_total: IsometricCreditQuantity;
  buffer_pool_credit_batch_size_total: IsometricCreditQuantity;
  credit_batch_size_total: IsometricCreditQuantity;
}

export interface IsometricCreditBalance {
  total: {
    active_credits_total: IsometricCreditQuantity;
    retired_credits_total: IsometricCreditQuantity;
  };
  supplier_balances: any[];
  project_balances: any[];
}

export interface IsometricOrder {
  id: string;
  effective_contract_date: string;
  fulfilled_at?: string;
  buyer_organisation: IsometricOrganisation;
  supplier: IsometricSupplier;
  status: 'placed' | 'in_progress' | 'completed';
  credits_ordered: IsometricCreditQuantity;
  credits_delivered: IsometricCreditQuantity;
}

export interface IsometricDelivery {
  id: string;
  delivered_at: string;
  order_id: string;
  from_supplier: IsometricSupplier;
  to_organisation: IsometricOrganisation;
  credit_batch_size_total: IsometricCreditQuantity;
  url: string;
  notes?: string;
}

export interface IsometricRetirement {
  id: string;
  retired_at?: string;
  notes?: string;
}

export interface PaginatedResponse<T> {
  nodes: T[];
  total_count: number;
  page_info?: {
    has_previous_page: boolean;
    start_cursor?: string;
    has_next_page: boolean;
    end_cursor?: string;
  };
}

export interface IsometricConnectionResult {
  success: boolean;
  valid?: boolean;
  organisation?: IsometricOrganisation;
  supplier?: IsometricSupplier;
  registry?: string;
  message: string;
}

export interface IsometricDashboardData {
  connection: IsometricConnectionResult;
  supplier: IsometricSupplier | null;
  projects: PaginatedResponse<IsometricProject>;
  issuances: PaginatedResponse<IsometricIssuance>;
  creditBatches: PaginatedResponse<IsometricCreditBatch>;
  creditBalance: IsometricCreditBalance | null;
  orders: PaginatedResponse<IsometricOrder>;
  deliveries: PaginatedResponse<IsometricDelivery>;
  retirements: PaginatedResponse<IsometricRetirement>;
}

// ============================================================================
// CONNECTION & AUTH
// ============================================================================

export const testIsometricConnection = (accessToken: string, clientSecret: string): Promise<any> => {
  return apiClient<any>('isometric/connect', {
    method: 'POST',
    body: JSON.stringify({ accessToken, clientSecret }),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const getIsometricConnectionStatus = (): Promise<any> => {
  return apiClient<any>('isometric/status', { method: 'GET' });
};

export const getIsometricDashboard = (): Promise<{ success: boolean; data: IsometricDashboardData }> => {
  return apiClient<any>('isometric/dashboard', { method: 'GET' });
};

// ============================================================================
// REGISTRY API - Projects
// ============================================================================

export const getIsometricProjects = (params?: Record<string, string>): Promise<any> => {
  const query = params ? '?' + new URLSearchParams(params).toString() : '';
  return apiClient<any>(`isometric/registry/projects${query}`, { method: 'GET' });
};

export const getIsometricProject = (projectId: string): Promise<any> => {
  return apiClient<any>(`isometric/registry/projects/${projectId}`, { method: 'GET' });
};

export const getIsometricProjectDocuments = (projectId: string): Promise<any> => {
  return apiClient<any>(`isometric/registry/projects/${projectId}/documents`, { method: 'GET' });
};

// ============================================================================
// REGISTRY API - Supplier
// ============================================================================

export const getIsometricSupplier = (): Promise<any> => {
  return apiClient<any>('isometric/registry/supplier', { method: 'GET' });
};

export const getIsometricSupplierProjects = (): Promise<any> => {
  return apiClient<any>('isometric/registry/supplier/projects', { method: 'GET' });
};

// ============================================================================
// REGISTRY API - Issuances
// ============================================================================

export const getIsometricIssuances = (params?: Record<string, string>): Promise<any> => {
  const query = params ? '?' + new URLSearchParams(params).toString() : '';
  return apiClient<any>(`isometric/registry/issuances${query}`, { method: 'GET' });
};

export const getIsometricIssuance = (issuanceId: string): Promise<any> => {
  return apiClient<any>(`isometric/registry/issuances/${issuanceId}`, { method: 'GET' });
};

export const getIsometricIssuanceCreditBatches = (issuanceId: string): Promise<any> => {
  return apiClient<any>(`isometric/registry/issuances/${issuanceId}/credit-batches`, { method: 'GET' });
};

// ============================================================================
// REGISTRY API - Credits
// ============================================================================

export const getIsometricCreditBalance = (): Promise<any> => {
  return apiClient<any>('isometric/registry/credit-balance', { method: 'GET' });
};

export const getIsometricCreditBatches = (params?: Record<string, string>): Promise<any> => {
  const query = params ? '?' + new URLSearchParams(params).toString() : '';
  return apiClient<any>(`isometric/registry/credit-batches${query}`, { method: 'GET' });
};

// ============================================================================
// REGISTRY API - Orders
// ============================================================================

export const getIsometricOrders = (): Promise<any> => {
  return apiClient<any>('isometric/registry/orders', { method: 'GET' });
};

// ============================================================================
// REGISTRY API - Deliveries
// ============================================================================

export const getIsometricDeliveries = (): Promise<any> => {
  return apiClient<any>('isometric/registry/deliveries', { method: 'GET' });
};

export const createIsometricDelivery = (body: any): Promise<any> => {
  return apiClient<any>('isometric/registry/deliveries', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// REGISTRY API - Retirements
// ============================================================================

export const getIsometricRetirements = (): Promise<any> => {
  return apiClient<any>('isometric/registry/retirements', { method: 'GET' });
};

export const createIsometricRetirement = (body: any): Promise<any> => {
  return apiClient<any>('isometric/registry/retirements', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// CERTIFY API - Sources
// ============================================================================

export const getIsometricSources = (params?: { project_id?: string }): Promise<any> => {
  const query = params?.project_id
    ? `?project_id=${encodeURIComponent(params.project_id)}`
    : '';
  return apiClient<any>(`isometric/certify/sources${query}`, { method: 'GET' });
};

export const createIsometricSource = (body: any): Promise<any> => {
  return apiClient<any>('isometric/certify/sources', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// CERTIFY API - Datapoints
// ============================================================================

export const getIsometricDatapoints = (params?: { project_id?: string }): Promise<any> => {
  const query = params?.project_id
    ? `?project_id=${encodeURIComponent(params.project_id)}`
    : '';
  return apiClient<any>(`isometric/certify/datapoints${query}`, { method: 'GET' });
};

export const createIsometricDatapoint = (body: any): Promise<any> => {
  return apiClient<any>('isometric/certify/datapoints', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// CERTIFY API - Component Blueprints
// ============================================================================

export const getIsometricComponentBlueprints = (): Promise<any> => {
  return apiClient<any>('isometric/certify/component-blueprints', { method: 'GET' });
};

export const getIsometricComponentBlueprint = (key: string): Promise<any> => {
  return apiClient<any>(
    `isometric/certify/component-blueprints/${encodeURIComponent(key)}`,
    { method: 'GET' },
  );
};

// ============================================================================
// CERTIFY API - Components
// ============================================================================

export const getIsometricComponents = (params?: { project_id?: string }): Promise<any> => {
  const query = params?.project_id
    ? `?project_id=${encodeURIComponent(params.project_id)}`
    : '';
  return apiClient<any>(`isometric/certify/components${query}`, { method: 'GET' });
};

export const getIsometricComponent = (componentId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/components/${encodeURIComponent(componentId)}`, {
    method: 'GET',
  });
};

export const createIsometricComponent = (body: any): Promise<any> => {
  return apiClient<any>('isometric/certify/components', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// CERTIFY API - Removal Templates
// ============================================================================

export const getIsometricRemovalTemplates = (projectId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/projects/${projectId}/removal-templates`, { method: 'GET' });
};

export const getIsometricRemovalTemplateDetail = (projectId: string, templateId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/projects/${projectId}/removal-templates/${templateId}`, { method: 'GET' });
};

// ============================================================================
// CERTIFY API - Removals
// ============================================================================

export const getIsometricRemovals = (params?: { project_id?: string }): Promise<any> => {
  const query = params?.project_id
    ? `?project_id=${encodeURIComponent(params.project_id)}`
    : '';
  return apiClient<any>(`isometric/certify/removals${query}`, { method: 'GET' });
};

export const getIsometricRemoval = (removalId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/removals/${removalId}`, { method: 'GET' });
};

export const getIsometricRemovalCalculation = (removalId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/removals/${encodeURIComponent(removalId)}/calculation`, {
    method: 'GET',
  });
};

export const getIsometricRemovalComponentAttributions = (removalId: string): Promise<any> => {
  return apiClient<any>(
    `isometric/certify/removals/${removalId}/component-attributions`,
    { method: 'GET' },
  );
};

export const createIsometricRemoval = (body: any): Promise<any> => {
  return apiClient<any>('isometric/certify/removals', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const updateIsometricRemovalComponents = (removalId: string, body: any): Promise<any> => {
  return apiClient<any>(`isometric/certify/removals/${removalId}/components`, {
    method: 'PATCH',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// CERTIFY API - GHG Statement Components (create + auto-attribute to removals)
// ============================================================================

export const createIsometricGhgStatementComponent = (body: any): Promise<any> => {
  return apiClient<any>('isometric/certify/ghg-statement-components', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// CERTIFY API - GHG Statements
// ============================================================================

export const getIsometricGhgStatements = (params?: { project_id?: string }): Promise<any> => {
  const query = params?.project_id ? `?project_id=${encodeURIComponent(params.project_id)}` : '';
  return apiClient<any>(`isometric/certify/ghg-statements${query}`, { method: 'GET' });
};

export const getIsometricGhgStatement = (statementId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/ghg-statements/${statementId}`, { method: 'GET' });
};

export const createIsometricGhgStatement = (body: any): Promise<any> => {
  return apiClient<any>('isometric/certify/ghg-statements', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const submitIsometricGhgStatement = (statementId: string, body?: any): Promise<any> => {
  return apiClient<any>(`isometric/certify/ghg-statements/${statementId}/submit`, {
    method: 'POST',
    body: body ? JSON.stringify(body) : undefined,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
  });
};

// ============================================================================
// CERTIFY API - Monitoring Requirements
// ============================================================================

export const getIsometricMonitoringRequirements = (projectId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/projects/${projectId}/monitoring-requirements`, { method: 'GET' });
};

// ============================================================================
// CERTIFY API - Certify Projects
// ============================================================================

export const getIsometricCertifyProjects = (params?: {
  first?: number | string;
  after?: string;
}): Promise<any> => {
  const q = new URLSearchParams();
  if (params?.first != null) q.set("first", String(params.first));
  if (params?.after) q.set("after", params.after);
  const query = q.toString() ? `?${q.toString()}` : "";
  return apiClient<any>(`isometric/certify/projects${query}`, { method: "GET" });
};

export const getIsometricCertifyProject = (projectId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/projects/${projectId}/detail`, { method: 'GET' });
};

export const syncIsometricProject = (isometricProjectId: string): Promise<any> => {
  return apiClient<any>('isometric/sync/project', {
    method: 'POST',
    body: JSON.stringify({ isometricProjectId }),
  });
};

// ============================================================================
// CERTIFY API - Storage Locations
// ============================================================================

export const getIsometricStorageLocations = (projectId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/projects/${projectId}/storage-locations`, { method: 'GET' });
};

export const createIsometricStorageLocation = (projectId: string, body: any): Promise<any> => {
  return apiClient<any>(`isometric/certify/projects/${projectId}/storage-locations`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// CERTIFY API - Sensors
// ============================================================================

export const getIsometricSensors = (): Promise<any> => {
  return apiClient<any>('isometric/certify/sensors', { method: 'GET' });
};

export const createIsometricSensor = (body: any): Promise<any> => {
  return apiClient<any>('isometric/certify/sensors', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// Full Certify Submission Flow
// ============================================================================

export const submitIsometricFullFlow = (body: {
  tenantId?: string;
  localProjectId?: string;
  isometricProjectId: string;
  parameters: any[];
  periodStart: string;
  periodEnd: string;
  sourceDocuments?: any[];
  blueprintKey?: string;
  removalTemplateId?: string;
}): Promise<any> => {
  return apiClient<any>('isometric/certify/submit-flow', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// Credential Management
// ============================================================================

export const saveIsometricCredentials = (body: {
  tenantId?: string;
  accessToken: string;
  clientSecret: string;
  environment?: string;
  organisation?: any;
  supplier?: any;
}): Promise<any> => {
  return apiClient<any>('isometric/credentials/save', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// Project Mapping
// ============================================================================

export const mapIsometricProject = (body: {
  tenantId?: string;
  localProjectId: string;
  isometricProjectId: string;
  metadata?: any;
}): Promise<any> => {
  return apiClient<any>('isometric/projects/map', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const getIsometricProjectMappings = (tenantId: string = 'default'): Promise<any> => {
  return apiClient<any>(`isometric/projects/mappings/${tenantId}`, { method: 'GET' });
};

// ---------------------------------------------------------------------------
// Pending-link handshake (Isometric-mirrored project create flow)
// ---------------------------------------------------------------------------

export interface AutoLinkCandidate {
  id: string;
  name: string;
  pathway?: string;
  status?: string;
  supplier?: string;
  score: number;
  reasons: string[];
}

export interface AutoLinkResult {
  success: boolean;
  linked: boolean;
  isometricProjectId?: string;
  isometricProjectName?: string;
  score?: number;
  reasons?: string[];
  reason?: string;
  candidates?: AutoLinkCandidate[];
}

/**
 * Ask the backend to fuzzy-match a pending-link MinRV project against
 * recently-created Isometric Certify projects. Safe to poll.
 */
export const attemptAutoLink = (localProjectId: string): Promise<AutoLinkResult> =>
  apiClient<AutoLinkResult>(`isometric/projects/${localProjectId}/auto-link`, {
    method: 'POST',
    body: '{}',
    headers: { 'Content-Type': 'application/json' },
  });

/**
 * Manual fallback when auto-link can't disambiguate. Caller pastes the
 * Isometric project ID (e.g. `prj_abc123`) and the backend wires up the
 * mapping + flips status to `manually_linked`.
 */
export const manualLinkCertify = (
  localProjectId: string,
  isometricProjectId: string
): Promise<AutoLinkResult> =>
  apiClient<AutoLinkResult>(`isometric/projects/${localProjectId}/manual-link`, {
    method: 'POST',
    body: JSON.stringify({ isometricProjectId }),
    headers: { 'Content-Type': 'application/json' },
  });

// ============================================================================
// LCA → Isometric Sync
// ============================================================================

export const syncLCAToIsometric = (body: {
  isometricProjectId: string;
  localProjectId?: string;
  lcaEntries: any[];
  projectStartDate?: string;
  projectEndDate?: string;
  force?: boolean;
}): Promise<any> => {
  return apiClient<any>('isometric/sync/lca', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const deleteSyncedLCAEntry = (body: {
  localProjectId?: string;
  parameterName: string;
  isometricProjectId?: string;
}): Promise<any> => {
  return apiClient<any>('isometric/sync/lca', {
    method: 'DELETE',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const getLCASyncStatus = (localProjectId?: string): Promise<any> => {
  const query = localProjectId ? `?localProjectId=${encodeURIComponent(localProjectId)}` : '';
  return apiClient<any>(`isometric/sync/lca-status${query}`, { method: 'GET' });
};

// ============================================================================
// Credit Sync
// ============================================================================

export const syncIsometricCreditBatches = (tenantId?: string): Promise<any> => {
  return apiClient<any>('isometric/registry/sync-credits', {
    method: 'POST',
    body: JSON.stringify({ tenantId: tenantId || 'default' }),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// Measurement Locations
// ============================================================================

export const getIsometricMeasurementLocations = (projectId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/projects/${projectId}/measurement-locations`, { method: 'GET' });
};

export const createIsometricMeasurementLocation = (projectId: string, body: any): Promise<any> => {
  return apiClient<any>(`isometric/certify/projects/${projectId}/measurement-locations`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// Monitoring Submissions
// ============================================================================

export const createIsometricMonitoringSubmission = (body: any): Promise<any> => {
  return apiClient<any>('isometric/certify/monitoring-submissions', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// Data Upload Submissions
// ============================================================================

export const createIsometricDataUploadSubmission = (body: any): Promise<any> => {
  return apiClient<any>('isometric/certify/data-upload-submissions', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const getIsometricDataUploadSubmissions = (params?: Record<string, string>): Promise<any> => {
  const query = params ? '?' + new URLSearchParams(params).toString() : '';
  return apiClient<any>(`isometric/certify/data-upload-submissions${query}`, { method: 'GET' });
};

// ============================================================================
// Source Document Upload
// ============================================================================

export const getIsometricSourceUploadUrl = (sourceId: string, body: { filename: string; content_type: string }): Promise<any> => {
  return apiClient<any>(`isometric/certify/sources/${sourceId}/upload-url`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const deleteIsometricSource = (sourceId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/sources/${sourceId}`, { method: 'DELETE' });
};

// ============================================================================
// Individual Entity CRUD
// ============================================================================

export const updateIsometricDatapoint = (datapointId: string, body: any): Promise<any> => {
  return apiClient<any>(`isometric/certify/datapoints/${datapointId}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const deleteIsometricDatapoint = (datapointId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/datapoints/${datapointId}`, { method: 'DELETE' });
};

export const updateIsometricComponent = (componentId: string, body: any): Promise<any> => {
  return apiClient<any>(`isometric/certify/components/${componentId}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const deleteIsometricComponent = (componentId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/components/${componentId}`, { method: 'DELETE' });
};

export const deleteIsometricRemoval = (removalId: string): Promise<any> => {
  return apiClient<any>(`isometric/certify/removals/${removalId}`, { method: 'DELETE' });
};

// ============================================================================
// Feedstock
// ============================================================================

export const getIsometricFeedstockTypes = (): Promise<any> => {
  return apiClient<any>('isometric/certify/feedstock-types', { method: 'GET' });
};

export const createIsometricFeedstockBatch = (body: any): Promise<any> => {
  return apiClient<any>('isometric/certify/feedstock-batches', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// LCA Template Pull & Bidirectional Sync
// ============================================================================

export const pullIsometricLCATemplate = (projectId: string): Promise<any> => {
  return apiClient<any>(`isometric/lca/template/${projectId}`, { method: 'GET' });
};

export const ensureIsometricLCAInitialized = (projectId: string): Promise<any> => {
  return apiClient<any>('isometric/lca/ensure-initialized', {
    method: 'POST',
    body: JSON.stringify({ projectId }),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const syncLCABidirectional = (body: {
  isometricProjectId: string;
  lcaEntries: any[];
  projectStartDate?: string;
  projectEndDate?: string;
}): Promise<any> => {
  return apiClient<any>('isometric/lca/sync', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

export interface LCAInputSyncResult {
  success: boolean;
  partial?: boolean;
  message?: string;
  data?: {
    partial?: boolean;
    synced?: Array<{
      rtcId: string;
      inputKey: string;
      componentId?: string;
      removalId?: string;
      magnitude: number;
      unit: string;
    }>;
    errors?: Array<{
      rtcId?: string;
      inputKey?: string;
      step?: string;
      error: string;
      details?: any;
    }>;
    patchedComponents?: Array<{
      rtcId: string;
      componentId: string;
      mode: string;
      requestedInputKeys: string[];
      confirmedInputKeys: string[];
      matchedByRtcLink?: boolean;
      matchedDisplayName?: boolean;
    }>;
  };
}

export const syncLCAInputs = (body: {
  isometricProjectId: string;
  templateId: string;
  inputs: Array<{
    rtcId: string;
    blueprintKey: string;
    inputKey: string;
    displayName?: string;
    value: number;
    unit: string;
    quantityKind?: string;
    componentDisplayName?: string;
    compatibleUnit?: string;
    datapointId?: string;
  }>;
  periodStart?: string;
  periodEnd?: string;
}): Promise<LCAInputSyncResult> => {
  return apiClient<LCAInputSyncResult>('isometric/lca/sync-inputs', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

// ============================================================================
// Project Emissions (Certify "Project Emissions" tab replication)
// ============================================================================

export interface BlueprintInput {
  inputKey: string;
  displayName: string;
  quantityKind: string | null;
  compatibleUnit: string | null;
  type: string;
}

export interface EmissionBlueprint {
  key: string;
  displayName: string;
  description: string;
  tags: string[];
  calculationFormula: string | null;
  outputQuantityKind: string | null;
  inputs: BlueprintInput[];
}

export interface ExistingComponentInput {
  inputKey: string;
  datapointId: string | null;
  currentValue: { magnitude: number; unit: string } | null;
}

export interface ExistingEmissionComponent {
  id: string;
  blueprintKey: string;
  displayName: string;
  description: string;
  supplierReferenceId: string;
  scope: string;
  co2eKg: number | null;
  activityStartedAt: string | null;
  activityCompletedAt: string | null;
  inputs: ExistingComponentInput[];
}

export const getProjectEmissionBlueprints = (): Promise<{ success: boolean; data: EmissionBlueprint[] }> => {
  return apiClient('isometric/project-emissions/blueprints');
};

export const getExistingProjectEmissions = (projectId: string): Promise<{ success: boolean; data: { components: ExistingEmissionComponent[]; total: number } }> => {
  return apiClient(`isometric/project-emissions/existing/${projectId}`);
};

export const addProjectEmissionComponent = (body: {
  isometricProjectId: string;
  blueprintKey: string;
  inputs: Array<{
    inputKey: string;
    displayName?: string;
    value: number;
    unit?: string;
    compatibleUnit?: string;
  }>;
  allocationStrategy?: string;
  periodStart?: string;
  periodEnd?: string;
}): Promise<{ success: boolean; errors: any[]; component: any }> => {
  return apiClient('isometric/project-emissions/add-component', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const deleteProjectEmissionComponent = (componentId: string): Promise<{ success: boolean; deletedComponentId: string }> => {
  return apiClient(`isometric/project-emissions/component/${componentId}`, {
    method: 'DELETE',
  });
};

// ============================================================================
// User State Persistence
// ============================================================================

export const getUserState = (stateKey: string, projectId?: string): Promise<any> => {
  const params = new URLSearchParams({ stateKey });
  if (projectId) params.append('projectId', projectId);
  return apiClient<any>(`isometric/state?${params}`, { method: 'GET' });
};

export const saveUserState = (stateKey: string, stateValue: any, projectId?: string): Promise<any> => {
  return apiClient<any>('isometric/state', {
    method: 'POST',
    body: JSON.stringify({ stateKey, stateValue, projectId }),
    headers: { 'Content-Type': 'application/json' },
  });
};

/**
 * Sync localStorage key to backend for persistence.
 * Saves to DB on write, restores from DB on read if localStorage is empty.
 */
export const syncStateToBackend = async (localStorageKey: string, projectId?: string): Promise<void> => {
  try {
    const localVal = localStorage.getItem(localStorageKey);
    if (localVal) {
      const parsed = JSON.parse(localVal);
      await saveUserState(localStorageKey, parsed, projectId);
    } else {
      const res = await getUserState(localStorageKey, projectId);
      if (res?.data) {
        localStorage.setItem(localStorageKey, JSON.stringify(res.data));
      }
    }
  } catch { /* best-effort sync */ }
};

export const restoreStateFromBackend = async (localStorageKey: string, projectId?: string): Promise<any> => {
  try {
    const res = await getUserState(localStorageKey, projectId);
    if (res?.data) {
      localStorage.setItem(localStorageKey, JSON.stringify(res.data));
      return res.data;
    }
  } catch { /* best-effort */ }
  return null;
};

// ============================================================================
// WEBHOOK SUBSCRIPTIONS
// ============================================================================

export const getWebhookSubscriptions = (): Promise<any> =>
  apiClient<any>('isometric/webhooks', { method: 'GET' });

export const createWebhookSubscription = (body: { eventType: string; url: string; description?: string }): Promise<any> =>
  apiClient<any>('isometric/webhooks', { method: 'POST', body: JSON.stringify(body) });

export const deleteWebhookSubscription = (id: string): Promise<any> =>
  apiClient<any>(`isometric/webhooks/${id}`, { method: 'DELETE' });

export const testWebhookSubscription = (id: string): Promise<any> =>
  apiClient<any>(`isometric/webhooks/${id}/test`, { method: 'POST' });

// ============================================================================
// GEOCHEMISTRY SAMPLES
// ============================================================================

export const getGeochemistrySamples = (projectId?: string): Promise<any> =>
  apiClient<any>(`isometric/geochemistry${projectId ? `?projectId=${projectId}` : ''}`, { method: 'GET' });

export const createGeochemistrySample = (body: any): Promise<any> =>
  apiClient<any>('isometric/geochemistry', { method: 'POST', body: JSON.stringify(body) });

// ============================================================================
// AI VERIFICATION PRE-CHECK
// ============================================================================

export const getAIVerificationPreCheck = (body: { projectId?: string; submissionData: any }): Promise<any> =>
  apiClient<any>('isometric/ai-precheck', { method: 'POST', body: JSON.stringify(body) });
