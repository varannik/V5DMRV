"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Spin, Tag } from "antd";
import { useRouter } from "next/navigation";
import {
  getLifecycle,
  getVVBReadiness,
  listIssues,
  listLifecycleEvents,
  STAGE_LABELS,
  type LifecycleResponse,
  type VVBReadinessResponse,
} from "@/app/services/api/parityAPI";
import {
  getProjectDocuments,
  getRequiredDocuments,
} from "@/app/services/api/documentAPI";
import { getTenantId } from "@/app/utils/localStorage";
import { useProjectWorkspace } from "@/app/shell/ProjectWorkspaceProvider";
import { projectPath, registryProjectPath } from "@/app/shell/types";
import LifecycleProgressStrip from "@/app/v3/submissions/components/LifecycleProgressStrip";
import apiClient from "@/app/services/schema";
import { getPreflightLatest } from "@/app/services/api/preflightAPI";
import styles from "@/app/projects/projects.module.css";
import ws from "@/app/shell/workspace.module.css";

interface OverviewData {
  lifecycle: LifecycleResponse | null;
  readiness: VVBReadinessResponse | null;
  openFindings: number;
  docsMissing: number;
  docsTotal: number;
  nextAction: { label: string; href: string } | null;
  recentEvents: Array<{ id?: string; type?: string; message?: string; created_at?: string }>;
  dqReadiness: number | null;
  dqGatePassed: boolean | null;
}

