import apiClient from "../schema";
import type { PreflightRun } from "./preflightAPI";

export type BatchStatus =
  | "uploaded"
  | "mapped"
  | "validating"
  | "validated"
  | "applied"
  | "failed";

export type PeriodPolicy = "exclude" | "include" | "clamp";

export type ColumnType = "timestamp" | "numeric" | "text" | "empty";

export interface ColumnProfile {
  name: string;
  index: number;
  type: ColumnType;
  inferredUnit: string | null;
  nullCount: number;
  filledCount: number;
  distinctCount: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  samples: string[];
}

export type AggregationRule =
  | "sum"
  | "mean"
  | "median"
  | "min"
  | "max"
  | "first"
  | "last"
  | "delta"
  | "integrate_over_time"
  | "weighted_mean"
  | "count";

export interface MappingRule {
  source_column: string;
  parameter: string;
  source_unit?: string | null;
  component_id: string;
  input_key: string;
  target_unit?: string | null;
  aggregation: AggregationRule;
  time_basis?: "second" | "minute" | "hour" | "day" | null;
  weight_column?: string | null;
}

export interface MonitoringBatch {
  id: string;
  localProjectId: string;
  isometricProjectId: string | null;
  entryId: string;
  periodStart: string | null;
  periodEnd: string | null;
  filename: string | null;
  contentType: string | null;
  byteSize: number | null;
  rowCount: number;
  columnCount: number;
  columnProfile: ColumnProfile[];
  timestampColumn: string | null;
  dataStart: string | null;
  dataEnd: string | null;
  isometricSourceId: string | null;
  status: BatchStatus;
  periodPolicy: PeriodPolicy;
  mappingProfileId: string | null;
  mappingRules: MappingRule[];
  dqRunId: string | null;
  errorMessage: string | null;
  supersededBy: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  readingCount?: number;
  appliedInputCount?: number;
  headers?: string[];
  preview?: Array<Array<string | number>>;
}

export interface BatchUploadResult {
  batch: MonitoringBatch;
  truncated: boolean;
  headers: string[];
  preview: Array<Array<string | number>>;
}

export interface MappingSuggestion {
  source_column: string;
  component_id: string;
  input_key: string;
  parameter: string;
  source_unit: string | null;
  target_unit: string | null;
  aggregation: AggregationRule;
  confidence: "name" | "unit" | "none";
}

export interface ComponentInputTarget {
  componentId: string;
  componentName: string;
  blueprintKey: string | null;
  inputs: Array<{
    inputKey: string;
    displayName: string;
    unit: string | null;
    hasDatapoint: boolean;
  }>;
}

export interface MappingContext {
  components: ComponentInputTarget[];
  suggestions: MappingSuggestion[];
  profiles: Array<{ id: string; name: string; rules: MappingRule[] }>;
}

export interface AggregateResult {
  componentId: string;
  componentName: string;
  inputKey: string;
  displayName: string;
  sourceColumn: string;
  parameter: string | null;
  aggregation: AggregationRule | "manual";
  value: number | null;
  unit: string | null;
  sourceUnit: string | null;
  conversionFactor: number | null;
  rowsUsed: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  series: Array<{ t: string; v: number }>;
  computationHash: string | null;
  status: "ready" | "no_data" | "manual" | "error";
  message: string | null;
}

export interface ComponentReadiness {
  componentId: string;
  componentName: string;
  filled: number;
  required: number;
  derived: number;
  missingInputs: string[];
}

export interface AggregatePreview {
  results: AggregateResult[];
  componentReadiness: ComponentReadiness[];
}

export interface ApplyResult {
  datapointsCreated: number;
  datapointsReused: number;
  componentsSynced: number;
  incompleteComponents: Array<{
    componentId: string;
    componentName: string;
    filled: number;
    required: number;
  }>;
  errors: Array<{ componentId: string; inputKey: string; message: string }>;
}

export interface ViolationRow {
  rowNumber: number;
  measuredAt: string;
  parameter: string;
  value: number | null;
  unit: string | null;
  qualityFlag: string | null;
  inPeriod: boolean;
}

type ApiEnvelope<T> = {
  success?: boolean;
  data?: T;
  message?: string;
};

const base = (projectId: string) =>
  `mrv/projects/${encodeURIComponent(projectId)}/monitoring`;

/** Multipart upload — `apiClient` omits the JSON Content-Type for FormData bodies. */
export async function uploadMonitoringBatch(
  projectId: string,
  entryId: string,
  file: File,
  extra: { isometricProjectId?: string | null; periodStart?: string; periodEnd?: string } = {},
): Promise<ApiEnvelope<BatchUploadResult>> {
  const form = new FormData();
  form.append("file", file);
  if (extra.isometricProjectId) form.append("isometricProjectId", extra.isometricProjectId);
  if (extra.periodStart) form.append("periodStart", extra.periodStart);
  if (extra.periodEnd) form.append("periodEnd", extra.periodEnd);

  return apiClient<ApiEnvelope<BatchUploadResult>>(
    `${base(projectId)}/entries/${encodeURIComponent(entryId)}/batches`,
    { method: "POST", body: form },
  );
}

