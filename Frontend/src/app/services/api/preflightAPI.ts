import apiClient from "../schema";

export interface PreflightConfig {
  enabled: boolean;
  featureFlag?: boolean;
  configured?: boolean;
  healthy?: boolean;
  mode?: "datasentinel" | "heuristic";
  message?: string;
  apiUrl?: string | null;
}

export interface PreflightDimensionScores {
  [key: string]: number | null | undefined;
}

export interface PreflightViolation {
  id?: string;
  rule_id?: string;
  rule_name?: string | null;
  dimension?: string;
  severity?: string;
  affected_field?: string | null;
  record_count?: number;
  violation_detail?: Record<string, unknown>;
  confidence_score?: number;
  status?: string;
}

export interface PreflightRun {
  id: string;
  localProjectId?: string;
  periodKey?: string;
  status: string;
  datasentinelProjectId?: string | null;
  datasetId?: string | null;
  runId?: string | null;
  gatePassed?: boolean | null;
  readinessScore?: number | null;
  dimensionScores?: PreflightDimensionScores;
  highViolationCount?: number;
  criticalViolationCount?: number;
  totalViolations?: number;
  report?: Record<string, unknown> | null;
  violations?: PreflightViolation[] | null;
  errorMessage?: string | null;
  startedAt?: string;
  completedAt?: string | null;
  updatedAt?: string;
  source?: string;
}

type ApiEnvelope<T> = { success?: boolean; data?: T; message?: string; code?: string; fallback?: string };

export async function getPreflightConfig(projectId: string) {
  return apiClient<ApiEnvelope<PreflightConfig>>(
    `mrv/projects/${encodeURIComponent(projectId)}/preflight/config`,
  );
}

export async function startPreflightRun(
  projectId: string,
  body: { periodKey?: string; period?: string } = {},
) {
  return apiClient<ApiEnvelope<{ runId: string; status: string; periodKey?: string }>>(
    `mrv/projects/${encodeURIComponent(projectId)}/preflight/run`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export async function getPreflightStatus(projectId: string, runId: string) {
  return apiClient<ApiEnvelope<PreflightRun>>(
    `mrv/projects/${encodeURIComponent(projectId)}/preflight/status/${encodeURIComponent(runId)}`,
  );
}

export async function getPreflightLatest(projectId: string, periodKey?: string) {
  const q = periodKey ? `?periodKey=${encodeURIComponent(periodKey)}` : "";
  return apiClient<ApiEnvelope<PreflightRun | null>>(
    `mrv/projects/${encodeURIComponent(projectId)}/preflight/latest${q}`,
  );
}

export async function getMrvSubmitGate(projectId: string, periodKey?: string) {
  const q = periodKey ? `?periodKey=${encodeURIComponent(periodKey)}` : "";
  return apiClient<
    ApiEnvelope<{
      canSubmit?: boolean;
      reasons?: Array<{ key: string; message: string; href?: string; severity?: string }>;
      docsMissing?: number;
      openFindings?: number;
      dq?: {
        mode?: string;
        hasRun?: boolean;
        status?: string | null;
        gatePassed?: boolean | null;
        highViolationCount?: number;
        readinessScore?: number | null;
      } | null;
      rawData?: {
        appliedInputs: number;
        batches: number;
        untraced: number;
        overridden: number;
      } | null;
    }>
  >(`mrv/projects/${encodeURIComponent(projectId)}/submit-gate${q}`);
}

const TERMINAL = new Set(["completed", "failed"]);

/** Poll until completed/failed or timeout. */
export async function pollPreflightUntilDone(
  projectId: string,
  runId: string,
  {
    intervalMs = 2000,
    maxAttempts = 90,
    onProgress,
  }: {
    intervalMs?: number;
    maxAttempts?: number;
    onProgress?: (run: PreflightRun) => void;
  } = {},
): Promise<PreflightRun> {
  let last: PreflightRun | null = null;
  for (let i = 0; i < maxAttempts; i += 1) {
    const res = await getPreflightStatus(projectId, runId);
    last = res?.data || null;
    if (last) onProgress?.(last);
    const st = String(last?.status || "").toLowerCase();
    if (TERMINAL.has(st)) return last!;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(last?.errorMessage || "Pre-flight timed out while waiting for DataSentinel");
}

export default {
  getPreflightConfig,
  startPreflightRun,
  getPreflightStatus,
  getPreflightLatest,
  getMrvSubmitGate,
  pollPreflightUntilDone,
};
