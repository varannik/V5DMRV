"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Tooltip, message } from "antd";
import { ReloadOutlined, SendOutlined, SyncOutlined } from "@ant-design/icons";
import {
  generateAndSubmitGhg,
  getLifecycle,
  getLifecycleTimeline,
  getSandboxStatus,
  getVVBReadiness,
  openLifecycleStream,
  STAGE_LABELS,
  type LifecycleResponse,
  type LifecycleStage,
  type SandboxStatus,
  type VVBReadinessResponse,
} from "@/app/services/api/parityAPI";
import { getIsometricGhgStatements, getIsometricRemovals, getIsometricDatapoints } from "@/app/services/api/isometricAPI";
import { getAIVerificationPreCheck } from "@/app/services/api/isometricAPI";
import {
  getProjectDocuments,
  getRequiredDocuments,
} from "@/app/services/api/documentAPI";
import {
  getMrvSubmitGate,
  getPreflightConfig,
} from "@/app/services/api/preflightAPI";
import { getTenantId } from "@/app/utils/localStorage";
import { parseApiNodes } from "../utils/parseApi";
import { useRouter } from "next/navigation";
import { projectPath } from "@/app/shell/types";
import V3PageHeader from "../components/V3PageHeader";
import V3StatusBadge from "../components/V3StatusBadge";
import { useVvbIssues } from "./hooks/useVvbIssues";
import { useSubmissionGate } from "./hooks/useSubmissionGate";
import VvbIssuesPanel from "./components/VvbIssuesPanel";
import LifecycleProgressStrip from "./components/LifecycleProgressStrip";
import SubmissionReadiness from "./components/SubmissionReadiness";
import PreSubmissionCheck from "./components/PreSubmissionCheck";
import SubmissionHistory from "./components/SubmissionHistory";
import styles from "../v3.module.css";

interface SubmissionsPageProps {
  isometricProjectId: string;
  localProjectId: string | null;
}