export async function listMonitoringBatches(projectId: string, entryId: string) {
  return apiClient<ApiEnvelope<MonitoringBatch[]>>(
    `${base(projectId)}/entries/${encodeURIComponent(entryId)}/batches`,
  );
}

export async function getMonitoringBatch(
  projectId: string,
  batchId: string,
  opts: { preview?: boolean } = {},
) {
  const q = opts.preview === false ? "?preview=false" : "";
  return apiClient<ApiEnvelope<MonitoringBatch>>(
    `${base(projectId)}/batches/${encodeURIComponent(batchId)}${q}`,
  );
}

export async function deleteMonitoringBatch(projectId: string, batchId: string) {
  return apiClient<ApiEnvelope<null>>(
    `${base(projectId)}/batches/${encodeURIComponent(batchId)}`,
    { method: "DELETE" },
  );
}

export async function setBatchPeriodPolicy(
  projectId: string,
  batchId: string,
  periodPolicy: PeriodPolicy,
) {
  return apiClient<ApiEnvelope<MonitoringBatch>>(
    `${base(projectId)}/batches/${encodeURIComponent(batchId)}/period-policy`,
    { method: "POST", body: JSON.stringify({ periodPolicy }) },
  );
}

export async function getMappingContext(projectId: string, batchId: string) {
  return apiClient<ApiEnvelope<MappingContext>>(
    `${base(projectId)}/batches/${encodeURIComponent(batchId)}/mapping-context`,
  );
}

export async function saveBatchMapping(
  projectId: string,
  batchId: string,
  body: { rules: MappingRule[]; saveProfileName?: string },
) {
  return apiClient<ApiEnvelope<{ batch: MonitoringBatch; readingsWritten: number }>>(
    `${base(projectId)}/batches/${encodeURIComponent(batchId)}/mapping`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export async function startBatchDqRun(
  projectId: string,
  batchId: string,
  body: { lane?: "auto" | "local" } = {},
) {
  return apiClient<ApiEnvelope<{ runId: string; status: string; source: string }>>(
    `${base(projectId)}/batches/${encodeURIComponent(batchId)}/dq-run`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export async function getBatchDqRun(projectId: string, batchId: string, runId: string) {
  return apiClient<ApiEnvelope<PreflightRun>>(
    `${base(projectId)}/batches/${encodeURIComponent(batchId)}/dq-run/${encodeURIComponent(runId)}`,
  );
}

export async function getViolationRows(
  projectId: string,
  batchId: string,
  violationId: string,
) {
  return apiClient<ApiEnvelope<{ rows: ViolationRow[]; total: number }>>(
    `${base(projectId)}/batches/${encodeURIComponent(batchId)}/violations/${encodeURIComponent(
      violationId,
    )}/rows`,
  );
}

export async function getBatchAggregates(projectId: string, batchId: string) {
  return apiClient<ApiEnvelope<AggregatePreview>>(
    `${base(projectId)}/batches/${encodeURIComponent(batchId)}/aggregates`,
  );
}

export async function applyBatch(
  projectId: string,
  batchId: string,
  body: { overrideReason?: string } = {},
) {
  return apiClient<ApiEnvelope<ApplyResult>>(
    `${base(projectId)}/batches/${encodeURIComponent(batchId)}/apply`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export async function syncBatchEvidence(projectId: string, batchId: string) {
  return apiClient<ApiEnvelope<{ sourceId: string }>>(
    `${base(projectId)}/batches/${encodeURIComponent(batchId)}/sync-evidence`,
    { method: "POST" },
  );
}

export interface ProvenanceRecord {
  componentId: string;
  inputKey: string;
  datapointId: string | null;
  batchId: string;
  batchFilename: string | null;
  aggregation: string | null;
  rowsUsed: number;
  value: number | null;
  unit: string | null;
  overrideReason: string | null;
  dqGatePassed: boolean | null;
  appliedAt: string;
}

export async function getEntryProvenance(projectId: string, entryId: string) {
  return apiClient<ApiEnvelope<ProvenanceRecord[]>>(
    `${base(projectId)}/entries/${encodeURIComponent(entryId)}/provenance`,
  );
}

const TERMINAL = new Set(["completed", "failed"]);

/** Poll a batch DQ run until it reaches a terminal state. */
export async function pollBatchDqRun(
  projectId: string,
  batchId: string,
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
    const res = await getBatchDqRun(projectId, batchId, runId);
    last = res?.data || null;
    if (last) onProgress?.(last);
    if (TERMINAL.has(String(last?.status || "").toLowerCase())) return last!;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(last?.errorMessage || "Data quality check timed out");
}

export default {
  uploadMonitoringBatch,
  listMonitoringBatches,
  getMonitoringBatch,
  deleteMonitoringBatch,
  setBatchPeriodPolicy,
  getMappingContext,
  saveBatchMapping,
  startBatchDqRun,
  getBatchDqRun,
  getViolationRows,
  getBatchAggregates,
  applyBatch,
  syncBatchEvidence,
  getEntryProvenance,
  pollBatchDqRun,
};
