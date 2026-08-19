"use client";

import React from "react";
import V3StatusBadge from "../../components/V3StatusBadge";
import { formatDateRange } from "../../utils/format";
import type { GhgStatementRecord } from "../types";
import { statementStatusLabel, statementStatusVariant } from "../types";
import styles from "../../v3.module.css";

interface StatementSubmissionsTabProps {
  statement: GhgStatementRecord;
}

export default function StatementSubmissionsTab({ statement }: StatementSubmissionsTabProps) {
  const events = [
    {
      key: "created",
      title: "Statement created",
      date: statement.created_at,
      detail: formatDateRange(statement.start_date, statement.end_date),
    },
    statement.submitted_at
      ? {
          key: "submitted",
          title: "Submitted for verification",
          date: statement.submitted_at,
          detail: statement.report_url ? (
            <a href={statement.report_url} target="_blank" rel="noreferrer">
              View submitted report
            </a>
          ) : (
            "Report URL not available"
          ),
        }
      : null,
    statement.status === "verified"
      ? {
          key: "verified",
          title: "Verified",
          date: statement.submitted_at,
          detail: statement.verifier ? `Verifier: ${statement.verifier}` : "Verification complete",
        }
      : null,
    statement.status === "rejected"
      ? {
          key: "rejected",
          title: "Rejected",
          date: statement.submitted_at,
          detail: "Review the report and resubmit after resolving issues.",
        }
      : null,
  ].filter(Boolean) as {
    key: string;
    title: string;
    date?: string | null;
    detail: React.ReactNode;
  }[];

  return (
    <div>
      <div className={styles.submissionStatusRow}>
        <span>Current status</span>
        <V3StatusBadge
          label={statementStatusLabel(statement.status)}
          variant={statementStatusVariant(statement.status)}
        />
      </div>
      <ul className={styles.submissionTimeline}>
        {events.map((event) => (
          <li key={event.key} className={styles.submissionEvent}>
            <div className={styles.submissionEventTitle}>{event.title}</div>
            {event.date ? (
              <div className={styles.submissionEventDate}>
                {new Date(event.date).toLocaleString("en-GB")}
              </div>
            ) : null}
            <div className={styles.submissionEventDetail}>{event.detail}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
