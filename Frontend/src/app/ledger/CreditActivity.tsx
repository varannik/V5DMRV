"use client";

import React from "react";
import {
  Alert,
  Button,
  Empty,
  Spin,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { ReloadOutlined } from "@ant-design/icons";
import CertificateLink from "./components/CertificateLink";
import { useCreditActivity } from "./hooks/useCreditActivity";
import styles from "./ledger.module.css";
import { REGISTRY_LABELS, type LedgerRegistry } from "./types/normalizedCredit";
import { LEDGER_ACTIVE_REGISTRY } from "./utils/registryConnection";
import {
  ACTIVITY_TYPE_LABELS,
  type ActivityType,
  type NormalizedActivityItem,
} from "./utils/normalizeActivity";
import { formatCredits } from "@/app/utils/creditUnits";

const { Text, Title } = Typography;

const TYPE_COLORS: Record<ActivityType, string> = {
  delivery: "blue",
  transfer: "orange",
  retirement: "red",
};

function formatDate(value?: string) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface CreditActivityProps {
  activeRegistry: LedgerRegistry;
}

export default function CreditActivity({ activeRegistry }: CreditActivityProps) {
  const registry = activeRegistry === "all" ? LEDGER_ACTIVE_REGISTRY : activeRegistry;
  const { items, loading, loadingMore, error, hasMore, refresh, loadMore } =
    useCreditActivity(registry);

  const columns: ColumnsType<NormalizedActivityItem> = [
    {
      title: "Type",
      dataIndex: "type",
      key: "type",
      width: 120,
      render: (type: ActivityType) => (
        <Tag color={TYPE_COLORS[type]}>{ACTIVITY_TYPE_LABELS[type]}</Tag>
      ),
    },
    {
      title: "ID",
      dataIndex: "id",
      key: "id",
      render: (id: string) => <Text code className={styles.batchId}>{id}</Text>,
    },
    {
      title: "Date",
      dataIndex: "date",
      key: "date",
      render: formatDate,
    },
    {
      title: "Amount",
      key: "amount",
      render: (_, record) =>
        record.creditKgs > 0 ? formatCredits(record.creditKgs) : "—",
    },
    {
      title: "Counterparty",
      dataIndex: "counterparty",
      key: "counterparty",
      render: (value?: string) => value || "—",
    },
    {
      title: "Certificate",
      key: "certificate",
      width: 140,
      render: (_, record) => <CertificateLink url={record.certificateUrl} label="Open" />,
    },
  ];

  if (loading && items.length === 0) {
    return (
      <div className={styles.overviewLoading}>
        <Spin size="large" />
        <Text type="secondary">Loading activity…</Text>
      </div>
    );
  }

  if (error && items.length === 0) {
    return (
      <Alert
        type="error"
        showIcon
        className={styles.connectionAlert}
        message="Could not load activity"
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
            Credit activity
          </Title>
          <Text type="secondary" className={styles.overviewOrg}>
            {REGISTRY_LABELS[registry]} · deliveries, transfers, retirements
          </Text>
        </div>
        <Button icon={<ReloadOutlined />} onClick={refresh} size="small" loading={loading}>
          Refresh
        </Button>
      </div>

      <div className={styles.tableCard}>
        <Table
          rowKey={(row) => `${row.type}-${row.id}`}
          size="middle"
          columns={columns}
          dataSource={items}
          pagination={false}
          loading={loading}
          locale={{
            emptyText: (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No transactions yet" />
            ),
          }}
        />

        {hasMore && (
          <div className={styles.paginationBar}>
            <span />
            <Button size="small" loading={loadingMore} onClick={loadMore}>
              Load more
            </Button>
            <span />
          </div>
        )}
      </div>
    </div>
  );
}
