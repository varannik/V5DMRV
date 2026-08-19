"use client";

import React from "react";
import Link from "next/link";
import { Empty } from "antd";
import type { ColumnsType } from "antd/es/table";
import V3DataTable from "../../components/V3DataTable";
import V3StatusBadge from "../../components/V3StatusBadge";
import { formatDateRange, formatTonnes } from "../../utils/format";
import type { IsometricRemoval } from "../../types/v3";
import styles from "../../v3.module.css";
import { monitoringEntryHref } from "@/app/shell/workspaceLinks";

interface StatementEntriesTabProps {
  entries: IsometricRemoval[];
  projectId: string | null;
  localProjectId?: string | null;
  loading?: boolean;
}

export default function StatementEntriesTab({
  entries,
  projectId,
  localProjectId,
  loading,
}: StatementEntriesTabProps) {
  const columns: ColumnsType<IsometricRemoval> = [
    {
      title: "Entry ID",
      dataIndex: "id",
      key: "id",
      render: (id: string) => (
        <Link
          href={monitoringEntryHref(
            localProjectId,
            projectId || "",
            id,
            "components",
          )}
          className={styles.tableLink}
        >
          <code className={styles.entryId}>{id}</code>
        </Link>
      ),
    },
    {
      title: "Period",
      key: "period",
      render: (_: unknown, record) =>
        formatDateRange(record.started_on, record.completed_on),
    },
    {
      title: "Removed",
      key: "removed",
      render: (_: unknown, record) => formatTonnes(record.co2e_net_removed_kg),
    },
    {
      title: "Status",
      key: "status",
      render: (_: unknown, record) => (
        <V3StatusBadge
          label={(record.status || "DRAFT").toUpperCase()}
          variant={record.ghg_statement_id ? "submitted" : "draft"}
        />
      ),
    },
  ];

  if (!loading && entries.length === 0) {
    return (
      <Empty description="No GHG entries linked to this statement yet." />
    );
  }

  return (
    <V3DataTable
      rowKey="id"
      loading={loading}
      columns={columns}
      dataSource={entries}
      pagination={false}
    />
  );
}
