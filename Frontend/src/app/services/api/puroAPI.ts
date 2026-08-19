/**
 * Puro.earth dMRV Connect — frontend façade.
 * All calls go through MinRV backend (/api/puro/*); browser never talks to Puro.
 */

import apiClient, { API_BASE_URL } from "../schema";

function asList(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    for (const key of ["items", "data", "nodes", "facilities", "requests"]) {
      if (Array.isArray(o[key])) return o[key] as Record<string, unknown>[];
    }
  }
  return [];
}

// --------------------------------------------------------------------------
// Status & credentials
// --------------------------------------------------------------------------

export interface PuroConnectionStatus {
  enabled: boolean;
  connected: boolean;
  reachable: boolean | null;
  hasPartnerSecret: boolean;
  hasAccessToken: boolean;
  tokenSource: "tenant" | "env" | "none";
  credentialStoreError: string | null;
  reason:
    | "connected"
    | "integration_disabled"
    | "no_credentials"
    | "no_access_token"
    | "credential_store_unavailable"
    | "not_verified"
    | "unreachable"
    | "invalid_token"
    | "api_error";
  message: string;
  facilityCount: number | null;
  httpStatus: number | null;
  latencyMs: number | null;
  checkedAt: string | null;
  lastVerifiedAt: string | null;
  redeemedAt: string | null;
  allowProductionWrites: boolean;
  baseUrl: string;
  environment: string;
  error: string | null;
}

export async function getPuroStatus(options?: { live?: boolean }) {
  const q = options?.live === false ? "?live=false" : "";
  return apiClient<{ success?: boolean; data?: PuroConnectionStatus }>(`puro/status${q}`, {
    method: "GET",
  });
}