export default function SubmissionsPage({
  isometricProjectId,
  localProjectId,
}: SubmissionsPageProps) {
  const router = useRouter();
  const [messageApi, contextHolder] = message.useMessage();
  const [lifecycle, setLifecycle] = useState<LifecycleResponse | null>(null);
  const [vvbReadiness, setVvbReadiness] = useState<VVBReadinessResponse | null>(null);
  const [sandbox, setSandbox] = useState<SandboxStatus | null>(null);
  const [historyEvents, setHistoryEvents] = useState<
    Array<{ id: string; title: string; detail?: string; timestamp?: string }>
  >([]);
  const [hasDraftStatement, setHasDraftStatement] = useState(false);
  const [draftStatementId, setDraftStatementId] = useState<string | null>(null);
  const [hasSubmittedStatement, setHasSubmittedStatement] = useState(false);
  const [aiPreCheckPass, setAiPreCheckPass] = useState(false);
  const [aiHighRiskCount, setAiHighRiskCount] = useState(0);
  const [dqGatePassed, setDqGatePassed] = useState<boolean | null>(null);
  const [dqHighViolations, setDqHighViolations] = useState(0);
  const [dqRequiresRun, setDqRequiresRun] = useState(false);
  const [rawDataGate, setRawDataGate] = useState<{
    appliedInputs: number;
    batches: number;
    untraced: number;
    overridden: number;
  } | null>(null);
  const [docsMissing, setDocsMissing] = useState(0);
  const [datapointsMissingSources, setDatapointsMissingSources] = useState(0);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const {
    issues,
    allIssues,
    openIssues,
    criticalCount,
    filter,
    setFilter,
    loading: issuesLoading,
    refresh: refreshIssues,
    reply,
    resolve,
  } = useVvbIssues({ localProjectId });

  const refreshMeta = useCallback(async () => {
    if (!localProjectId) return;
    setLoadingMeta(true);
    try {
      const [lifecycleRes, readinessRes, sandboxRes, timelineRes, statementsRes, required, docs, datapointsRes] =
        await Promise.all([
          getLifecycle(localProjectId).catch(() => null),
          getVVBReadiness(localProjectId).catch(() => null),
          getSandboxStatus(localProjectId).catch(() => null),
          getLifecycleTimeline(localProjectId, 20).catch(() => null),
          getIsometricGhgStatements({ project_id: isometricProjectId }).catch(() => null),
          getRequiredDocuments(localProjectId).catch(() => null),
          getProjectDocuments(localProjectId, getTenantId() || "").catch(() => null),
          getIsometricDatapoints({ project_id: isometricProjectId }).catch(() => null),
        ]);

      if (lifecycleRes) setLifecycle(lifecycleRes);
      if (readinessRes) setVvbReadiness(readinessRes);
      if (sandboxRes) setSandbox(sandboxRes);

      const statements = parseApiNodes<{ id: string; status?: string }>(statementsRes);
      const draft = statements.find((s) => String(s.status || "draft").toLowerCase() === "draft");
      setHasDraftStatement(Boolean(draft));
      setDraftStatementId(draft?.id || null);
      setHasSubmittedStatement(
        statements.some((s) => {
          const st = String(s.status || "").toLowerCase();
          return st && st !== "draft";
        }),
      );

      const requiredList = [
        ...(required?.data?.required_reports || []),
        ...(required?.data?.supporting_documents || []),
      ];
      const uploaded = new Set((docs?.data || []).map((d) => d.document_type));
      setDocsMissing(requiredList.filter((r) => !uploaded.has(r.document_type)).length);

      const datapoints = parseApiNodes<{ source_ids?: string[] }>(datapointsRes);
      setDatapointsMissingSources(
        datapoints.filter((dp) => !Array.isArray(dp.source_ids) || dp.source_ids.length === 0)
          .length,
      );

      // Prefer DataSentinel submit-gate when Platform is enabled; else heuristic + session.
      let high = 0;
      let dqPassed: boolean | null = null;
      let dqHigh = 0;
      let needsDqRun = false;

      const [cfgRes, gateRes] = await Promise.all([
        getPreflightConfig(localProjectId).catch(() => null),
        getMrvSubmitGate(localProjectId).catch(() => null),
      ]);
      const platformOn = Boolean(cfgRes?.data?.enabled);
      // Raw-data provenance gates regardless of whether Platform DQ is enabled:
      // the local engine also produces a gate verdict.
      setRawDataGate(gateRes?.data?.rawData || null);

      if (platformOn) {
        if (gateRes?.data?.dq) {
          const dq = gateRes.data.dq;
          needsDqRun = !dq.hasRun || dq.status !== "completed";
          dqPassed = needsDqRun ? null : dq.gatePassed ?? null;
          dqHigh = Number(dq.highViolationCount || 0);
          high = dqHigh;
          setAiPreCheckPass(!needsDqRun && dq.gatePassed !== false && dqHigh === 0);
        } else {
          needsDqRun = true;
          setAiPreCheckPass(false);
        }
      } else {
        try {
          const stored =
            typeof window !== "undefined"
              ? sessionStorage.getItem(`preflightHigh:${localProjectId}`)
              : null;
          if (stored != null && stored !== "") high = Math.max(0, Number(stored) || 0);
        } catch {
          /* ignore */
        }
        if (high === 0) {
          const removalsRes = await getIsometricRemovals({
            project_id: isometricProjectId,
          }).catch(() => null);
          const nodes = Array.isArray(removalsRes?.data)
            ? removalsRes.data
            : Array.isArray(removalsRes?.data?.nodes)
              ? removalsRes.data.nodes
              : [];
          if (nodes.length === 0) high = 1;
          const precheck = await getAIVerificationPreCheck({
            projectId: isometricProjectId,
            submissionData: {
              projectId: isometricProjectId,
              localProjectId,
              removalsCount: nodes.length,
            },
          }).catch(() => null);
          if (precheck?.success === false || precheck?.pass === false) {
            const issuesList = Array.isArray(precheck?.issues)
              ? precheck.issues
              : Array.isArray(precheck?.data?.issues)
                ? precheck.data.issues
                : [];
            high = Math.max(
              high,
              issuesList.filter(
                (i: { severity?: string }) =>
                  String(i.severity || "").toLowerCase() === "high",
              ).length || (issuesList.length > 0 ? 1 : 0),
            );
          } else if (precheck?.pass === true || precheck?.success === true) {
            setAiPreCheckPass(true);
          }
        }
        if (high === 0) setAiPreCheckPass(true);
      }

      setDqGatePassed(platformOn ? (needsDqRun ? false : dqPassed) : null);
      setDqHighViolations(platformOn ? dqHigh : 0);
      setDqRequiresRun(platformOn && needsDqRun);
      setAiHighRiskCount(high);

      const events = (timelineRes?.events || []).map((event: Record<string, unknown>, index) => ({
        id: String(event.id || index),
        title: String(event.title || event.event_type || "Lifecycle event"),
        detail: event.detail ? String(event.detail) : undefined,
        timestamp: event.created_at ? String(event.created_at) : undefined,
      }));
      setHistoryEvents(events);
    } finally {
      setLoadingMeta(false);
    }
  }, [isometricProjectId, localProjectId]);

  useEffect(() => {
    refreshMeta();
  }, [refreshMeta]);

  useEffect(() => {
    if (!localProjectId) return;
    let es: EventSource | null = null;
    try {
      es = openLifecycleStream(localProjectId);
      es.addEventListener("snapshot", (ev: MessageEvent) => {
        try {
          setLifecycle(JSON.parse(ev.data));
        } catch {
          /* ignore */
        }
      });
      es.addEventListener("update", (ev: MessageEvent) => {
        try {
          setLifecycle(JSON.parse(ev.data));
        } catch {
          /* ignore */
        }
      });
    } catch {
      /* ignore */
    }
    return () => es?.close();
  }, [localProjectId]);

  const gate = useSubmissionGate({
    issues: allIssues,
    lifecycle,
    vvbReadiness,
    aiPreCheckPass,
    hasDraftStatement,
    docsMissing,
    datapointsMissingSources,
    aiHighRiskCount,
    localProjectId,
    hardenDocGate: true,
    hardenAiGate: true,
    dqGatePassed,
    dqHighViolations,
    dqRequiresRun,
    rawData: rawDataGate,
  });

  const refreshAll = async () => {
    await Promise.all([refreshIssues(), refreshMeta()]);
  };

  const handleSubmit = async () => {
    if (!draftStatementId || !localProjectId) {
      messageApi.warning("Create a draft GHG statement before submitting.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await generateAndSubmitGhg(draftStatementId, {
        projectId: localProjectId,
      });
      messageApi.success(
        gate.needsResubmit || hasSubmittedStatement
          ? "Resubmitted for verification"
          : "Submitted for verification",
      );
      if (res?.report?.url) {
        messageApi.info(`Report URL: ${res.report.url}`, 6);
      }
      await refreshAll();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  const loopBanner = useMemo(() => {
    if (!localProjectId) return null;
    if (gate.blockingIssues.length > 0) {
      return {
        type: "error" as const,
        title: "Findings block resubmit",
        body: `Resolve ${gate.blockingIssues.length} critical/high finding${gate.blockingIssues.length === 1 ? "" : "s"}, then re-run checks and resubmit.`,
        primary: { label: "Review findings", href: "#findings" },
        secondary: {
          label: "Evidence",
          href: projectPath(localProjectId, "evidence"),
        },
      };
    }
    if (gate.openIssueCount > 0) {
      return {
        type: "warning" as const,
        title: "Open findings in review",
        body: "Fix the underlying data or documents, mark findings resolved, then resubmit.",
        primary: { label: "Review findings", href: "#findings" },
        secondary: {
          label: "Pre-flight",
          href: projectPath(localProjectId, "preflight"),
        },
      };
    }
    if (docsMissing > 0) {
      return {
        type: "warning" as const,
        title: "Evidence incomplete",
        body: `${docsMissing} required document${docsMissing === 1 ? "" : "s"} missing — submission is blocked until Evidence is complete.`,
        primary: {
          label: "Open Evidence",
          href: projectPath(localProjectId, "evidence"),
        },
      };
    }
    if (hasSubmittedStatement && gate.canSubmit) {
      return {
        type: "success" as const,
        title: "Ready to resubmit",
        body: "Gates pass. You can resubmit the draft statement for verification.",
      };
    }
    if (gate.canSubmit) {
      return {
        type: "success" as const,
        title: "Ready to submit",
        body: "Lifecycle gates pass. Submit when the statement package is final.",
      };
    }
    return {
      type: "info" as const,
      title: "Submission loop",
      body: "Complete readiness checks below, then submit. Findings from the registry appear here for fix → resubmit.",
      secondary: {
        label: "Overview",
        href: projectPath(localProjectId, "overview"),
      },
    };
  }, [
    docsMissing,
    gate.blockingIssues.length,
    gate.canSubmit,
    gate.openIssueCount,
    hasSubmittedStatement,
    localProjectId,
  ]);

  const submitLabel =
    gate.needsResubmit || hasSubmittedStatement ? "Resubmit" : "Submit";
  const submitTooltip = gate.canSubmit
    ? gate.needsResubmit || hasSubmittedStatement
      ? "Resubmit for verification"
      : "Submit for verification"
    : gate.blockReasons[0] || "Complete gates first";

  const vvbBadgeVariant = useMemo(() => {
    if (vvbReadiness?.tone === "green") return "verified";
    if (vvbReadiness?.tone === "amber") return "submitted";
    return "missing";
  }, [vvbReadiness?.tone]);

  const stageLabel = gate.stage
    ? STAGE_LABELS[gate.stage as LifecycleStage] || gate.stage
    : null;

  if (!localProjectId) {
    return (
      <Alert
        type="warning"
        showIcon
        message="Local project mapping missing"
        description="Map this Isometric project in Settings → Registries to unlock findings, lifecycle, and submission."
        action={
          <Button size="small" type="primary" onClick={() => router.push("/settings/registries")}>
            Settings
          </Button>
        }
      />
    );
  }

  return (
    <>
      {contextHolder}
      <V3PageHeader
        title="Submissions & Status"
        subtitle="Lifecycle, findings, and submit/resubmit — the closed verification loop."
        meta={
          <>
            {stageLabel ? <V3StatusBadge label={stageLabel} variant="submitted" /> : null}
            {vvbReadiness ? (
              <V3StatusBadge label={vvbReadiness.label} variant={vvbBadgeVariant} />
            ) : null}
          </>
        }
        actions={
          <Button icon={<ReloadOutlined />} onClick={refreshAll} loading={loadingMeta || issuesLoading}>
            Refresh
          </Button>
        }
      />

      {sandbox?.isSandbox ? (
        <Alert
          type="info"
          showIcon
          message="Sandbox mode"
          description="This project is marked as sandbox. Submission behaviour may differ from production verification."
          style={{ marginBottom: 16 }}
        />
      ) : null}

      {loopBanner ? (
        <Alert
          type={loopBanner.type}
          showIcon
          message={loopBanner.title}
          description={loopBanner.body}
          style={{ marginBottom: 16 }}
          action={
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {loopBanner.primary ? (
                <Button
                  size="small"
                  type="primary"
                  onClick={() => {
                    if (loopBanner.primary!.href.startsWith("#")) {
                      document
                        .querySelector(loopBanner.primary!.href)
                        ?.scrollIntoView({ behavior: "smooth" });
                    } else {
                      router.push(loopBanner.primary!.href);
                    }
                  }}
                >
                  {loopBanner.primary.label}
                </Button>
              ) : null}
              {loopBanner.secondary ? (
                <Button size="small" onClick={() => router.push(loopBanner.secondary!.href)}>
                  {loopBanner.secondary.label}
                </Button>
              ) : null}
            </div>
          }
        />
      ) : null}

      {gate.blockReasonDetails?.map((reason) => (
        <Alert
          key={reason.key}
          type="error"
          showIcon
          message={reason.message}
          description="Submission blocked until this is resolved."
          style={{ marginBottom: 12 }}
          action={
            reason.href ? (
              <Button size="small" onClick={() => router.push(reason.href!)}>
                Fix
              </Button>
            ) : null
          }
        />
      ))}

      {gate.softReasons.map((reason) => (
        <Alert
          key={reason.key}
          type="warning"
          showIcon
          message={reason.message}
          description="Advisory — not currently blocking submit."
          style={{ marginBottom: 12 }}
          action={
            reason.href ? (
              <Button size="small" onClick={() => router.push(reason.href!)}>
                Fix
              </Button>
            ) : null
          }
        />
      ))}

      <div id="findings">
        <VvbIssuesPanel
          issues={issues}
          openCount={openIssues.length}
          criticalCount={criticalCount}
          loading={issuesLoading}
          filter={filter}
          onFilterChange={setFilter}
          isometricProjectId={isometricProjectId}
          localProjectId={localProjectId}
          onReply={reply}
          onResolve={resolve}
        />
      </div>

      <LifecycleProgressStrip lifecycle={lifecycle} />
      <SubmissionReadiness items={gate.readinessItems} />
      <PreSubmissionCheck
        isometricProjectId={isometricProjectId}
        onComplete={setAiPreCheckPass}
      />

      <div className={styles.submitActionRow}>
        {!gate.canSubmit && gate.blockReasons.length > 0 ? (
          <p className={styles.submitBlockReason}>{gate.blockReasons.join(" · ")}</p>
        ) : null}
        <Tooltip title={submitTooltip}>
          <Button
            type="primary"
            size="large"
            icon={
              gate.needsResubmit || hasSubmittedStatement ? <SyncOutlined /> : <SendOutlined />
            }
            loading={submitting}
            disabled={!gate.canSubmit}
            onClick={handleSubmit}
          >
            {submitLabel}
          </Button>
        </Tooltip>
      </div>

      <SubmissionHistory events={historyEvents} loading={loadingMeta} />
    </>
  );
}
