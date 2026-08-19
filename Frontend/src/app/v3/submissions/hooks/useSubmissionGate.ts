"use client";

import { useMemo } from "react";
import type { LifecycleResponse, VVBReadinessResponse } from "@/app/services/api/parityAPI";
import { projectPath } from "@/app/shell/types";
import type { VvbIssue } from "../types";
import { isOpenIssue } from "../types";

export interface SoftGateReason {
  key: string;
  message: string;
  href?: string;
  severity: "block" | "warn";
}

interface UseSubmissionGateOptions {
  issues: VvbIssue[];
  lifecycle: LifecycleResponse | null;
  vvbReadiness: VVBReadinessResponse | null;
  aiPreCheckPass: boolean;
  hasDraftStatement: boolean;
  docsMissing?: number;
  /** Soft warn: project datapoints with empty source_ids. */
  datapointsMissingSources?: number;
  aiHighRiskCount?: number;
  localProjectId?: string | null;
  /** When true, missing docs hard-block submit. */
  hardenDocGate?: boolean;
  /** When true, AI high-risk findings hard-block submit (P4). */
  hardenAiGate?: boolean;
  /** DataSentinel / Platform gate — when set, overrides heuristic AI for DQ. */
  dqGatePassed?: boolean | null;
  dqHighViolations?: number;
  /** Soft/block when no Platform run exists yet for the period (flag on). */
  dqRequiresRun?: boolean;
  /** Raw-derived inputs applied from the Raw data tab, from getSubmitGate. */
  rawData?: {
    appliedInputs: number;
    batches: number;
    /** Inputs that trace to neither a passing DQ run nor a recorded override. */
    untraced: number;
    overridden: number;
  } | null;
}

