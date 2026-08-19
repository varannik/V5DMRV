/**
 * Certify Parity API client.
 *
 * All `/api/parity/*` routes exposed by the backend (lifecycle, feedstock,
 * project design, VVB, issues, compliance, issuance, SSE stream).
 */

import apiClient, { API_BASE_URL } from '../schema';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type LifecycleStage =
  | 'draft'
  | 'pre_screen'
  | 'vvb_review'
  | 'validated'
  | 'awaiting_verification'
  | 'verified'
  | 'issued';

export interface LifecycleTask {
  id: string;
  stage: LifecycleStage;
  key: string;
  title: string;
  description?: string;
  status: 'pending' | 'in_progress' | 'complete' | 'blocked' | 'not_applicable' | 'approved' | 'rejected';
  progress_total: number;
  progress_current: number;
  blocked_reason?: string | null;
  assignee?: string | null;
  deep_link?: string | null;
  evidence?: any[];
  metadata?: Record<string, any>;
  completed_at?: string | null;
  updated_at?: string;
}

export interface LifecycleState {
  id: string;
  project_id: string;
  registry: string;
  methodology: string;
  stage: LifecycleStage;
  draft_total: number;
  draft_complete: number;
  pre_screen_total: number;
  pre_screen_complete: number;
  vvb_total: number;
  vvb_complete: number;
  verification_total: number;
  verification_complete: number;
  open_issues: number;
  expected_credits?: number | null;
  issued_credits?: number | null;
  last_stage_change_at: string;
  last_synced_at?: string | null;
}

export interface LifecycleResponse {
  success: boolean;
  state: LifecycleState;
  stages: Record<LifecycleStage, { stage: LifecycleStage; tasks: LifecycleTask[]; total: number; current: number; complete: boolean }>;
  tasks: LifecycleTask[];
}

// ---------------------------------------------------------------------------
// Protocol catalog & Isometric-mirrored project create
// ---------------------------------------------------------------------------

export interface CatalogPathway {
  key: string;
  label: string;
  icon?: string;
  disabled?: boolean;
}

export interface CatalogModule {
  key: string;
  name: string;
  version: string;
  group: string;
  required: boolean;
  docs_url?: string;
}

export interface CatalogProtocol {
  slug: string;
  name: string;
  version: string;
  pathway: string;
  docs_url?: string;
  modules: CatalogModule[];
}

export interface CatalogCountry {
  code: string;
  name: string;
}

export interface ProtocolCatalog {
  version: string;
  pathways: CatalogPathway[];
  protocols: CatalogProtocol[];
  countries: CatalogCountry[];
  deepLink: { sandbox: string; production: string };
}

export const getProtocolCatalog = (): Promise<{ success: boolean; data: ProtocolCatalog }> =>
  apiClient<{ success: boolean; data: ProtocolCatalog }>('parity/protocol-catalog');

export interface CreateWithCertifyBody {
  tenant_id: string;
  name: string;
  description?: string;
  country_code?: string;
  pathway?: string;
  protocol_slug?: string;
  protocol_version?: string;
  protocol_name?: string;
  selected_modules?: Array<{
    key: string;
    name: string;
    version: string;
    group: string;
    required: boolean;
  }>;
  is_sandbox?: boolean;
  // Optional passthrough fields
  project_type?: string;
  location?: string;
  start_date?: string;
  end_date?: string;
  registry?: string;
  methodology?: string;
}

export interface CreateWithCertifyResponse {
  success: boolean;
  message?: string;
  localProjectId: string;
  project: any;
  certify: {
    deepLink: string;
    clipboardPayload: string;
    linkStatus: 'pending_link' | 'linked' | 'manually_linked' | 'unlinked';
    sandbox: boolean;
    /** True when the backend's headless automator is actively trying to
     *  create the project on Certify in the background. The UI should
     *  show an "auto-syncing" state and watch for the auto-link flip. */
    autoCreating?: boolean;
    protocol: { slug: string; name: string; version: string } | null;
  };
}

