"use client";

import React, { useState } from "react";
import { Alert, Button, Progress, message } from "antd";
import { SendOutlined, ThunderboltOutlined } from "@ant-design/icons";
import { getAIVerificationPreCheck } from "@/app/services/api/isometricAPI";
import styles from "../../v3.module.css";

interface PreSubmissionCheckProps {
  isometricProjectId: string;
  onComplete: (passed: boolean) => void;
}

interface PreCheckResult {
  readinessScore: number;
  predictionLabel: string;
  summary: string;
  checks: Array<{
    check: string;
    status: "pass" | "fail" | "warning";
    detail: string;
  }>;
}

export default function PreSubmissionCheck({
  isometricProjectId,
  onComplete,
}: PreSubmissionCheckProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PreCheckResult | null>(null);

  const runCheck = async () => {
    setLoading(true);
    try {
      const resp = await getAIVerificationPreCheck({
        projectId: isometricProjectId,
        submissionData: {
          isometricProjectId,
          hasMonitoringData: true,
          hasLCA: true,
          startDate: localStorage.getItem("projectStartDate") || "",
          endDate: localStorage.getItem("projectEndDate") || "",
        },
      });
      const data = (resp?.data || resp) as PreCheckResult;
      setResult(data);
      const passed = (data.readinessScore ?? 0) >= 70;
      onComplete(passed);
      message.success("Pre-submission check completed");
    } catch (err) {
      onComplete(false);
      message.error(err instanceof Error ? err.message : "Pre-check failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="precheck" className={styles.precheckPanel}>
      <div className={styles.precheckHeader}>
        <h2 className={styles.sectionTitle}>Pre-submission validation</h2>
        <Button
          icon={<ThunderboltOutlined />}
          loading={loading}
          onClick={runCheck}
          className={styles.dataChecksButton}
        >
          Run data checks
        </Button>
      </div>

      {result ? (
        <>
          <div className={styles.precheckScoreRow}>
            <Progress type="circle" percent={result.readinessScore} size={72} />
            <div>
              <strong>{result.predictionLabel}</strong>
              <p className={styles.pageSubtitle}>{result.summary}</p>
            </div>
          </div>
          <ul className={styles.precheckChecks}>
            {(result.checks || []).map((check) => (
              <li key={check.check}>
                <span>{check.check}</span>
                <span>{check.detail}</span>
                <V3StatusLabel status={check.status} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Alert
          type="info"
          showIcon
          message="Run data checks before submitting for verification."
        />
      )}
    </section>
  );
}

function V3StatusLabel({ status }: { status: "pass" | "fail" | "warning" }) {
  const label = status.toUpperCase();
  const color =
    status === "pass" ? "#22c55e" : status === "fail" ? "#ef4444" : "#f97316";
  return <span style={{ color, fontWeight: 700 }}>{label}</span>;
}
