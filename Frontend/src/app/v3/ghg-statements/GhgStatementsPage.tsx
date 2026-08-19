"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Empty, Spin, Tooltip, message } from "antd";
import {
  PlusOutlined,
  ReloadOutlined,
  SendOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import V3PageHeader from "../components/V3PageHeader";
import V3DataTable from "../components/V3DataTable";
import V3StatusBadge from "../components/V3StatusBadge";
import { useGhgStatements } from "../hooks/useGhgStatements";
import { generateGhgReport } from "@/app/services/api/parityAPI";
import { formatDateRange, formatTonnes } from "../utils/format";
import type { GhgStatementRecord } from "./types";
import { statementStatusLabel, statementStatusVariant } from "./types";
import CreateStatementModal from "./components/CreateStatementModal";
import SubmitStatementModal from "./components/SubmitStatementModal";
import V3PageSkeleton from "../components/V3PageSkeleton";
import styles from "../v3.module.css";
import { statementDetailHref } from "@/app/shell/workspaceLinks";

interface GhgStatementsPageProps {
  isometricProjectId: string;
  localProjectId?: string | null;
}

function truncateId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 6)}…${id.slice(-4)}` : id;
}

export default function GhgStatementsPage({
  isometricProjectId,
  localProjectId,
}: GhgStatementsPageProps) {
  const router = useRouter();
  const [messageApi, contextHolder] = message.useMessage();
  const [createOpen, setCreateOpen] = useState(false);
  const [submitTarget, setSubmitTarget] = useState<GhgStatementRecord | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);

  const {
    statements,
    loading,
    error,
    refresh,
    createStatement,
    submitStatement,
  } = useGhgStatements({ isometricProjectId });

  const draftCount = useMemo(
    () => statements.filter((s) => s.status === "draft").length,
    [statements],
  );

  const handleRunDataChecks = async (statementId: string) => {
    setCheckingId(statementId);
    try {
      const res = await generateGhgReport(statementId);
      if (res?.report?.url) {
        messageApi.success(`Data checks passed. Report URL: ${res.report.url}`);
      } else {
        messageApi.success("Data checks completed.");
      }
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Data checks failed");
    } finally {
      setCheckingId(null);
    }
  };

  const handleCreated = (statementId?: string) => {
    setCreateOpen(false);
    if (statementId) {
      router.push(
        statementDetailHref(localProjectId, isometricProjectId, statementId),
      );
    }
  };

  const columns: ColumnsType<GhgStatementRecord> = [
    {
      title: "ID",
      dataIndex: "id",
      key: "id",
      width: 140,
      render: (id: string) => <code className={styles.entryId}>{truncateId(id)}</code>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 120,
      render: (_: unknown, record) => (
        <V3StatusBadge
          label={statementStatusLabel(record.status)}
          variant={statementStatusVariant(record.status)}
        />
      ),
    },
    {
      title: "Period",
      key: "period",
      render: (_: unknown, record) =>
        formatDateRange(record.start_date, record.end_date),
    },
    {
      title: "Total removed",
      key: "total",
      width: 140,
      render: (_: unknown, record) => formatTonnes(record.co2e_net_removed_kg),
    },
    {
      title: "Actions",
      key: "actions",
      width: 280,
      render: (_: unknown, record) => (
        <div className={styles.tableActions}>
          <Link
            href={statementDetailHref(localProjectId, isometricProjectId, record.id)}
          >
            <Button type="link" size="small">
              View
            </Button>
          </Link>
          {record.status === "draft" ? (
            <Button
              type="link"
              size="small"
              icon={<SendOutlined />}
              onClick={() => setSubmitTarget(record)}
            >
              Submit
            </Button>
          ) : null}
          <Button
            type="link"
            size="small"
            icon={<ThunderboltOutlined />}
            loading={checkingId === record.id}
            onClick={() => handleRunDataChecks(record.id)}
          >
            Run data checks
          </Button>
          <Tooltip title="Isometric’s API has no delete for GHG statements. Remove draft GHG entries from Monitoring, or contact Isometric support for statement removal.">
            <Button type="link" size="small" danger disabled>
              Delete
            </Button>
          </Tooltip>
        </div>
      ),
    },
  ];

  return (
    <>
      {contextHolder}
      <V3PageHeader
        title="GHG Statements"
        subtitle="Create reporting-period statements and submit them for verification. Isometric does not support deleting statements via API — delete draft GHG entries from Monitoring instead."
        meta={
          <span>
            {statements.length} statement{statements.length === 1 ? "" : "s"}
            {draftCount > 0 ? ` · ${draftCount} draft${draftCount === 1 ? "" : "s"}` : ""}
          </span>
        }
        actions={
          <>
            <Button icon={<ReloadOutlined />} onClick={refresh} loading={loading}>
              Refresh
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setCreateOpen(true)}
            >
              New statement
            </Button>
          </>
        }
      />

      {error ? (
        <div className={styles.errorBanner}>
          {error}
          <Button size="small" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : null}

      {loading && statements.length === 0 ? (
        <V3PageSkeleton rows={5} showHeader={false} />
      ) : statements.length === 0 ? (
        <Empty
          description="No GHG statements yet. Create your first statement for this project."
          image={Empty.PRESENTED_IMAGE_SIMPLE}
        >
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
            New statement
          </Button>
        </Empty>
      ) : (
        <V3DataTable rowKey="id" columns={columns} dataSource={statements} pagination={false} />
      )}

      <CreateStatementModal
        open={createOpen}
        isometricProjectId={isometricProjectId}
        onClose={() => setCreateOpen(false)}
        onCreate={createStatement}
        onCreated={handleCreated}
      />

      <SubmitStatementModal
        open={Boolean(submitTarget)}
        statement={submitTarget}
        isometricProjectId={isometricProjectId}
        onClose={() => setSubmitTarget(null)}
        onSubmit={submitStatement}
        onSubmitted={() => {
          setSubmitTarget(null);
          refresh();
        }}
      />
    </>
  );
}