export function useSubmissionGate({
  issues,
  lifecycle,
  vvbReadiness,
  aiPreCheckPass,
  hasDraftStatement,
  docsMissing = 0,
  datapointsMissingSources = 0,
  aiHighRiskCount = 0,
  localProjectId,
  hardenDocGate = true,
  hardenAiGate = true,
  dqGatePassed = null,
  dqHighViolations = 0,
  dqRequiresRun = false,
  rawData = null,
}: UseSubmissionGateOptions) {
  return useMemo(() => {
    const openIssues = issues.filter(isOpenIssue);
    const blockingIssues = openIssues.filter((issue) =>
      ["critical", "high"].includes(issue.severity),
    );

    const vvbIssuesTask = lifecycle?.tasks?.find((task) => task.key === "vvb_issues");
    const vvbIssuesTaskComplete =
      !vvbIssuesTask || vvbIssuesTask.status === "complete" || vvbIssuesTask.status === "approved";

    const blockReasons: SoftGateReason[] = [];
    const softReasons: SoftGateReason[] = [];
    const useDqGate = dqGatePassed !== null || dqRequiresRun || dqHighViolations > 0;

    const pushBlock = (key: string, message: string, href?: string) => {
      blockReasons.push({ key, message, href, severity: "block" });
    };

    if (blockingIssues.length > 0) {
      pushBlock(
        "critical_findings",
        `${blockingIssues.length} critical/high VVB finding${blockingIssues.length === 1 ? "" : "s"} must be resolved`,
        localProjectId ? projectPath(localProjectId, "submissions") : undefined,
      );
    }
    if (openIssues.length > 0 && blockingIssues.length === 0) {
      pushBlock(
        "open_findings",
        `${openIssues.length} open VVB finding${openIssues.length === 1 ? "" : "s"} remain`,
      );
    }
    if (!vvbIssuesTaskComplete) {
      pushBlock("vvb_task", "Lifecycle task “VVB issues closed” is not complete");
    }
    if (vvbReadiness?.mode === "none") {
      pushBlock(
        "vvb_engagement",
        "Assign a VVB or complete self-attestation before submission",
      );
    }
    if (!useDqGate && !aiPreCheckPass) {
      pushBlock(
        "precheck",
        "Run pre-submission data checks first",
        localProjectId ? projectPath(localProjectId, "preflight") : undefined,
      );
    }
    if (!hasDraftStatement) {
      pushBlock(
        "draft_statement",
        "Create a draft GHG statement before submitting",
        localProjectId ? projectPath(localProjectId, "statements") : undefined,
      );
    }

    if (docsMissing > 0 && localProjectId) {
      const docReason: SoftGateReason = {
        key: "docs_missing",
        message: `${docsMissing} required document${docsMissing === 1 ? "" : "s"} missing`,
        href: projectPath(localProjectId, "evidence"),
        severity: hardenDocGate ? "block" : "warn",
      };
      if (hardenDocGate) blockReasons.push(docReason);
      else softReasons.push(docReason);
    }

    if (datapointsMissingSources > 0 && localProjectId) {
      softReasons.push({
        key: "datapoint_sources",
        message: `${datapointsMissingSources} datapoint${datapointsMissingSources === 1 ? "" : "s"} missing evidence sources`,
        href: projectPath(localProjectId, "monitoring"),
        severity: "warn",
      });
    }

    if (useDqGate && localProjectId) {
      if (dqRequiresRun) {
        pushBlock(
          "dq_preflight_required",
          "Run Pre-flight before submit",
          projectPath(localProjectId, "preflight"),
        );
      } else if (dqGatePassed === false || dqHighViolations > 0) {
        pushBlock(
          "dq_gate",
          dqHighViolations > 0
            ? `${dqHighViolations} high/critical DQ violation${dqHighViolations === 1 ? "" : "s"}`
            : "Data quality gate failed",
          projectPath(localProjectId, "preflight"),
        );
      }
    } else if (aiHighRiskCount > 0 && localProjectId) {
      const aiReason: SoftGateReason = {
        key: "ai_high",
        message: `${aiHighRiskCount} high-risk pre-flight finding${aiHighRiskCount === 1 ? "" : "s"}`,
        href: projectPath(localProjectId, "preflight"),
        severity: hardenAiGate ? "block" : "warn",
      };
      if (hardenAiGate) blockReasons.push(aiReason);
      else softReasons.push(aiReason);
    }

    // Raw-derived inputs are only as trustworthy as the DQ run behind them.
    if (rawData && rawData.appliedInputs > 0 && localProjectId) {
      if (rawData.untraced > 0) {
        pushBlock(
          "raw_data_dq_untraced",
          `${rawData.untraced} raw-derived input${rawData.untraced === 1 ? "" : "s"} do not trace to a passing data quality run`,
          projectPath(localProjectId, "monitoring"),
        );
      }
      if (rawData.overridden > 0) {
        softReasons.push({
          key: "raw_data_dq_overridden",
          message: `${rawData.overridden} raw-derived input${rawData.overridden === 1 ? "" : "s"} applied with a data quality override`,
          href: projectPath(localProjectId, "monitoring"),
          severity: "warn",
        });
      }
    }

    const rawDataBlocks = Boolean(rawData && rawData.untraced > 0);

    const dqBlocks =
      useDqGate &&
      (dqRequiresRun || dqGatePassed === false || dqHighViolations > 0);
    const aiBlocks =
      !useDqGate &&
      ((!aiPreCheckPass) || (hardenAiGate && aiHighRiskCount > 0));

    const canSubmit =
      blockingIssues.length === 0 &&
      openIssues.length === 0 &&
      vvbIssuesTaskComplete &&
      vvbReadiness?.mode !== "none" &&
      hasDraftStatement &&
      !(hardenDocGate && docsMissing > 0) &&
      !dqBlocks &&
      !rawDataBlocks &&
      !aiBlocks;

    const readinessItems = [
      {
        key: "lca",
        label: "LCA inputs synced",
        complete: Boolean(
          lifecycle?.tasks?.find((t) => t.key === "lca")?.status === "complete",
        ),
      },
      {
        key: "project_emissions",
        label: "Project emissions",
        complete: Boolean(
          lifecycle?.tasks?.find((t) => t.key === "project_emissions")?.status === "complete",
        ),
      },
      {
        key: "vvb_issues",
        label: "VVB findings closed",
        complete: vvbIssuesTaskComplete && openIssues.length === 0,
        detail: `${openIssues.length} open`,
      },
      {
        key: "vvb_engagement",
        label: "VVB engagement assigned",
        complete: vvbReadiness?.mode !== "none",
      },
      {
        key: "ghg_statement",
        label: "GHG statement draft",
        complete: hasDraftStatement,
      },
      {
        key: "documents",
        label: "Evidence documents",
        complete: docsMissing === 0,
        detail: docsMissing > 0 ? `${docsMissing} missing` : "complete",
      },
      {
        key: "datapoint_sources",
        label: "Datapoint evidence links",
        complete: datapointsMissingSources === 0,
        detail:
          datapointsMissingSources > 0
            ? `${datapointsMissingSources} unlinked`
            : "complete",
      },
      {
        key: "ai_preflight",
        label: useDqGate ? "Pre-flight DQ" : "Pre-flight AI",
        complete: useDqGate
          ? !dqRequiresRun && dqGatePassed !== false && dqHighViolations === 0
          : aiHighRiskCount === 0 && aiPreCheckPass,
        detail: useDqGate
          ? dqRequiresRun
            ? "pending"
            : dqHighViolations > 0
              ? `${dqHighViolations} high`
              : dqGatePassed === false
                ? "gate failed"
                : "pass"
          : aiHighRiskCount > 0
            ? `${aiHighRiskCount} high`
            : aiPreCheckPass
              ? "pass"
              : "pending",
      },
    ];

    if (rawData && rawData.appliedInputs > 0) {
      readinessItems.push({
        key: "raw_data_provenance",
        label: "Raw data traceability",
        complete: rawData.untraced === 0,
        detail:
          rawData.untraced > 0
            ? `${rawData.untraced} untraced`
            : rawData.overridden > 0
              ? `${rawData.overridden} overridden`
              : `${rawData.appliedInputs} traced`,
      });
    }

    const stage = lifecycle?.state?.stage || null;
    const needsResubmit = openIssues.length > 0 && ["vvb_review", "awaiting_verification", "validated"].includes(String(stage));

    return {
      canSubmit,
      blockReasons: blockReasons.map((r) => r.message),
      blockReasonDetails: blockReasons,
      softReasons,
      mode: (hardenDocGate && hardenAiGate
        ? "block"
        : hardenDocGate || hardenAiGate
          ? "mixed"
          : "warn") as "warn" | "mixed" | "block",
      openIssues,
      blockingIssues,
      vvbIssuesTaskComplete,
      readinessItems,
      openIssueCount: lifecycle?.state?.open_issues ?? openIssues.length,
      needsResubmit,
      stage,
    };
  }, [
    aiHighRiskCount,
    aiPreCheckPass,
    datapointsMissingSources,
    docsMissing,
    dqGatePassed,
    dqHighViolations,
    dqRequiresRun,
    hardenAiGate,
    hardenDocGate,
    hasDraftStatement,
    issues,
    lifecycle,
    localProjectId,
    rawData,
    vvbReadiness?.mode,
  ]);
}
