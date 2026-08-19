"use client";

import React, { useState } from "react";
import {
  Alert,
  Button,
  Empty,
  Select,
  Space,
  Spin,
  Table,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  LeftOutlined,
  ReloadOutlined,
  RightOutlined,
} from "@ant-design/icons";
import styles from "./ledger.module.css";
import { BatchStatusBadge, RegistryBadge } from "./components/RegistryBadge";
import {
  useCreditBatches,
  type BatchStatusFilter,
} from "./hooks/useCreditBatches";
import { formatCredits } from "@/app/utils/creditUnits";
import { REGISTRY_LABELS, type LedgerRegistry, type NormalizedCreditBatch } from "./types/normalizedCredit";
import { LEDGER_ACTIVE_REGISTRY } from "./utils/registryConnection";

const { Text, Title } = Typography;

const STATUS_OPTIONS: { value: BatchStatusFilter; label: string }[] = [
  { value: "ALL", label: "All statuses" },
  { value: "ACTIVE", label: "Active" },
  { value: "SPLIT", label: "Split" },
  { value: "RETIRED", label: "Retired" },
  { value: "DELIVERED", label: "Delivered" },
];

function formatDate(value?: string) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

interface CreditBatchesProps {
  activeRegistry: LedgerRegistry;
}

export default function CreditBatches({ activeRegistry }: CreditBatchesProps) {
  const registry = activeRegistry === "all" ? LEDGER_ACTIVE_REGISTRY : activeRegistry;
  const [statusFilter, setStatusFilter] = useState<BatchStatusFilter>("ALL");
  const {
    batches,
    loading,
    error,
    refresh,
    hasNextPage,
    hasPrevPage,
    totalCount,
    goNext,
    goPrev,
  } = useCreditBatches(registry, statusFilter);

  const columns: ColumnsType<NormalizedCreditBatch> = [
    {
      title: "Serial Number",
      key: "serial",
      render: (_, record) => (
        <Text code className={styles.batchId}>
          {record.serialNumber || record.id}
        </Text>
      ),
    },
    {
      title: "Registry",
      key: "registry",
      width: 110,
      render: (_, record) => <RegistryBadge registry={record.registry} />,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 120,
      render: (status: string) => <BatchStatusBadge status={status} />,
    },
    {
      title: "Size",
      key: "credits",
      render: (_, record) => (
        <Space direction="vertical" size={0}>
          <Text strong>{formatCredits(record.creditKgs)}</Text>
          <Text type="secondary" className={styles.batchMeta}>
            {record.creditKgs.toLocaleString()} kg
          </Text>
        </Space>
      ),
    },
    {
      title: "Project",
      dataIndex: "registryProjectId",
      key: "project",
      render: (projectId?: string) =>
        projectId ? <Text code className={styles.batchId}>{projectId}</Text> : "—",
    },
    {
      title: "Issued At",
      dataIndex: "vintage",
      key: "vintage",
      render: (vintage?: string) => formatDate(vintage),
    },
  ];

  if (loading && batches.length === 0) {
    return (
      <div className={styles.overviewLoading}>
        <Spin size="large" />
        <Text type="secondary">Loading credit batches…</Text>
      </div>
    );
  }

  if (error) {
    return (
      <Alert
        type="error"
        showIcon
        className={styles.connectionAlert}
        message="Could not load credit batches"
        description={error}
        action={
          <Button size="small" icon={<ReloadOutlined />} onClick={refresh}>
            Retry
          </Button>
        }
      />
    );
  }

  return (
    <div className={styles.batchesPanel}>
      <div className={styles.overviewHeader}>
        <div>
          <Title level={4} className={styles.overviewTitle}>
            Credit batches
          </Title>
          <Text type="secondary" className={styles.overviewOrg}>
            {REGISTRY_LABELS[registry]}
            {totalCount != null ? ` · ${totalCount.toLocaleString()} total` : ""}
          </Text>
        </div>
        <Space wrap>
          <Select
            size="small"
            className={styles.statusFilter}
            value={statusFilter}
            options={STATUS_OPTIONS}
            onChange={setStatusFilter}
          />
          <Button icon={<ReloadOutlined />} onClick={refresh} size="small" loading={loading}>
            Refresh
          </Button>
        </Space>
      </div>

      <div className={styles.tableCard}>
        <Table
          rowKey="id"
          size="middle"
          columns={columns}
          dataSource={batches}
          pagination={false}
          loading={loading}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  statusFilter === "ALL"
                    ? "No credit batches found"
                    : `No ${statusFilter.toLowerCase()} batches on this page`
                }
              />
            ),
          }}
        />

        <div className={styles.paginationBar}>
          <Button
            size="small"
            icon={<LeftOutlined />}
            disabled={!hasPrevPage || loading}
            onClick={goPrev}
          >
            Previous
          </Button>
          <Text type="secondary" className={styles.paginationHint}>
            {batches.length} shown
            {statusFilter !== "ALL" ? ` · filter: ${statusFilter}` : ""}
          </Text>
          <Button
            size="small"
            icon={<RightOutlined />}
            disabled={!hasNextPage || loading}
            onClick={goNext}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