export const createProjectWithCertify = (body: CreateWithCertifyBody) =>
  apiClient<CreateWithCertifyResponse>('parity/projects/create-with-certify', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

export const getLifecycle = (projectId: string): Promise<LifecycleResponse> =>
  apiClient<LifecycleResponse>(`parity/lifecycle/${projectId}`);

export const initializeLifecycle = (projectId: string, body: { registry?: string; methodology?: string } = {}) =>
  apiClient<any>(`parity/lifecycle/${projectId}/initialize`, {
    method: 'POST',
    body: JSON.stringify(body),
  });

export const recomputeLifecycle = (projectId: string) =>
  apiClient<any>(`parity/lifecycle/${projectId}/recompute`, { method: 'POST', body: '{}' });

export const updateLifecycleTask = (
  projectId: string,
  stage: LifecycleStage,
  key: string,
  body: { status?: string; progressCurrent?: number; blockedReason?: string | null; evidence?: any[]; deepLink?: string | null }
) =>
  apiClient<any>(`parity/lifecycle/${projectId}/tasks/${stage}/${key}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

export const listLifecycleEvents = (projectId: string, limit = 100) =>
  apiClient<any>(`parity/lifecycle/${projectId}/events?limit=${limit}`);

/** Opens an EventSource for realtime lifecycle updates. */
export const openLifecycleStream = (projectId: string): EventSource => {
  const url = `${API_BASE_URL}parity/lifecycle/${projectId}/stream`;
  return new EventSource(url);
};

// ---------------------------------------------------------------------------
// Feedstock
// ---------------------------------------------------------------------------

export const getFeedstockTypes = () =>
  apiClient<any>('parity/feedstock/types');

export const listFeedstockBatches = (projectId?: string) =>
  apiClient<any>(`parity/feedstock/batches${projectId ? `?projectId=${projectId}` : ''}`);

export const createFeedstockBatch = (body: {
  projectId: string;
  isometricProjectId?: string;
  feedstockTypeKey: string;
  feedstockTypeName?: string;
  massKg?: number;
  moistureContentPct?: number;
  chainOfCustodySourceIds?: string[];
  provenance?: Record<string, any>;
  environment?: 'sandbox' | 'production';
  syncNow?: boolean;
}) =>
  apiClient<any>('parity/feedstock/batches', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

export const deleteFeedstockBatch = (id: string) =>
  apiClient<any>(`parity/feedstock/batches/${id}`, { method: 'DELETE' });

// ---------------------------------------------------------------------------
// Project Design
// ---------------------------------------------------------------------------

export const getProjectDesignTemplate = (methodology = 'ISO000000') =>
  apiClient<any>(`parity/project-design/template?methodology=${methodology}`);

export const getProjectDesignAnswers = (projectId: string) =>
  apiClient<any>(`parity/project-design/${projectId}`);

export const upsertProjectDesignAnswer = (
  projectId: string,
  body: {
    section?: string;
    questionKey: string;
    questionLabel?: string;
    answerType?: string;
    answerValue: any;
    evidenceSourceIds?: string[];
    syncStatus?: string;
  }
) =>
  apiClient<any>(`parity/project-design/${projectId}/answer`, {
    method: 'PUT',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

export const bulkUpsertProjectDesignAnswers = (projectId: string, answers: any[]) =>
  apiClient<any>(`parity/project-design/${projectId}/bulk`, {
    method: 'POST',
    body: JSON.stringify({ answers }),
    headers: { 'Content-Type': 'application/json' },
  });

export const approveProjectDesignAnswer = (projectId: string, questionKey: string, isometricItemId?: string) =>
  apiClient<any>(`parity/project-design/${projectId}/approve/${questionKey}`, {
    method: 'POST',
    body: JSON.stringify({ isometricItemId }),
    headers: { 'Content-Type': 'application/json' },
  });

export const approveAllProjectDesignAnswers = (projectId: string, onlyAnswered = true) =>
  apiClient<any>(`parity/project-design/${projectId}/approve-all`, {
    method: 'POST',
    body: JSON.stringify({ onlyAnswered }),
    headers: { 'Content-Type': 'application/json' },
  });

export const requestProjectDesignChanges = (projectId: string, questionKey: string, note: string) =>
  apiClient<any>(`parity/project-design/${projectId}/request-changes/${questionKey}`, {
    method: 'POST',
    body: JSON.stringify({ note }),
    headers: { 'Content-Type': 'application/json' },
  });

export const prefillProjectDesign = (projectId: string) =>
  apiClient<any>(`parity/project-design/${projectId}/prefill`, {
    method: 'POST', body: '{}',
  });

/** Downloads the Certify-ready CSV dossier for the questionnaire. The export
 *  route is auth-gated, so we fetch with the JWT, build a blob, and trigger
 *  the download in-browser rather than relying on a bare href. */
export const downloadProjectDesignCSV = async (projectId: string): Promise<void> => {
  let token: string | null = localStorage.getItem("jwttoken");
  if (token) { try { token = JSON.parse(token); } catch { /* ignore */ } }
  const res = await fetch(`${API_BASE_URL}parity/project-design/${projectId}/export.csv`, {
    method: 'GET',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`Export failed: ${res.status}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `project-design-${projectId}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// ---------------------------------------------------------------------------
// VVB
// ---------------------------------------------------------------------------

export const getVVBDirectory = () => apiClient<any>('parity/vvb/directory');

export const listVVBEngagements = (projectId?: string) =>
  apiClient<any>(`parity/vvb/engagements${projectId ? `?projectId=${projectId}` : ''}`);

export const requestVVBEngagement = (body: {
  projectId: string;
  vvbId?: string;
  vvbName: string;
  contactEmail?: string;
  contactName?: string;
  notes?: string;
}) =>
  apiClient<any>('parity/vvb/engagements', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

export const updateVVBEngagement = (id: string, body: any) =>
  apiClient<any>(`parity/vvb/engagements/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

// Self-attestation (sandbox/admin path) — creates a verified engagement and
// rolls forward the VVB Review lifecycle stage in one shot.
export const selfAttestVVBEngagement = (body: {
  projectId: string;
  notes?: string;
  isSandbox?: boolean;
}) =>
  apiClient<any>('parity/vvb/self-attest', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

// Retry pushing an existing engagement's attestation to Isometric Certify.
// Useful for engagements created before Certify sync was wired, or after a
// failed initial push.
export const pushVVBEngagementToCertify = (engagementId: string) =>
  apiClient<any>(`parity/vvb/engagements/${engagementId}/push-certify`, {
    method: 'POST',
  });

// Unified VVB readiness: merges Certify project.verifier with MinRV
// vvb_engagements so the frontend has a single source of truth for the
// "VVB Assigned / Self-attested / Not Assigned" badge.
export interface VVBReadinessResponse {
  success: boolean;
  mode: 'self_attested' | 'external_verified' | 'requested' | 'none';
  label: string;
  tone: 'green' | 'amber' | 'red';
  engagementId: string | null;
  engagementStatus: string | null;
  vvbName: string | null;
  selfAttested: boolean;
  certifySourceId: string | null;
  certifySynced: boolean;
  certifySyncReason: string | null;
  selfAttestedAt: string | null;
}
export const getVVBReadiness = (projectId: string) =>
  apiClient<VVBReadinessResponse>(`parity/vvb/readiness?projectId=${encodeURIComponent(projectId)}`);

// ---------------------------------------------------------------------------
// Sandbox
// ---------------------------------------------------------------------------

export interface SandboxStatus {
  success: boolean;
  isSandbox: boolean;
  markedBy: string | null;
  markedAt: string | null;
  stage: LifecycleStage;
}
export const getSandboxStatus = (projectId: string) =>
  apiClient<SandboxStatus>(`parity/sandbox/status?projectId=${encodeURIComponent(projectId)}`);

export const markSandbox = (projectId: string, isSandbox: boolean) =>
  apiClient<any>('parity/sandbox/mark', {
    method: 'POST',
    body: JSON.stringify({ projectId, isSandbox }),
    headers: { 'Content-Type': 'application/json' },
  });

export const sandboxAdvance = (projectId: string, targetStage: LifecycleStage, note?: string) =>
  apiClient<any>('parity/sandbox/advance', {
    method: 'POST',
    body: JSON.stringify({ projectId, targetStage, note }),
    headers: { 'Content-Type': 'application/json' },
  });

export const sandboxQueueAttribution = (body: {
  projectId: string;
  removalId: string;
  components: Array<Record<string, any>>;
  isometricProjectId?: string;
}) =>
  apiClient<any>('parity/sandbox/queue-attribution', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

export const listPendingAttributions = (projectId: string) =>
  apiClient<any>(`parity/sandbox/pending-attributions?projectId=${encodeURIComponent(projectId)}`);

// ---------------------------------------------------------------------------
// Credits / Issuance Mirror (local DB — fast reads, zero Certify calls)
// ---------------------------------------------------------------------------

export const listMirroredIssuances = (projectId: string) =>
  apiClient<{ success: boolean; issuances: any[] }>(
    `parity/credits/issuances?projectId=${encodeURIComponent(projectId)}`
  );

export const listMirroredBatches = (projectId: string) =>
  apiClient<{ success: boolean; batches: any[] }>(
    `parity/credits/batches?projectId=${encodeURIComponent(projectId)}`
  );

export const getLifecycleTimeline = (projectId: string, limit = 200) =>
  apiClient<{ success: boolean; events: any[] }>(
    `parity/lifecycle-timeline?projectId=${encodeURIComponent(projectId)}&limit=${limit}`
  );

// ---------------------------------------------------------------------------
// GHG Statement cleanup
// ---------------------------------------------------------------------------

export const deleteGhgStatement = (statementId: string) =>
  apiClient<any>(`parity/ghg-statements/${statementId}`, { method: 'DELETE' });

// ---------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------

export const listIssues = (projectId: string, status?: string) => {
  const qs = new URLSearchParams({ projectId });
  if (status) qs.append('status', status);
  return apiClient<any>(`parity/issues?${qs}`);
};

export const createIssue = (body: {
  projectId: string;
  title: string;
  body?: string;
  severity?: string;
  stage?: string;
  relatedTaskKey?: string;
}) =>
  apiClient<any>('parity/issues', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

export const replyToIssue = (id: string, body: string, attachments: any[] = []) =>
  apiClient<any>(`parity/issues/${id}/reply`, {
    method: 'POST',
    body: JSON.stringify({ body, attachments }),
    headers: { 'Content-Type': 'application/json' },
  });

export const resolveIssue = (id: string) =>
  apiClient<any>(`parity/issues/${id}/resolve`, { method: 'POST', body: '{}' });

// ---------------------------------------------------------------------------
// Compliance
// ---------------------------------------------------------------------------

export const evaluateCompliance = (projectId: string, body: { methodology?: string; scope?: string } = {}) =>
  apiClient<any>(`parity/compliance/${projectId}/evaluate`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

export const getLatestComplianceReport = (projectId: string, scope?: string) =>
  apiClient<any>(`parity/compliance/${projectId}/latest${scope ? `?scope=${scope}` : ''}`);

export const listComplianceReports = (projectId: string) =>
  apiClient<any>(`parity/compliance/${projectId}/history`);

// ---------------------------------------------------------------------------
// Registry (Phase 9)
// ---------------------------------------------------------------------------

export const createTransfer = (body: any) =>
  apiClient<any>('parity/registry/transfers', { method: 'POST', body: JSON.stringify(body) });

export const retireFromOldest = (body: any) =>
  apiClient<any>('parity/registry/retirements/from-oldest', { method: 'POST', body: JSON.stringify(body) });

export const getDeliveryBatches = (id: string) =>
  apiClient<any>(`parity/registry/deliveries/${id}/credit-batches`);

export const getRetirementBatches = (id: string) =>
  apiClient<any>(`parity/registry/retirements/${id}/credit-batches`);

export const getTransferBatches = (id: string) =>
  apiClient<any>(`parity/registry/transfers/${id}/credit-batches`);

// ---------------------------------------------------------------------------
// GHG Statement reports (Phase 8)
// ---------------------------------------------------------------------------

export const generateGhgReport = (statementId: string) =>
  apiClient<any>(`parity/ghg-statements/${statementId}/report`, {
    method: 'POST', body: '{}',
  });

export const generateAndSubmitGhg = (
  statementId: string, body: { projectId?: string; notes?: string } = {}
) =>
  apiClient<any>(`parity/ghg-statements/${statementId}/generate-and-submit`, {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export const STAGE_LABELS: Record<LifecycleStage, string> = {
  draft: 'Draft',
  pre_screen: 'Pre-screen',
  vvb_review: 'VVB Review',
  validated: 'Validated',
  awaiting_verification: 'Awaiting Verification',
  verified: 'Verified',
  issued: 'Issued',
};

export const STAGE_ORDER: LifecycleStage[] = [
  'draft',
  'pre_screen',
  'vvb_review',
  'validated',
  'awaiting_verification',
  'verified',
  'issued',
];
