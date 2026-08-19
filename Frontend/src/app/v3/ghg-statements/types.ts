import type { IsometricRemoval } from "../types/v3";
import type { GhgStatementView } from "../types/v3";

export type GhgStatementStatus =
  | "draft"
  | "submitted"
  | "in_review"
  | "verified"
  | "rejected";

export interface GhgStatementRemoval {
  id: string;
  co2e_net_removed_kg?: number | null;
  completed_at?: string | null;
  started_on?: string | null;
  status?: string | null;
}

export interface GhgStatementRecord {
  id: string;
  project_id: string;
  status: GhgStatementStatus;
  start_date: string | null;
  end_date: string | null;
  co2e_net_removed_kg: number | null;
  removals: GhgStatementRemoval[];
  created_at?: string | null;
  submitted_at?: string | null;
  version?: number | null;
  report_url?: string | null;
  verifier?: string | null;
  supplier_allocation?: string | null;
  buffer_pool_allocation?: string | null;
  raw?: Record<string, unknown>;
}

export interface MonitoringRequirement {
  id: string;
  name: string;
  description?: string;
  status?: string;
  fulfilled?: boolean;
}

export const GHG_STATEMENT_VIEWS: { key: GhgStatementView; label: string }[] = [
  { key: "details", label: "Details" },
  { key: "entries", label: "GHG Entries" },
  { key: "monitoring", label: "Monitoring" },
  { key: "emissions", label: "Reporting period emissions" },
  { key: "sensitivity", label: "Sensitivity analysis" },
  { key: "submissions", label: "Submissions" },
];

export function normalizeStatementStatus(value: unknown): GhgStatementStatus {
  const status = String(value || "draft").toLowerCase();
  if (
    status === "submitted" ||
    status === "in_review" ||
    status === "verified" ||
    status === "rejected"
  ) {
    return status;
  }
  return "draft";
}

export function normalizeStatement(node: Record<string, unknown>): GhgStatementRecord {
  const removalsRaw = (node.removals || node.removal_nodes || []) as unknown[];
  const removals = Array.isArray(removalsRaw)
    ? removalsRaw.map((item) => {
        const r = item as Record<string, unknown>;
        return {
          id: String(r.id || ""),
          co2e_net_removed_kg: r.co2e_net_removed_kg as number | null,
          completed_at: (r.completed_at || r.completed_on || null) as string | null,
          started_on: (r.started_on || null) as string | null,
          status: (r.status || null) as string | null,
        };
      })
    : [];

  const project = node.project as Record<string, unknown> | undefined;

  return {
    id: String(node.id || ""),
    project_id: String(node.project_id || project?.id || ""),
    status: normalizeStatementStatus(node.status),
    start_date: String(
      node.start_date ||
        node.start_on ||
        node.reporting_period_start ||
        "",
    ) || null,
    end_date: String(
      node.end_date || node.end_on || node.reporting_period_end || "",
    ) || null,
    co2e_net_removed_kg: (node.co2e_net_removed_kg as number | null) ?? null,
    removals,
    created_at: (node.created_at || null) as string | null,
    submitted_at: (node.submitted_at || null) as string | null,
    version: (node.version as number | null) ?? null,
    report_url: (node.report_url || node.public_report_url || null) as string | null,
    verifier: (node.verifier || node.verifier_name || null) as string | null,
    supplier_allocation: (node.supplier_allocation || null) as string | null,
    buffer_pool_allocation: (node.buffer_pool_allocation || null) as string | null,
    raw: node,
  };
}

export function statementStatusVariant(
  status: GhgStatementStatus,
): "draft" | "submitted" | "verified" | "default" | "missing" {
  switch (status) {
    case "draft":
      return "draft";
    case "submitted":
    case "in_review":
      return "submitted";
    case "verified":
      return "verified";
    case "rejected":
      return "missing";
    default:
      return "default";
  }
}

export function statementStatusLabel(status: GhgStatementStatus): string {
  switch (status) {
    case "in_review":
      return "IN REVIEW";
    case "rejected":
      return "REJECTED";
    default:
      return status.toUpperCase();
  }
}

export function removalsForStatement(
  allRemovals: IsometricRemoval[],
  statement: GhgStatementRecord,
): IsometricRemoval[] {
  const linkedIds = new Set(statement.removals.map((r) => r.id));
  if (linkedIds.size > 0) {
    return allRemovals.filter((r) => linkedIds.has(r.id) || r.ghg_statement_id === statement.id);
  }
  return allRemovals.filter((r) => r.ghg_statement_id === statement.id);
}