export default function IsometricOverview() {
  const router = useRouter();
  const {
    localProjectId,
    registryProjectId,
    registry,
    isometricProjectId,
    projectName,
    loading: ctxLoading,
  } = useProjectWorkspace();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const mrv = await apiClient<{ success?: boolean; data?: OverviewData }>(
        `mrv/projects/${localProjectId}/overview`,
        { method: "GET" },
      ).catch(() => null);

      if (mrv?.success && mrv.data) {
        const latest = await getPreflightLatest(localProjectId).catch(() => null);
        const run = latest?.data;
        let dqReadiness: number | null = null;
        if (run?.status === "completed" && run.readinessScore != null) {
          const n = Number(run.readinessScore);
          dqReadiness = n <= 1 ? Math.round(n * 100) : Math.round(n);
        }
        setData({
          ...mrv.data,
          dqReadiness,
          dqGatePassed:
            run?.status === "completed" ? (run.gatePassed ?? null) : null,
        });
        return;
      }

      const tenantId = getTenantId() || "";
      const [lifecycle, readiness, issuesRes, required, docs, events] = await Promise.all([
        getLifecycle(localProjectId).catch(() => null),
        getVVBReadiness(localProjectId).catch(() => null),
        listIssues(localProjectId, "open").catch(() => null),
        getRequiredDocuments(localProjectId).catch(() => null),
        getProjectDocuments(localProjectId, tenantId).catch(() => null),
        listLifecycleEvents(localProjectId, 8).catch(() => null),
      ]);

      const issues = Array.isArray(issuesRes?.data)
        ? issuesRes.data
        : Array.isArray(issuesRes?.issues)
          ? issuesRes.issues
          : [];
      const requiredList = [
        ...(required?.data?.required_reports || []),
        ...(required?.data?.supporting_documents || []),
      ];
      const uploadedTypes = new Set(
        (Array.isArray(docs?.data) ? docs.data : []).map((d) => d.document_type),
      );
      const docsMissing = requiredList.filter((r) => !uploadedTypes.has(r.document_type)).length;

      const incomplete = lifecycle?.tasks?.find(
        (t) => t.status !== "complete" && t.status !== "approved",
      );

      let nextAction: OverviewData["nextAction"] = null;
      if (issues.length > 0) {
        nextAction = {
          label: `Resolve ${issues.length} open finding${issues.length === 1 ? "" : "s"}`,
          href: registryProjectPath(registry, registryProjectId, "submissions"),
        };
      } else if (docsMissing > 0) {
        nextAction = {
          label: `Upload ${docsMissing} missing document${docsMissing === 1 ? "" : "s"}`,
          href: projectPath(localProjectId, "evidence"),
        };
      } else if (incomplete) {
        nextAction = {
          label: incomplete.title || incomplete.key || "Continue setup",
          href: projectPath(localProjectId, "overview"),
        };
      } else if (!isometricProjectId) {
        nextAction = {
          label: "Map this project to Isometric",
          href: "/settings/registries",
        };
      } else {
        nextAction = {
          label: "Review monitoring data for this period",
          href: projectPath(localProjectId, "monitoring"),
        };
      }

      const recentEvents = Array.isArray(events?.data)
        ? events.data
        : Array.isArray(events?.events)
          ? events.events
          : [];

      const latest = await getPreflightLatest(localProjectId).catch(() => null);
      const run = latest?.data;
      let dqReadiness: number | null = null;
      if (run?.status === "completed" && run.readinessScore != null) {
        const n = Number(run.readinessScore);
        dqReadiness = n <= 1 ? Math.round(n * 100) : Math.round(n);
      }

      setData({
        lifecycle,
        readiness,
        openFindings: issues.length,
        docsMissing,
        docsTotal: requiredList.length,
        nextAction,
        recentEvents,
        dqReadiness,
        dqGatePassed: run?.status === "completed" ? (run.gatePassed ?? null) : null,
      });
    } finally {
      setLoading(false);
    }
  }, [localProjectId, isometricProjectId]);

  useEffect(() => {
    if (!ctxLoading) load();
  }, [ctxLoading, load]);

  const health = useMemo(() => {
    if (!data) return [];
    return [
      {
        label: "Document validation",
        ok: data.docsMissing === 0,
        detail:
          data.docsTotal === 0
            ? "No required docs configured"
            : data.docsMissing === 0
              ? `${data.docsTotal}/${data.docsTotal} present`
              : `${data.docsMissing} missing`,
      },
      {
        label: "DQ readiness",
        ok: data.dqGatePassed !== false && (data.dqReadiness == null || data.dqReadiness >= 50),
        detail:
          data.dqReadiness != null
            ? `${data.dqReadiness}%${data.dqGatePassed === false ? " · gate failed" : data.dqGatePassed ? " · gate pass" : ""}`
            : "No Pre-flight run yet",
      },
      {
        label: "VVB readiness",
        ok: data.readiness?.mode !== "none" && Boolean(data.readiness),
        detail: data.readiness?.mode || "none",
      },
      {
        label: "Open findings",
        ok: data.openFindings === 0,
        detail: String(data.openFindings),
      },
      {
        label: "Registry mapping",
        ok: Boolean(isometricProjectId),
        detail: isometricProjectId ? "Mapped" : "Not mapped",
      },
    ];
  }, [data, isometricProjectId]);

  if (ctxLoading || loading) {
    return (
      <div className={ws.loadingWrap}>
        <Spin size="large" />
      </div>
    );
  }

  const stage = data?.lifecycle?.state?.stage;

  return (
    <div className={styles.page}>
      <div className={styles.heroRow}>
        <div className={styles.hero}>
          <h1 className={styles.heroTitle}>{projectName || "Project"}</h1>
          <p className={styles.heroSub}>
            {stage ? STAGE_LABELS[stage] || stage : "Lifecycle"} · Isometric
            {isometricProjectId ? "" : " · unmapped"}
          </p>
        </div>
        <Button type="primary" onClick={() => router.push(projectPath(localProjectId, "preflight"))}>
          Run checks
        </Button>
      </div>

      {data?.lifecycle && <LifecycleProgressStrip lifecycle={data.lifecycle} />}

      {data?.nextAction && (
        <Alert
          style={{ margin: "20px 0" }}
          type={data.openFindings > 0 ? "warning" : "info"}
          showIcon
          message="Next action"
          description={data.nextAction.label}
          action={
            <Button size="small" type="primary" onClick={() => router.push(data.nextAction!.href)}>
              Go
            </Button>
          }
        />
      )}

      <div className={styles.kpiRow} style={{ marginTop: 8 }}>
        {health.map((h) => (
          <div key={h.label} className={styles.kpi}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <div className={styles.kpiLabel}>{h.label}</div>
              <Tag color={h.ok ? "success" : "warning"}>{h.ok ? "OK" : "Attention"}</Tag>
            </div>
            <div className={styles.kpiValue} style={{ fontSize: 18, marginTop: 8 }}>
              {h.detail}
            </div>
          </div>
        ))}
      </div>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>This reporting period</h2>
        <div className={styles.attentionItem} style={{ cursor: "default" }}>
          <div className={styles.attentionBody}>
            <div className={styles.attentionName}>Continue monitoring & statements</div>
            <div className={styles.attentionMeta}>
              Import entries, attach evidence, then assemble a statement for submission.
            </div>
          </div>
          <Button onClick={() => router.push(projectPath(localProjectId, "monitoring"))}>
            Monitoring
          </Button>
          <Button type="primary" onClick={() => router.push(projectPath(localProjectId, "statements"))}>
            Statements
          </Button>
        </div>
      </section>

      {data?.recentEvents && data.recentEvents.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Recent activity</h2>
          <ul style={{ paddingLeft: 18, color: "rgba(10,22,34,0.65)", fontSize: 13 }}>
            {data.recentEvents.map((e, i) => (
              <li key={e.id || i} style={{ marginBottom: 6 }}>
                {e.message || e.type || "Event"}
                {e.created_at ? ` · ${new Date(e.created_at).toLocaleString()}` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
