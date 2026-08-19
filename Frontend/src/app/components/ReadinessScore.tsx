"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Progress, Tooltip } from "antd";
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  ReloadOutlined,
  RocketOutlined,
  SafetyCertificateOutlined,
  ProjectOutlined,
  ExperimentOutlined,
  DatabaseOutlined,
  FileSearchOutlined,
  FileProtectOutlined,
  CheckSquareOutlined,
  LineChartOutlined,
  FileTextOutlined,
  ArrowRightOutlined,
} from "@ant-design/icons";
import { useRouter } from "next/navigation";
import styles from "./ReadinessScore.module.css";

interface StepCheck {
  id: string;
  name: string;
  icon: React.ReactNode;
  status: "done" | "partial" | "pending";
  detail: string;
  fixLabel?: string;
  stepIndex: number;
  weight: number;
  progress: number; // 0-100
}

interface ReadinessScoreProps {
  onNavigateToStep?: (step: number) => void;
}

export default function ReadinessScore({ onNavigateToStep }: ReadinessScoreProps) {
  const router = useRouter();
  const [checks, setChecks] = useState<StepCheck[]>([]);
  const [overallScore, setOverallScore] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  const isIsometric = typeof window !== "undefined"
    ? localStorage.getItem("selectedRegistry")?.toLowerCase() === "isometric"
    : false;

  const navigateToStep = useCallback((stepIndex: number) => {
    if (onNavigateToStep) {
      onNavigateToStep(stepIndex);
    } else {
      const projectId =
        localStorage.getItem("selectedRegistryProjectId") ||
        localStorage.getItem("isometricProjectId") ||
        localStorage.getItem("selectedProjectId");
      router.push(projectId ? `/r/isometric/p/${encodeURIComponent(projectId)}/overview` : "/projects");
    }
  }, [onNavigateToStep, router]);

  const computeChecks = useCallback(() => {
    const results: StepCheck[] = [];

    // --- 1. Registry Selection ---
    const hasRegistry = !!localStorage.getItem("selectedRegistry") || !!localStorage.getItem("verifiedRegistry");
    const hasMethodology = !!localStorage.getItem("selectedMethodology");
    const hasApiKey = !!localStorage.getItem("verifiedApiKey") || localStorage.getItem("isometricConnected") === "true";
    const registryProgress = [hasRegistry, hasMethodology, hasApiKey].filter(Boolean).length;
    results.push({
      id: "registry",
      name: "Registry Selection",
      icon: <SafetyCertificateOutlined />,
      status: registryProgress === 3 ? "done" : registryProgress > 0 ? "partial" : "pending",
      detail: registryProgress === 3
        ? "Registry connected & methodology selected"
        : !hasRegistry ? "No registry selected" : !hasMethodology ? "Methodology not selected" : "API not verified",
      fixLabel: registryProgress < 3 ? "Configure" : undefined,
      stepIndex: 0,
      weight: 15,
      progress: Math.round((registryProgress / 3) * 100),
    });

    // --- 2. Project Setup ---
    const hasProject = !!localStorage.getItem("selectedProjectId");
    const hasSubproject = !!localStorage.getItem("selectedSubprojectId");
    const projectProgress = [hasProject, hasSubproject].filter(Boolean).length;
    results.push({
      id: "project",
      name: isIsometric ? "Project Setup" : "Project Management",
      icon: <ProjectOutlined />,
      status: projectProgress === 2 ? "done" : projectProgress > 0 ? "partial" : "pending",
      detail: projectProgress === 2
        ? `${localStorage.getItem("projectname") || "Project"} ready`
        : !hasProject ? "No project created" : "No sub-project created",
      fixLabel: projectProgress < 2 ? "Set Up" : undefined,
      stepIndex: 1,
      weight: 15,
      progress: Math.round((projectProgress / 2) * 100),
    });

    if (isIsometric) {
      // --- Isometric flow ---

      // 3. Carbon Accounting (LCA)
      let lcaEntryCount = 0;
      try {
        const subId = localStorage.getItem("selectedSubprojectId") || "";
        const meth = localStorage.getItem("selectedMethodology") || "";
        const lcaRaw = localStorage.getItem(`lca_emissions_${subId}_${meth}`);
        if (lcaRaw) {
          const parsed = JSON.parse(lcaRaw);
          lcaEntryCount = Array.isArray(parsed) ? parsed.length : 0;
        }
      } catch { /* ignore */ }
      const lcaSynced = localStorage.getItem("isometricConnected") === "true" && lcaEntryCount > 0;
      results.push({
        id: "lca",
        name: "Carbon Accounting",
        icon: <ExperimentOutlined />,
        status: lcaSynced ? "done" : lcaEntryCount > 0 ? "partial" : "pending",
        detail: lcaEntryCount > 0
          ? `${lcaEntryCount} LCA entr${lcaEntryCount === 1 ? "y" : "ies"}${lcaSynced ? " — synced" : " — not synced"}`
          : "No LCA entries added",
        fixLabel: lcaEntryCount === 0 ? "Add Entries" : !lcaSynced ? "Sync" : undefined,
        stepIndex: 2,
        weight: 15,
        progress: lcaSynced ? 100 : lcaEntryCount > 0 ? 60 : 0,
      });

      // 4. Project Emissions
      let peCount = 0;
      try {
        const peRaw = localStorage.getItem(`peComponents:${localStorage.getItem("isometricProjectId") || ""}`);
        if (peRaw) {
          const parsed = JSON.parse(peRaw);
          peCount = Array.isArray(parsed) ? parsed.length : 0;
        }
      } catch { /* ignore */ }
      results.push({
        id: "project-emissions",
        name: "Project Emissions",
        icon: <CheckSquareOutlined />,
        status: peCount > 0 ? "done" : "pending",
        detail: peCount > 0 ? `${peCount} emission component${peCount === 1 ? "" : "s"} added` : "No emission components",
        fixLabel: peCount === 0 ? "Add" : undefined,
        stepIndex: 3,
        weight: 10,
        progress: peCount > 0 ? 100 : 0,
      });

      // 5. Data Ingestion
      const hasData = localStorage.getItem("fetchedData") === "true";
      const recordCount = localStorage.getItem("fetchedRecordCount");
      results.push({
        id: "data-ingestion",
        name: "Data Ingestion",
        icon: <DatabaseOutlined />,
        status: hasData ? "done" : "pending",
        detail: hasData ? `${recordCount || "Data"} records ingested` : "No data ingested",
        fixLabel: !hasData ? "Ingest Data" : undefined,
        stepIndex: 4,
        weight: 10,
        progress: hasData ? 100 : 0,
      });

      // 6. Data Quality Review
      const hasDiagnostics = !!localStorage.getItem("diagnostic_results");
      const hasLiveParams = !!localStorage.getItem("liveIntelligentParams");
      let dqProgress = 0;
      let dqDetail = "Validation not started";
      if (hasDiagnostics && hasLiveParams) {
        dqProgress = 100;
        dqDetail = "Data validated & diagnostics complete";
      } else if (hasLiveParams) {
        dqProgress = 60;
        dqDetail = "Parameters calculated, run diagnostics";
      } else if (hasDiagnostics) {
        dqProgress = 40;
        dqDetail = "Diagnostics available, parameters incomplete";
      }
      results.push({
        id: "dqr",
        name: "Data Quality Review",
        icon: <FileSearchOutlined />,
        status: dqProgress === 100 ? "done" : dqProgress > 0 ? "partial" : "pending",
        detail: dqDetail,
        fixLabel: dqProgress < 100 ? "Review" : undefined,
        stepIndex: 5,
        weight: 10,
        progress: dqProgress,
      });

      // 7. Document Management
      let docProgress = 0;
      let docDetail = "No documents uploaded";
      try {
        const uploadedRaw = localStorage.getItem("uploadedDocumentCount");
        const requiredRaw = localStorage.getItem("requiredDocumentCount");
        if (uploadedRaw) {
          const uploaded = parseInt(uploadedRaw, 10);
          const required = requiredRaw ? parseInt(requiredRaw, 10) : 0;
          if (required > 0) {
            docProgress = Math.min(100, Math.round((uploaded / required) * 100));
            docDetail = `${uploaded} of ${required} documents uploaded`;
          } else if (uploaded > 0) {
            docProgress = 80;
            docDetail = `${uploaded} document${uploaded === 1 ? "" : "s"} uploaded`;
          }
        }
      } catch { /* ignore */ }
      results.push({
        id: "documents",
        name: "Document Management",
        icon: <FileProtectOutlined />,
        status: docProgress >= 100 ? "done" : docProgress > 0 ? "partial" : "pending",
        detail: docDetail,
        fixLabel: docProgress < 100 ? "Upload" : undefined,
        stepIndex: 6,
        weight: 10,
        progress: docProgress,
      });

      // 8. Verification (Submission)
      let submissionProgress = 0;
      let submissionDetail = "Not started";
      try {
        const progressRaw = localStorage.getItem("isometricSubmissionProgress");
        if (progressRaw) {
          const progress = JSON.parse(progressRaw);
          if (progress.steps && Array.isArray(progress.steps)) {
            const total = progress.steps.length;
            const finished = progress.steps.filter((s: any) => s.status === "finish").length;
            submissionProgress = total > 0 ? Math.round((finished / total) * 100) : 0;
            submissionDetail = finished === total
              ? "Submitted for verification"
              : `${finished} of ${total} steps complete`;
          }
        }
      } catch { /* ignore */ }
      results.push({
        id: "verification",
        name: "Verification",
        icon: <RocketOutlined />,
        status: submissionProgress >= 100 ? "done" : submissionProgress > 0 ? "partial" : "pending",
        detail: submissionDetail,
        fixLabel: submissionProgress < 100 ? "Continue" : undefined,
        stepIndex: 7,
        weight: 15,
        progress: submissionProgress,
      });

    } else {
      // --- Non-Isometric (default) flow ---

      // 3. Data Mapping
      const hasData = localStorage.getItem("fetchedData") === "true";
      const recordCount = localStorage.getItem("fetchedRecordCount");
      results.push({
        id: "data-mapping",
        name: "Data Mapping",
        icon: <DatabaseOutlined />,
        status: hasData ? "done" : "pending",
        detail: hasData ? `${recordCount || "Data"} records mapped` : "No data mapped",
        fixLabel: !hasData ? "Map Data" : undefined,
        stepIndex: 2,
        weight: 12,
        progress: hasData ? 100 : 0,
      });

      // 4. LCA Calculation
      let lcaEntryCount = 0;
      try {
        const subId = localStorage.getItem("selectedSubprojectId") || "";
        const meth = localStorage.getItem("selectedMethodology") || "";
        const lcaRaw = localStorage.getItem(`lca_emissions_${subId}_${meth}`);
        if (lcaRaw) {
          const parsed = JSON.parse(lcaRaw);
          lcaEntryCount = Array.isArray(parsed) ? parsed.length : 0;
        }
      } catch { /* ignore */ }
      results.push({
        id: "lca",
        name: "LCA Calculation",
        icon: <ExperimentOutlined />,
        status: lcaEntryCount > 0 ? "done" : "pending",
        detail: lcaEntryCount > 0 ? `${lcaEntryCount} emission entr${lcaEntryCount === 1 ? "y" : "ies"}` : "No LCA entries",
        fixLabel: lcaEntryCount === 0 ? "Calculate" : undefined,
        stepIndex: 3,
        weight: 12,
        progress: lcaEntryCount > 0 ? 100 : 0,
      });

      // 5. Project Emissions
      results.push({
        id: "project-emissions",
        name: "Project Emissions",
        icon: <CheckSquareOutlined />,
        status: lcaEntryCount > 0 ? "done" : "pending",
        detail: lcaEntryCount > 0 ? "Emission data available" : "Depends on LCA data",
        stepIndex: 4,
        weight: 8,
        progress: lcaEntryCount > 0 ? 100 : 0,
      });

      // 6. Data Validation
      const hasLiveParams = !!localStorage.getItem("liveIntelligentParams");
      const hasDiagnostics = !!localStorage.getItem("diagnostic_results");
      let dvProgress = 0;
      if (hasLiveParams && hasDiagnostics) dvProgress = 100;
      else if (hasLiveParams || hasDiagnostics) dvProgress = 50;
      results.push({
        id: "validation",
        name: "Data Validation",
        icon: <FileSearchOutlined />,
        status: dvProgress === 100 ? "done" : dvProgress > 0 ? "partial" : "pending",
        detail: dvProgress === 100 ? "Validated & diagnostics complete" : dvProgress > 0 ? "Partially validated" : "Not validated",
        fixLabel: dvProgress < 100 ? "Validate" : undefined,
        stepIndex: 5,
        weight: 12,
        progress: dvProgress,
      });

      // 7. Data Monitoring
      const hasErrorReport = !!localStorage.getItem("errorReport") || hasDiagnostics;
      results.push({
        id: "monitoring",
        name: "Data Monitoring",
        icon: <LineChartOutlined />,
        status: hasErrorReport ? "done" : "pending",
        detail: hasErrorReport ? "Monitoring data available" : "Run validation first",
        fixLabel: !hasErrorReport ? "Monitor" : undefined,
        stepIndex: 6,
        weight: 8,
        progress: hasErrorReport ? 100 : 0,
      });

      // 8. Report Generation
      const hasReport = !!localStorage.getItem("dataflow_reportdata") || !!localStorage.getItem("calculationResults");
      results.push({
        id: "report",
        name: "Report Generation",
        icon: <FileTextOutlined />,
        status: hasReport ? "done" : "pending",
        detail: hasReport ? "Report generated" : "Not generated",
        fixLabel: !hasReport ? "Generate" : undefined,
        stepIndex: 7,
        weight: 12,
        progress: hasReport ? 100 : 0,
      });

      // 9. Document Management
      let docProgress = 0;
      let docDetail = "No documents uploaded";
      try {
        const uploadedRaw = localStorage.getItem("uploadedDocumentCount");
        if (uploadedRaw) {
          const uploaded = parseInt(uploadedRaw, 10);
          if (uploaded > 0) {
            docProgress = 80;
            docDetail = `${uploaded} document${uploaded === 1 ? "" : "s"} uploaded`;
          }
        }
      } catch { /* ignore */ }
      results.push({
        id: "documents",
        name: "Document Management",
        icon: <FileProtectOutlined />,
        status: docProgress > 0 ? "partial" : "pending",
        detail: docDetail,
        fixLabel: docProgress < 100 ? "Upload" : undefined,
        stepIndex: 8,
        weight: 6,
        progress: docProgress,
      });
    }

    setChecks(results);

    // Weighted overall score
    const totalWeight = results.reduce((s, c) => s + c.weight, 0);
    const weightedSum = results.reduce((s, c) => s + (c.progress / 100) * c.weight, 0);
    setOverallScore(totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 100) : 0);
  }, [isIsometric]);

  useEffect(() => {
    computeChecks();
  }, [computeChecks, refreshKey]);

  // Listen for storage events from other components
  useEffect(() => {
    const handler = () => setRefreshKey((k) => k + 1);
    window.addEventListener("storage", handler);
    window.addEventListener("readinessRefresh", handler);
    return () => {
      window.removeEventListener("storage", handler);
      window.removeEventListener("readinessRefresh", handler);
    };
  }, []);

  const doneCount = checks.filter((c) => c.status === "done").length;
  const hasProject = checks.some((c) => c.id === "project" || c.id === "registry");

  if (!hasProject && checks.length === 0) {
    return null;
  }

  const scoreColor = overallScore >= 80 ? "#10b981" : overallScore >= 50 ? "#f97316" : overallScore > 0 ? "#f59e0b" : "#94a3b8";

  const getMessage = () => {
    if (overallScore === 0) return "Get started by selecting a registry and creating your project.";
    if (overallScore < 30) return "You're just getting started. Complete the next steps to move toward verification.";
    if (overallScore < 60) return "Good progress! A few more steps and your project will be ready for review.";
    if (overallScore < 90) return "Almost there! Complete the remaining items to submit for verification.";
    if (overallScore < 100) return "Nearly ready! Just a final check before submission.";
    return "Your project is fully ready for verification. Great work!";
  };

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.headerIcon}>
            <RocketOutlined />
          </div>
          <div>
            <div className={styles.headerTitle}>Submission Readiness</div>
            <div className={styles.headerSubtitle}>
              {isIsometric ? "Isometric Verification" : "Registry Submission"} Progress
            </div>
          </div>
        </div>
        <button
          className={styles.refreshBtn}
          onClick={() => setRefreshKey((k) => k + 1)}
        >
          <ReloadOutlined /> Refresh
        </button>
      </div>

      {/* Score + Summary */}
      <div className={styles.scoreRow}>
        <div className={styles.scoreCircle}>
          <Progress
            type="circle"
            percent={overallScore}
            strokeColor={{
              "0%": scoreColor,
              "100%": overallScore >= 80 ? "#10b981" : "#f97316",
            }}
            trailColor="rgba(148,163,184,0.12)"
            width={110}
            strokeWidth={10}
            format={(pct) => (
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 30, fontWeight: 900, color: scoreColor, lineHeight: 1 }}>
                  {pct}%
                </div>
                <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 700, marginTop: 3, textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  Ready
                </div>
              </div>
            )}
          />
        </div>

        <div className={styles.scoreSummary}>
          <div className={styles.summaryStats}>
            <div className={styles.summaryStat}>
              <span className={styles.summaryStatValue}>
                {doneCount}<span style={{ color: "#94a3b8", fontWeight: 600, fontSize: 14 }}>/{checks.length}</span>
              </span>
              <span className={styles.summaryStatLabel}>Steps Complete</span>
            </div>
            <div className={styles.summaryStat}>
              <span className={styles.summaryStatValue}>
                {checks.filter((c) => c.status === "partial").length}
              </span>
              <span className={styles.summaryStatLabel}>In Progress</span>
            </div>
            <div className={styles.summaryStat}>
              <span className={styles.summaryStatValue}>
                {checks.filter((c) => c.status === "pending").length}
              </span>
              <span className={styles.summaryStatLabel}>Pending</span>
            </div>
          </div>
          <div className={styles.summaryMessage}>{getMessage()}</div>
        </div>
      </div>

      {/* Step Breakdown */}
      <div className={styles.stepsGrid}>
        {checks.map((check) => (
          <div key={check.id} className={styles.stepCard}>
            <div
              className={`${styles.stepIcon} ${
                check.status === "done"
                  ? styles.stepIconDone
                  : check.status === "partial"
                  ? styles.stepIconPartial
                  : styles.stepIconPending
              }`}
            >
              {check.status === "done" ? (
                <CheckCircleOutlined />
              ) : check.status === "partial" ? (
                <ClockCircleOutlined />
              ) : (
                check.icon
              )}
            </div>
            <div className={styles.stepContent}>
              <div className={styles.stepName}>{check.name}</div>
              <Tooltip title={check.detail}>
                <div className={styles.stepDetail}>{check.detail}</div>
              </Tooltip>
            </div>
            <div className={styles.stepAction}>
              {check.status === "done" ? (
                <span className={styles.doneTag}>Done</span>
              ) : check.fixLabel ? (
                <button
                  className={styles.fixBtn}
                  onClick={() => navigateToStep(check.stepIndex)}
                >
                  {check.fixLabel} <ArrowRightOutlined style={{ fontSize: 9 }} />
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
