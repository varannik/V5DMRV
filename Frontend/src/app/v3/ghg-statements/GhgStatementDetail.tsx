"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Alert, Button, message } from "antd";
import ledgerStyles from "@/app/ledger/ledger.module.css";
import { useAppContext } from "@/context/AppContext";
import V3PageSkeleton from "../components/V3PageSkeleton";
import { generateGhgReport } from "@/app/services/api/parityAPI";
import { submitIsometricGhgStatement } from "@/app/services/api/isometricAPI";
import { useGhgStatementDetail } from "../hooks/useGhgStatementDetail";
import type { GhgStatementView } from "../types/v3";
import GhgStatementHeader from "./components/GhgStatementHeader";
import GhgStatementTabNav from "./components/GhgStatementTabNav";
import StatementDetailsTab from "./components/StatementDetailsTab";
import StatementEntriesTab from "./components/StatementEntriesTab";
import StatementMonitoringTab from "./components/StatementMonitoringTab";
import StatementEmissionsTab from "./components/StatementEmissionsTab";
import StatementSensitivityTab from "./components/StatementSensitivityTab";
import StatementSubmissionsTab from "./components/StatementSubmissionsTab";
import SubmitStatementModal from "./components/SubmitStatementModal";
import styles from "../v3.module.css";
import { statementsListHref } from "@/app/shell/workspaceLinks";

const VALID_VIEWS: GhgStatementView[] = [
  "details",
  "entries",
  "monitoring",
  "emissions",
  "sensitivity",
  "submissions",
];

interface GhgStatementDetailProps {
  statementId: string;
  projectId: string | null;
  activeView: GhgStatementView;
  localProjectId?: string | null;
}

export default function GhgStatementDetail({
  statementId,
  projectId,
  activeView,
  localProjectId,
}: GhgStatementDetailProps) {
  const { setWorkspaceMode } = useAppContext();
  const [submitOpen, setSubmitOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();

  const { statement, linkedRemovals, monitoringRequirements, loading, error, refresh } =
    useGhgStatementDetail({
      statementId,
      isometricProjectId: projectId,
    });

  const handleSubmit = async (id: string, reportUrl: string) => {
    await submitIsometricGhgStatement(id, { report_url: reportUrl.trim() });
  };

  useEffect(() => {
    setWorkspaceMode("v3");
  }, [setWorkspaceMode]);

  const backHref = statementsListHref(localProjectId, projectId);

  const view = VALID_VIEWS.includes(activeView) ? activeView : "details";

  const handleRunDataChecks = async () => {
    setChecking(true);
    try {
      const res = await generateGhgReport(statementId);
      if (res?.report?.url) {
        messageApi.success(`Data checks passed. Report: ${res.report.url}`);
      } else {
        messageApi.success("Data checks completed.");
      }
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Data checks failed");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className={ledgerStyles.shell}>
      {contextHolder}
      <Link href={backHref}>
        <Button type="link" style={{ paddingLeft: 0, marginBottom: 8 }}>
          ← Back to GHG statements
        </Button>
      </Link>

      <GhgStatementHeader
        statement={statement}
        checking={checking}
        onRunDataChecks={handleRunDataChecks}
        onSubmit={statement?.status === "draft" ? () => setSubmitOpen(true) : undefined}
      />

      <GhgStatementTabNav
        statementId={statementId}
        projectId={projectId}
        activeView={view}
        localProjectId={localProjectId}
      />

      {error ? (
        <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />
      ) : null}

      {loading && !statement ? (
        <V3PageSkeleton rows={5} showHeader={false} />
      ) : statement ? (
        <div
          className={styles.entryTabPanel}
          role="tabpanel"
          id={`v3-tabpanel-${view}`}
          aria-labelledby={`v3-tab-${view}`}
        >
          {view === "details" ? (
            <StatementDetailsTab
              statement={statement}
              projectId={projectId}
              localProjectId={localProjectId}
            />
          ) : null}
          {view === "entries" ? (
            <StatementEntriesTab
              entries={linkedRemovals}
              projectId={projectId}
              localProjectId={localProjectId}
              loading={loading}
            />
          ) : null}
          {view === "monitoring" ? (
            <StatementMonitoringTab
              requirements={monitoringRequirements}
              loading={loading}
            />
          ) : null}
          {view === "emissions" ? (
            <StatementEmissionsTab statement={statement} entries={linkedRemovals} />
          ) : null}
          {view === "sensitivity" ? <StatementSensitivityTab /> : null}
          {view === "submissions" ? (
            <StatementSubmissionsTab statement={statement} />
          ) : null}
        </div>
      ) : null}

      <SubmitStatementModal
        open={submitOpen}
        statement={statement}
        isometricProjectId={projectId || ""}
        onClose={() => setSubmitOpen(false)}
        onSubmit={handleSubmit}
        onSubmitted={() => {
          setSubmitOpen(false);
          refresh();
        }}
      />
    </div>
  );
}
