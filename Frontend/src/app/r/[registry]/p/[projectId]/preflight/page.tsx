"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Progress, Select, Spin, Tag, message } from "antd";
import { ThunderboltOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import dayjs from "dayjs";
import { getAIVerificationPreCheck, getIsometricRemovals, getIsometricDatapoints } from "@/app/services/api/isometricAPI";
import {
  getPreflightConfig,
  getPreflightLatest,
  pollPreflightUntilDone,
  startPreflightRun,
  type PreflightRun,
  type PreflightViolation,
} from "@/app/services/api/preflightAPI";
import { useProjectWorkspace } from "@/app/shell/ProjectWorkspaceProvider";
import { projectPath, registryProjectPath } from "@/app/shell/types";
import { monitoringEntryHref } from "@/app/shell/workspaceLinks";
import { parseApiNodes } from "@/app/v3/utils/parseApi";
import styles from "@/app/projects/projects.module.css";
import ws from "@/app/shell/workspace.module.css";
import PuroPreflightPage from "@/app/shell/puro/PuroPreflightPage";
import WorkspaceGate from "@/app/shell/WorkspaceGate";

interface AnomalyItem {
  id: string;
  severity: "high" | "medium" | "low";
  what: string;
  why: string;
  confidence: string;
  fixHref?: string;
  fixLabel?: string;
}

const DQ_DIMENSIONS = [
  "completeness",
  "integrity",
  "timeliness",
  "uniqueness",
  "accuracy",
  "consistency",
  "relevance",
  "readiness",
] as const;

function readinessPercent(score: number | null | undefined): number | null {
  if (score == null || Number.isNaN(Number(score))) return null;
  const n = Number(score);
  if (n <= 1) return Math.round(n * 100);
  return Math.round(Math.min(100, n));
}

function mapViolation(v: PreflightViolation, localProjectId: string): AnomalyItem {
  const sevRaw = String(v.severity || "medium").toLowerCase();
  const severity: AnomalyItem["severity"] =
    sevRaw === "critical" || sevRaw === "high" || sevRaw === "error"
      ? "high"
      : sevRaw === "low"
        ? "low"
        : "medium";
  const detail =
    typeof v.violation_detail === "object" && v.violation_detail
      ? String(
          (v.violation_detail as { message?: string; reason?: string }).message ||
            (v.violation_detail as { reason?: string }).reason ||
            "",
        )
      : "";
  return {
    id: String(v.id || v.rule_id || Math.random()),
    severity,
    what: String(v.rule_name || v.rule_id || "DQ violation"),
    why:
      detail ||
      `${v.dimension || "quality"} · ${v.affected_field || "field"} · ${v.record_count ?? 0} row(s)`,
    confidence:
      v.confidence_score != null
        ? `${Math.round(Number(v.confidence_score) <= 1 ? Number(v.confidence_score) * 100 : Number(v.confidence_score))}%`
        : "—",
    fixHref: projectPath(localProjectId, "monitoring"),
    fixLabel: "Fix in Monitoring",
  };
}

function storeHighCount(localProjectId: string, highCount: number) {
  try {
    sessionStorage.setItem(`preflightHigh:${localProjectId}`, String(highCount));
  } catch {
    /* ignore */
  }
}

export default function PreflightPage() {
  const { registry, loading: bootLoading } = useProjectWorkspace();
  if (bootLoading) {
    return (
      <div className={ws.loadingWrap}>
        <Spin size="large" />
      </div>
    );
  }
  if (registry === "puro") {
    return (
      <WorkspaceGate>
        {({ registryProjectId }) => <PuroPreflightPage facilityId={registryProjectId} />}
      </WorkspaceGate>
    );
  }
  return <IsometricPreflightPage />;
}

function IsometricPreflightPage() {
  const router = useRouter();
  const {
    localProjectId,
    registryProjectId,
    registry,
    isometricProjectId,
    projectName,
    loading: ctxLoading,
  } = useProjectWorkspace();
  const [scanning, setScanning] = useState(false);
  const [period, setPeriod] = useState<string>("current");
  const [items, setItems] = useState<AnomalyItem[]>([]);
  const [lastRun, setLastRun] = useState<string | null>(null);
  const [platformEnabled, setPlatformEnabled] = useState(false);
  const [modeLabel, setModeLabel] = useState<"datasentinel" | "heuristic">("heuristic");
  const [readiness, setReadiness] = useState<number | null>(null);
  const [dimensionScores, setDimensionScores] = useState<Record<string, number>>({});
  const [gatePassed, setGatePassed] = useState<boolean | null>(null);
  const [runStatus, setRunStatus] = useState<string | null>(null);
  const [datapointsMissingSources, setDatapointsMissingSources] = useState(0);
  const [messageApi, contextHolder] = message.useMessage();

  useEffect(() => {
    if (!isometricProjectId) {
      setDatapointsMissingSources(0);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await getIsometricDatapoints({ project_id: isometricProjectId });
        const nodes = parseApiNodes<{ source_ids?: string[] }>(res);
        if (!cancelled) {
          setDatapointsMissingSources(
            nodes.filter((dp) => !Array.isArray(dp.source_ids) || dp.source_ids.length === 0)
              .length,
          );
        }
      } catch {
        if (!cancelled) setDatapointsMissingSources(0);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isometricProjectId]);

  const applyPlatformRun = useCallback(
    (run: PreflightRun) => {
      const violations = Array.isArray(run.violations) ? run.violations : [];
      const findings = violations.map((v) => mapViolation(v, localProjectId));
      setItems(findings);
      setReadiness(readinessPercent(run.readinessScore));
      const dims: Record<string, number> = {};
      const raw = run.dimensionScores || {};
      for (const [k, v] of Object.entries(raw)) {
        if (v == null) continue;
        const n = Number(v);
        dims[k.toLowerCase()] = n <= 1 ? Math.round(n * 100) : Math.round(n);
      }
      setDimensionScores(dims);
      setGatePassed(typeof run.gatePassed === "boolean" ? run.gatePassed : null);
      setRunStatus(run.status);
      setLastRun(run.completedAt || run.updatedAt || run.startedAt || null);
      const high =
        (run.highViolationCount || 0) +
        (run.criticalViolationCount || 0) ||
        findings.filter((f) => f.severity === "high").length;
      storeHighCount(localProjectId, high);
    },
    [localProjectId],
  );

  const runHeuristicScan = useCallback(async () => {
    if (!isometricProjectId) {
      messageApi.warning("Map an Isometric project before running pre-flight");
      return;
    }
    setModeLabel("heuristic");
    setReadiness(null);
    setDimensionScores({});
    setGatePassed(null);

    const removalsRes = await getIsometricRemovals({ project_id: isometricProjectId });
    const nodes = Array.isArray(removalsRes?.data)
      ? removalsRes.data
      : Array.isArray(removalsRes?.data?.nodes)
        ? removalsRes.data.nodes
        : [];

    const submissionData = {
      projectId: isometricProjectId,
      localProjectId,
      period,
      removalsCount: nodes.length,
      netRemovalKg: nodes.reduce(
        (sum: number, n: { co2e_net_removed_kg?: number }) =>
          sum + (Number(n.co2e_net_removed_kg) || 0),
        0,
      ),
      sampleIds: nodes.slice(0, 5).map((n: { id?: string }) => n.id),
    };

    const precheck = await getAIVerificationPreCheck({
      projectId: isometricProjectId,
      submissionData,
    }).catch(() => null);
    const findings: AnomalyItem[] = [];

    if (precheck?.success === false || precheck?.pass === false) {
      const issues = Array.isArray(precheck?.issues)
        ? precheck.issues
        : Array.isArray(precheck?.data?.issues)
          ? precheck.data.issues
          : [{ message: precheck?.message || "Pre-check reported issues" }];
      for (const issue of issues) {
        findings.push({
          id: String(issue.id || issue.code || Math.random()),
          severity: (issue.severity || "medium") as AnomalyItem["severity"],
          what: String(issue.message || issue.what || issue.title || "Check failed"),
          why: String(issue.why || issue.detail || "May delay verification"),
          confidence: String(issue.confidence || "Medium"),
          fixHref: projectPath(localProjectId, "monitoring"),
          fixLabel: "Fix in Monitoring",
        });
      }
    }

    if (nodes.length === 0) {
      findings.push({
        id: "no-entries",
        severity: "high",
        what: "No GHG entries for this project",
        why: "A statement cannot be assembled without monitoring entries for the period.",
        confidence: "High",
        fixHref: projectPath(localProjectId, "monitoring"),
        fixLabel: "Open Monitoring",
      });
    }

    const zeroRemoval = nodes.find(
      (n: { co2e_net_removed_kg?: number | null; id?: string }) =>
        n.co2e_net_removed_kg == null || Number(n.co2e_net_removed_kg) === 0,
    );
    if (zeroRemoval?.id) {
      findings.push({
        id: `zero-${zeroRemoval.id}`,
        severity: "medium",
        what: `Entry ${zeroRemoval.id} has 0 tCO₂e net removed`,
        why: "Zero-removal drafts often fail VVB completeness checks.",
        confidence: "Medium",
        fixHref: monitoringEntryHref(localProjectId, isometricProjectId, zeroRemoval.id),
        fixLabel: "View entry",
      });
    }

    setItems(findings);
    const highCount = findings.filter((f) => f.severity === "high").length;
    storeHighCount(localProjectId, highCount);
    setLastRun(dayjs().toISOString());
    setRunStatus("completed");
    setGatePassed(highCount === 0);
  }, [isometricProjectId, localProjectId, messageApi, period]);

  const runPlatformScan = useCallback(async () => {
    setModeLabel("datasentinel");
    const started = await startPreflightRun(localProjectId, { periodKey: period });
    if (!started?.data?.runId) {
      throw Object.assign(new Error(started?.message || "Failed to start Pre-flight run"), {
        fallback: true,
      });
    }
    setRunStatus(started.data.status || "queued");
    const done = await pollPreflightUntilDone(localProjectId, started.data.runId, {
      onProgress: (run) => setRunStatus(run.status),
    });
    if (done.status === "failed") {
      throw new Error(done.errorMessage || "DataSentinel run failed");
    }
    applyPlatformRun(done);
  }, [applyPlatformRun, localProjectId, period]);

  const runScan = useCallback(async () => {
    setScanning(true);
    try {
      if (platformEnabled) {
        try {
          await runPlatformScan();
          messageApi.success("Pre-flight scan complete");
          return;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const softFail =
            (err as { fallback?: boolean })?.fallback ||
            /disabled|not configured|503|unavailable/i.test(msg);
          if (softFail && isometricProjectId) {
            messageApi.warning("DataSentinel unavailable — using heuristic pre-check");
            await runHeuristicScan();
            messageApi.success("Heuristic pre-flight complete");
            return;
          }
          throw err;
        }
      }
      await runHeuristicScan();
      messageApi.success("Pre-flight scan complete");
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Scan failed");
    } finally {
      setScanning(false);
    }
  }, [
    isometricProjectId,
    messageApi,
    platformEnabled,
    runHeuristicScan,
    runPlatformScan,
  ]);

  useEffect(() => {
    if (ctxLoading || !localProjectId) return;
    let cancelled = false;
    (async () => {
      try {
        const cfg = await getPreflightConfig(localProjectId);
        if (cancelled) return;
        const enabled = Boolean(cfg?.data?.enabled);
        setPlatformEnabled(enabled);
        setModeLabel(enabled ? "datasentinel" : "heuristic");

        if (enabled) {
          const latest = await getPreflightLatest(localProjectId, period).catch(() => null);
          if (cancelled) return;
          if (latest?.data?.status === "completed") {
            applyPlatformRun(latest.data);
            return;
          }
        }
        if (isometricProjectId) {
          await runHeuristicScan();
        }
      } catch {
        if (!cancelled && isometricProjectId) {
          setPlatformEnabled(false);
          await runHeuristicScan();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Initial load only when workspace ready
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctxLoading, localProjectId, isometricProjectId]);

  const grouped = useMemo(() => {
    const high = items.filter((i) => i.severity === "high");
    const medium = items.filter((i) => i.severity === "medium");
    const low = items.filter((i) => i.severity === "low");
    return { high, medium, low };
  }, [items]);

  const overall =
    gatePassed === false || grouped.high.length > 0
      ? "HIGH"
      : grouped.medium.length > 0
        ? "MEDIUM"
        : "LOW";

  if (ctxLoading) {
    return (
      <div className={ws.loadingWrap}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {contextHolder}
      <div className={styles.heroRow}>
        <div className={styles.hero}>
          <h1 className={styles.heroTitle}>Pre-flight</h1>
          <p className={styles.heroSub}>
            {projectName} ·{" "}
            {modeLabel === "datasentinel"
              ? "DataSentinel DQ readiness before registry submission."
              : "AI & readiness checks before registry submission."}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Select
            size="small"
            value={period}
            style={{ width: 160 }}
            onChange={setPeriod}
            options={[
              { value: "current", label: "Current period" },
              { value: "previous", label: "Previous period" },
            ]}
          />
          <Button
            type="primary"
            icon={<ThunderboltOutlined />}
            loading={scanning}
            onClick={runScan}
            disabled={!localProjectId || (!isometricProjectId && !platformEnabled)}
          >
            Run scan
          </Button>
        </div>
      </div>

      {!isometricProjectId && !platformEnabled && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="Map this project to Isometric to run pre-flight on Certify data."
          action={
            <Button size="small" onClick={() => router.push("/settings/registries")}>
              Settings
            </Button>
          }
        />
      )}

      {datapointsMissingSources > 0 && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message={`${datapointsMissingSources} datapoint${datapointsMissingSources === 1 ? "" : "s"} missing evidence sources — soft warning for verification readiness.`}
          action={
            <Button
              size="small"
              onClick={() =>
                router.push(registryProjectPath(registry, registryProjectId, "monitoring"))
              }
            >
              Fix in Monitoring
            </Button>
          }
        />
      )}

      {modeLabel === "datasentinel" && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message={
            gatePassed === false
              ? "DQ gate failed — resolve high/critical violations before submit"
              : gatePassed === true
                ? "DQ gate passed"
                : scanning
                  ? `Running… ${runStatus || "queued"}`
                  : "DataSentinel Platform mode"
          }
        />
      )}

      <div
        className={styles.kpiRow}
        style={{
          gridTemplateColumns:
            readiness != null ? "repeat(3, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))",
        }}
      >
        {readiness != null && (
          <div className={styles.kpi}>
            <div className={styles.kpiLabel}>Readiness</div>
            <div className={styles.kpiValue} style={{ fontSize: 22 }}>
              <Progress
                type="circle"
                percent={readiness}
                width={64}
                strokeColor={readiness >= 80 ? "#389e0d" : readiness >= 50 ? "#d48806" : "#cf1322"}
              />
            </div>
          </div>
        )}
        <div className={styles.kpi}>
          <div className={styles.kpiLabel}>Overall risk</div>
          <div className={styles.kpiValue} style={{ fontSize: 22 }}>
            <Tag color={overall === "HIGH" ? "error" : overall === "MEDIUM" ? "warning" : "success"}>
              {overall}
            </Tag>
          </div>
        </div>
        <div className={styles.kpi}>
          <div className={styles.kpiLabel}>Last run</div>
          <div className={styles.kpiValue} style={{ fontSize: 16 }}>
            {lastRun ? dayjs(lastRun).format("DD MMM YYYY HH:mm") : "—"}
          </div>
        </div>
      </div>

      {Object.keys(dimensionScores).length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>DQ dimensions</h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
              gap: 12,
            }}
          >
            {DQ_DIMENSIONS.map((dim) => {
              const score = dimensionScores[dim];
              if (score == null && !(dim in dimensionScores)) {
                // still show if any scores exist — skip missing keys lightly
                const found = Object.keys(dimensionScores).find((k) => k.includes(dim));
                if (!found) return null;
              }
              const value = score ?? dimensionScores[dim] ?? 0;
              return (
                <div key={dim} className={styles.kpi} style={{ padding: 12 }}>
                  <div className={styles.kpiLabel}>{dim}</div>
                  <div className={styles.kpiValue} style={{ fontSize: 18 }}>
                    {value}%
                  </div>
                </div>
              );
            })}
            {DQ_DIMENSIONS.every((d) => dimensionScores[d] == null) &&
              Object.entries(dimensionScores).map(([k, v]) => (
                <div key={k} className={styles.kpi} style={{ padding: 12 }}>
                  <div className={styles.kpiLabel}>{k}</div>
                  <div className={styles.kpiValue} style={{ fontSize: 18 }}>
                    {v}%
                  </div>
                </div>
              ))}
          </div>
        </section>
      )}

      {grouped.high.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="Submit is blocked until high-risk items are resolved"
          description="Fix high findings in Pre-flight, then return to Submissions."
          action={
            <Button
              size="small"
              onClick={() =>
                router.push(registryProjectPath(registry, registryProjectId, "submissions"))
              }
            >
              Submissions
            </Button>
          }
        />
      )}

      {(["high", "medium", "low"] as const).map((sev) => {
        const list = grouped[sev];
        if (list.length === 0) return null;
        return (
          <section key={sev} className={styles.section}>
            <h2 className={styles.sectionTitle}>
              {sev.toUpperCase()} ({list.length})
            </h2>
            <div className={styles.attentionList}>
              {list.map((item) => (
                <div key={item.id} className={styles.attentionItem} style={{ cursor: "default" }}>
                  <Tag color={sev === "high" ? "error" : sev === "medium" ? "warning" : "default"}>
                    {sev}
                  </Tag>
                  <div className={styles.attentionBody}>
                    <div className={styles.attentionName}>{item.what}</div>
                    <div className={styles.attentionMeta}>
                      Why: {item.why} · Confidence: {item.confidence}
                    </div>
                  </div>
                  {item.fixHref && (
                    <Button size="small" onClick={() => router.push(item.fixHref!)}>
                      {item.fixLabel || "Fix"}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      })}

      {items.length === 0 && !scanning && (isometricProjectId || platformEnabled) && (
        <div className={styles.empty}>No anomalies flagged. You are clear to assemble a statement.</div>
      )}
    </div>
  );
}
