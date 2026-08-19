"use client";

import React from "react";
import { Button } from "antd";
import { SendOutlined, ThunderboltOutlined } from "@ant-design/icons";
import V3StatusBadge from "../../components/V3StatusBadge";
import { formatDateRange, formatTonnes } from "../../utils/format";
import type { GhgStatementRecord } from "../types";
import { statementStatusLabel, statementStatusVariant } from "../types";
import styles from "../../v3.module.css";

interface GhgStatementHeaderProps {
  statement: GhgStatementRecord | null;
  onRunDataChecks?: () => void;
  onSubmit?: () => void;
  checking?: boolean;
}

export default function GhgStatementHeader({
  statement,
  onRunDataChecks,
  onSubmit,
  checking,
}: GhgStatementHeaderProps) {
  if (!statement) return null;

  const isDraft = statement.status === "draft";

  return (
    <div className={styles.pageHeader}>
      <div className={styles.pageHeaderMain}>
        <h1 className={styles.pageTitle}>GHG Statement</h1>
        <div className={styles.entryHeaderMeta}>
          <V3StatusBadge
            label={statementStatusLabel(statement.status)}
            variant={statementStatusVariant(statement.status)}
          />
          <span>{formatTonnes(statement.co2e_net_removed_kg)}</span>
          <span className={styles.entryHeaderDot}>•</span>
          <span>{formatDateRange(statement.start_date, statement.end_date)}</span>
          <span className={styles.entryHeaderDot}>•</span>
          <code className={styles.entryId}>{statement.id}</code>
        </div>
      </div>
      <div className={styles.pageHeaderActions}>
        {onRunDataChecks ? (
          <Button
            icon={<ThunderboltOutlined />}
            loading={checking}
            onClick={onRunDataChecks}
          >
            Run data checks
          </Button>
        ) : null}
        {isDraft && onSubmit ? (
          <Button type="primary" icon={<SendOutlined />} onClick={onSubmit}>
            Submit
          </Button>
        ) : null}
      </div>
    </div>
  );
}
