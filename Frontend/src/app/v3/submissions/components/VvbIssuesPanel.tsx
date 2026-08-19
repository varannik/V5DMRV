"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Alert, Button, Empty, Input, Spin, Tabs } from "antd";
import { CheckOutlined, SendOutlined } from "@ant-design/icons";
import V3StatusBadge from "../../components/V3StatusBadge";
import type { VvbIssue } from "../types";
import { SEVERITY_VARIANT } from "../types";
import { getFixInLink } from "../utils/deepLinks";
import styles from "../../v3.module.css";

interface VvbIssuesPanelProps {
  issues: VvbIssue[];
  openCount: number;
  criticalCount: number;
  loading?: boolean;
  filter: string;
  onFilterChange: (filter: string) => void;
  isometricProjectId: string;
  localProjectId?: string | null;
  onReply: (issueId: string, body: string) => Promise<void>;
  onResolve: (issueId: string) => Promise<void>;
}

export default function VvbIssuesPanel({
  issues,
  openCount,
  criticalCount,
  loading,
  filter,
  onFilterChange,
  isometricProjectId,
  localProjectId,
  onReply,
  onResolve,
}: VvbIssuesPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const selected = useMemo(
    () => issues.find((issue) => issue.id === selectedId) || issues[0] || null,
    [issues, selectedId],
  );

  const handleReply = async () => {
    if (!selected || !replyBody.trim()) return;
    setSubmitting(true);
    try {
      await onReply(selected.id, replyBody.trim());
      setReplyBody("");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolve = async () => {
    if (!selected) return;
    setSubmitting(true);
    try {
      await onResolve(selected.id);
    } finally {
      setSubmitting(false);
    }
  };

  const fixIn = selected
    ? getFixInLink(selected.related_task_key, isometricProjectId, localProjectId)
    : null;

  return (
    <section className={styles.vvbIssuesPanel}>
      <div className={styles.vvbIssuesHeader}>
        <div>
          <h2 className={styles.sectionTitle}>VVB issues — must resolve</h2>
          <p className={styles.pageSubtitle}>
            {openCount} open{criticalCount > 0 ? ` · ${criticalCount} critical` : ""}
          </p>
        </div>
      </div>

      {criticalCount > 0 ? (
        <Alert
          type="error"
          showIcon
          message="Critical VVB issues block submission"
          description="Resolve all critical and high severity issues before submitting for verification."
          style={{ marginBottom: 16 }}
        />
      ) : null}

      <Tabs
        activeKey={filter}
        onChange={onFilterChange}
        items={[
          { key: "open", label: `Open (${openCount})` },
          { key: "pending_reply", label: "Pending reply" },
          { key: "resolved", label: "Resolved" },
          { key: "all", label: "All" },
        ]}
      />

      {loading && issues.length === 0 ? (
        <div className={styles.loadingCenter}>
          <Spin />
        </div>
      ) : issues.length === 0 ? (
        <Empty description="No VVB issues for this filter." />
      ) : (
        <div className={styles.vvbIssuesLayout}>
          <div className={styles.vvbIssueList}>
            {issues.map((issue) => (
              <button
                key={issue.id}
                type="button"
                className={`${styles.vvbIssueRow} ${
                  selected?.id === issue.id ? styles.vvbIssueRowActive : ""
                }`}
                onClick={() => setSelectedId(issue.id)}
              >
                <div className={styles.vvbIssueRowTop}>
                  <V3StatusBadge
                    label={issue.severity.toUpperCase()}
                    variant={SEVERITY_VARIANT[issue.severity]}
                  />
                  <V3StatusBadge label={issue.status.replace("_", " ").toUpperCase()} variant="default" />
                </div>
                <div className={styles.vvbIssueTitle}>{issue.title}</div>
                <div className={styles.vvbIssueMeta}>
                  {issue.author || issue.raised_by || "Reviewer"} ·{" "}
                  {new Date(issue.created_at).toLocaleDateString("en-GB")}
                </div>
                {issue.related_task_key ? (
                  <div className={styles.vvbIssueFixIn}>
                    Fix in: {getFixInLink(issue.related_task_key, isometricProjectId, localProjectId)?.label}
                  </div>
                ) : null}
              </button>
            ))}
          </div>

          <div className={styles.vvbIssueDetail}>
            {selected ? (
              <>
                <h3>{selected.title}</h3>
                <div className={styles.vvbIssueDetailMeta}>
                  <V3StatusBadge
                    label={selected.severity.toUpperCase()}
                    variant={SEVERITY_VARIANT[selected.severity]}
                  />
                  {selected.stage ? <span>{selected.stage}</span> : null}
                  <span>{new Date(selected.created_at).toLocaleString("en-GB")}</span>
                </div>
                {selected.body ? (
                  <p className={styles.vvbIssueBody}>{selected.body}</p>
                ) : null}

                {fixIn ? (
                  fixIn.external ? (
                    <a href={fixIn.href} className={styles.fixInLink}>
                      Fix in: {fixIn.label} →
                    </a>
                  ) : (
                    <Link href={fixIn.href} className={styles.fixInLink}>
                      Fix in: {fixIn.label} →
                    </Link>
                  )
                ) : null}

                {(selected.replies || []).length > 0 ? (
                  <ul className={styles.vvbThread}>
                    {(selected.replies || []).map((reply) => (
                      <li key={reply.id}>
                        <strong>{reply.author}</strong>
                        <span>{new Date(reply.created_at).toLocaleString("en-GB")}</span>
                        <p>{reply.body}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {selected.status !== "resolved" ? (
                  <>
                    <Input.TextArea
                      rows={4}
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder="Write a reply to the VVB reviewer…"
                    />
                    <div className={styles.vvbIssueActions}>
                      <Button
                        icon={<SendOutlined />}
                        loading={submitting}
                        onClick={handleReply}
                        disabled={!replyBody.trim()}
                      >
                        Send reply
                      </Button>
                      <Button
                        type="primary"
                        icon={<CheckOutlined />}
                        loading={submitting}
                        onClick={handleResolve}
                      >
                        Mark resolved
                      </Button>
                    </div>
                  </>
                ) : null}
              </>
            ) : (
              <Empty description="Select an issue to view details." />
            )}
          </div>
        </div>
      )}
    </section>
  );
}
