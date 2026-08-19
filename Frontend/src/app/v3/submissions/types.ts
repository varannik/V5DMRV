export type VvbIssueSeverity = "low" | "medium" | "high" | "critical";
export type VvbIssueStatus = "open" | "pending_reply" | "resolved" | "rejected" | "responded";

export interface VvbIssueReply {
  id: string;
  author: string;
  body: string;
  created_at: string;
}

export interface VvbIssue {
  id: string;
  project_id: string;
  isometric_issue_id?: string | null;
  title: string;
  body?: string;
  severity: VvbIssueSeverity;
  status: VvbIssueStatus;
  stage?: string | null;
  related_task_key?: string | null;
  author?: string;
  raised_by?: string;
  created_at: string;
  updated_at?: string;
  replies?: VvbIssueReply[];
}

export function isOpenIssue(issue: VvbIssue): boolean {
  return issue.status === "open" || issue.status === "pending_reply" || issue.status === "responded";
}

export function isBlockingSeverity(severity: VvbIssueSeverity): boolean {
  return severity === "critical" || severity === "high";
}

export const SEVERITY_VARIANT: Record<
  VvbIssueSeverity,
  "missing" | "default" | "submitted" | "draft"
> = {
  critical: "missing",
  high: "submitted",
  medium: "default",
  low: "draft",
};