/** Forces a live round trip to the Puro API and returns the verified state. */
export async function testPuroConnection() {
  return apiClient<{ success?: boolean; data?: PuroConnectionStatus }>("puro/connection/test", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function savePuroPartnerSecret(partnerClientSecret: string) {
  return apiClient("puro/credentials/partner-secret", {
    method: "POST",
    body: JSON.stringify({ partnerClientSecret }),
  });
}

export async function redeemPuroAccessToken(authorizationCode: string) {
  return apiClient("puro/credentials/redeem", {
    method: "POST",
    body: JSON.stringify({ authorizationCode }),
  });
}

/** Save a already-redeemed Partner Access Token (poa_…) after a live Puro probe. */
export async function savePuroAccessToken(accessToken: string) {
  return apiClient<{
    success?: boolean;
    data?: { connected?: boolean; facilityCount?: number; verifiedAt?: string };
  }>("puro/credentials/access-token", {
    method: "POST",
    body: JSON.stringify({ accessToken }),
  });
}

// --------------------------------------------------------------------------
// Facilities
// --------------------------------------------------------------------------

export async function listPuroFacilities() {
  const res = await apiClient<{ success?: boolean; data?: unknown }>("puro/facilities", {
    method: "GET",
  });
  return { ...res, list: asList(res?.data) };
}

export async function getPuroFacility(facilityId: string) {
  return apiClient(`puro/facilities/${encodeURIComponent(facilityId)}`, { method: "GET" });
}

// --------------------------------------------------------------------------
// Monitoring periods
// --------------------------------------------------------------------------

export async function listPuroMonitoringPeriods(params?: Record<string, string>) {
  const q = params ? `?${new URLSearchParams(params).toString()}` : "";
  const res = await apiClient<{ success?: boolean; data?: unknown }>(
    `puro/monitoring-periods${q}`,
    { method: "GET" },
  );
  return { ...res, list: asList(res?.data) };
}

export async function getPuroMonitoringPeriod(id: string) {
  return apiClient(`puro/monitoring-periods/${encodeURIComponent(id)}`, { method: "GET" });
}

export async function createPuroMonitoringPeriod(body: Record<string, unknown>) {
  return apiClient("puro/monitoring-periods", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function duplicatePuroMonitoringPeriod(
  id: string,
  body: Record<string, unknown> = {},
) {
  return apiClient(`puro/monitoring-periods/${encodeURIComponent(id)}/duplicate`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function ensurePuroPeriodSetup(periodId: string, methodologyCode?: string) {
  return apiClient(`puro/monitoring-periods/${encodeURIComponent(periodId)}/ensure-setup`, {
    method: "POST",
    body: JSON.stringify({ methodologyCode }),
  });
}

// --------------------------------------------------------------------------
// Frameworks / documents / models
// --------------------------------------------------------------------------

export async function listPuroFrameworks() {
  const res = await apiClient<{ success?: boolean; data?: unknown }>("puro/frameworks", {
    method: "GET",
  });
  return { ...res, list: asList(res?.data) };
}

export async function createPuroFrameworkInstance(
  periodId: string,
  body: Record<string, unknown>,
) {
  return apiClient(
    `puro/monitoring-periods/${encodeURIComponent(periodId)}/framework-instances`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export async function listPuroFrameworkInstances(params?: Record<string, string>) {
  const q = params ? `?${new URLSearchParams(params).toString()}` : "";
  const res = await apiClient<{ success?: boolean; data?: unknown }>(
    `puro/framework-instances${q}`,
    { method: "GET" },
  );
  return { ...res, list: asList(res?.data) };
}

export async function listPuroDocuments() {
  const res = await apiClient<{ success?: boolean; data?: unknown }>("puro/documents", {
    method: "GET",
  });
  return { ...res, list: asList(res?.data) };
}

export async function createPuroDocumentInstance(body: Record<string, unknown>) {
  return apiClient("puro/document-instances", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function listPuroDocumentInstances(params?: Record<string, string>) {
  const q = params ? `?${new URLSearchParams(params).toString()}` : "";
  const res = await apiClient<{ success?: boolean; data?: unknown }>(
    `puro/document-instances${q}`,
    { method: "GET" },
  );
  return { ...res, list: asList(res?.data) };
}

export async function createPuroExpectedField(body: Record<string, unknown>) {
  return apiClient("puro/expected-fields", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function listPuroExpectedFields(params?: Record<string, string>) {
  const q = params ? `?${new URLSearchParams(params).toString()}` : "";
  const res = await apiClient<{ success?: boolean; data?: unknown }>(
    `puro/expected-fields${q}`,
    { method: "GET" },
  );
  return { ...res, list: asList(res?.data) };
}

export async function listPuroModelTemplates() {
  const res = await apiClient<{ success?: boolean; data?: unknown }>("puro/model-templates", {
    method: "GET",
  });
  return { ...res, list: asList(res?.data) };
}

export async function createPuroModel(periodId: string, body: Record<string, unknown>) {
  return apiClient(`puro/monitoring-periods/${encodeURIComponent(periodId)}/models`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function listPuroModels(periodId: string) {
  const res = await apiClient<{ success?: boolean; data?: unknown }>(
    `puro/monitoring-periods/${encodeURIComponent(periodId)}/models`,
    { method: "GET" },
  );
  return { ...res, list: asList(res?.data) };
}

// --------------------------------------------------------------------------
// Evidence
// --------------------------------------------------------------------------

export async function listPuroEvidenceRequests(params?: Record<string, string>) {
  const q = params ? `?${new URLSearchParams(params).toString()}` : "";
  const res = await apiClient<{ success?: boolean; data?: unknown }>(
    `puro/evidence-requests${q}`,
    { method: "GET" },
  );
  return { ...res, list: asList(res?.data) };
}

export async function createPuroEvidenceRequest(body: Record<string, unknown>) {
  return apiClient("puro/evidence-requests", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function updatePuroEvidenceRequest(id: string, body: Record<string, unknown>) {
  return apiClient(`puro/evidence-requests/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function uploadPuroEvidence(evidenceRequestId: string, file: File) {
  let token: string | null = null;
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem("jwttoken");
      token = raw ? JSON.parse(raw) : null;
    } catch {
      token = null;
    }
  }
  const form = new FormData();
  form.append("file", file);

  const res = await fetch(
    `${API_BASE_URL}puro/evidence-requests/${encodeURIComponent(evidenceRequestId)}/evidence`,
    {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    },
  );
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message || `Upload failed (${res.status})`);
  }
  return data;
}

export async function createPuroExpectedFieldValue(
  evidenceRequestId: string,
  body: Record<string, unknown>,
) {
  return apiClient(`puro/evidence-requests/${encodeURIComponent(evidenceRequestId)}/values`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function createPuroBatch(periodId: string) {
  return apiClient(`puro/monitoring-periods/${encodeURIComponent(periodId)}/batches`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function listPuroBatchItems(evidenceRequestId: string) {
  const res = await apiClient<{ success?: boolean; data?: unknown }>(
    `puro/evidence-requests/${encodeURIComponent(evidenceRequestId)}/batch-items`,
    { method: "GET" },
  );
  return { ...res, list: asList(res?.data) };
}

// --------------------------------------------------------------------------
// Preflight + audit packages
// --------------------------------------------------------------------------

export async function getPuroReadiness(params: {
  facilityId?: string;
  monitoringPeriodId?: string;
}) {
  const q = new URLSearchParams();
  if (params.facilityId) q.set("facilityId", params.facilityId);
  if (params.monitoringPeriodId) q.set("monitoringPeriodId", params.monitoringPeriodId);
  return apiClient(`puro/readiness?${q.toString()}`, { method: "GET" });
}

export async function createPuroAuditPackage(
  facilityId: string,
  body: {
    subjects: Array<{ id: string; type: string }>;
    monitoringPeriodId?: string;
  },
) {
  return apiClient(`puro/facilities/${encodeURIComponent(facilityId)}/audit-packages`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function getPuroAuditPackage(id: string) {
  return apiClient(`puro/audit-packages/${encodeURIComponent(id)}`, { method: "GET" });
}

export async function listPuroLocalSubmissions(facilityId?: string) {
  const q = facilityId ? `?facilityId=${encodeURIComponent(facilityId)}` : "";
  return apiClient(`puro/submissions${q}`, { method: "GET" });
}

export const PURO_PERIOD_STORAGE_KEY = "selectedPuroPeriodId";
