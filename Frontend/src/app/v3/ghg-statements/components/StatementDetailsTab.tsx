"use client";

import React from "react";
import Link from "next/link";
import { formatTonnes } from "../../utils/format";
import type { GhgStatementRecord } from "../types";
import styles from "../../v3.module.css";
import { monitoringListHref } from "@/app/shell/workspaceLinks";

interface StatementDetailsTabProps {
  statement: GhgStatementRecord;
  projectId: string | null;
  localProjectId?: string | null;
}

export default function StatementDetailsTab({
  statement,
  projectId,
  localProjectId,
}: StatementDetailsTabProps) {
  const rows = [
    { label: "Statement ID", value: <code className={styles.entryId}>{statement.id}</code> },
    {
      label: "Total tonnes removed",
      value: formatTonnes(statement.co2e_net_removed_kg),
    },
    { label: "Supplier allocation", value: statement.supplier_allocation || "—" },
    { label: "Buffer pool allocation", value: statement.buffer_pool_allocation || "—" },
    {
      label: "Project",
      value: projectId ? (
        <Link href={monitoringListHref(localProjectId, projectId)} className={styles.tableLink}>
          {projectId}
        </Link>
      ) : (
        statement.project_id || "—"
      ),
    },
    {
      label: "Report",
      value: statement.report_url ? (
        <a href={statement.report_url} target="_blank" rel="noreferrer">
          View report
        </a>
      ) : (
        "—"
      ),
    },
    { label: "Verifier", value: statement.verifier || "—" },
    {
      label: "Created",
      value: statement.created_at
        ? new Date(statement.created_at).toLocaleDateString("en-GB")
        : "—",
    },
    {
      label: "Submitted",
      value: statement.submitted_at
        ? new Date(statement.submitted_at).toLocaleDateString("en-GB")
        : "—",
    },
  ];

  return (
    <div className={styles.detailGrid}>
      {rows.map((row) => (
        <div key={row.label} className={styles.detailRow}>
          <div className={styles.detailLabel}>{row.label}</div>
          <div className={styles.detailValue}>{row.value}</div>
        </div>
      ))}
    </div>
  );
}
