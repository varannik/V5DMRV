"use client";

import React, { useMemo } from "react";
import {
  Alert,
  Button,
  Empty,
  InputNumber,
  Spin,
  Table,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { ReloadOutlined } from "@ant-design/icons";
import { formatCredits, kgToTonnes, tonnesToKg } from "@/app/utils/creditUnits";
import type { NormalizedCreditBatch, RegistryCode } from "../types/normalizedCredit";
import type { BatchSelection } from "../types/batchSelection";
import { totalSelectionKg } from "../types/batchSelection";
import styles from "../ledger.module.css";

const { Text } = Typography;

interface BatchSelectorProps {
  registry: RegistryCode;
  batches: NormalizedCreditBatch[];
  selections: BatchSelection[];
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  onChange: (selections: BatchSelection[]) => void;
  maxTotalKg?: number;
}

function selectionMap(selections: BatchSelection[]) {
  return new Map(selections.map((s) => [s.batchId, s.creditQuantityKg]));
}

export default function BatchSelector({
  registry,
  batches,
  selections,
  loading,
  error,
  onRefresh,
  onChange,
  maxTotalKg,
}: BatchSelectorProps) {
  const selected = useMemo(() => selectionMap(selections), [selections]);
  const totalKg = totalSelectionKg(selections);

  const toggleBatch = (batchId: string, checked: boolean, maxKg: number) => {
    if (checked) {
      onChange([...selections.filter((s) => s.batchId !== batchId), { batchId, creditQuantityKg: maxKg }]);
      return;
    }
    onChange(selections.filter((s) => s.batchId !== batchId));
  };

  const updateQuantity = (batchId: string, tonnes: number | null, maxKg: number) => {
    const kg = tonnes != null ? Math.min(tonnesToKg(tonnes), maxKg) : 0;
    if (kg <= 0) {
      onChange(selections.filter((s) => s.batchId !== batchId));
      return;
    }
    const next = selections.filter((s) => s.batchId !== batchId);
    next.push({ batchId, creditQuantityKg: kg });
    onChange(next);
  };

  const columns: ColumnsType<NormalizedCreditBatch> = [
    {
      title: "Select",
      key: "select",
      width: 72,
      render: (_, record) => {
        const isSelected = selected.has(record.id);
        return (
          <input
            type="checkbox"
            checked={isSelected}
            aria-label={`Select batch ${record.serialNumber || record.id}`}
            onChange={(e) => toggleBatch(record.id, e.target.checked, record.creditKgs)}
          />
        );
      },
    },
    {
      title: "Serial",
      key: "serial",
      render: (_, record) => (
        <Text code className={styles.batchId}>
          {record.serialNumber || record.id}
        </Text>
      ),
    },
    {
      title: "Available",
      key: "available",
      render: (_, record) => formatCredits(record.creditKgs),
    },
    {
      title: "Quantity (tCO₂e)",
      key: "quantity",
      width: 160,
      render: (_, record) => {
        const isSelected = selected.has(record.id);
        const currentKg = selected.get(record.id) ?? 0;
        return (
          <InputNumber
            size="small"
            min={0}
            max={kgToTonnes(record.creditKgs)}
            step={0.001}
            disabled={!isSelected}
            value={isSelected ? kgToTonnes(currentKg) : undefined}
            onChange={(value) => updateQuantity(record.id, value, record.creditKgs)}
            style={{ width: "100%" }}
          />
        );
      },
    },
  ];

  if (loading) {
    return (
      <div className={styles.overviewLoading}>
        <Spin />
        <Text type="secondary">Loading active batches…</Text>
      </div>
    );
  }

  if (error) {
    return (
      <Alert
        type="error"
        showIcon
        message="Could not load batches"
        description={error}
        action={
          onRefresh ? (
            <Button size="small" icon={<ReloadOutlined />} onClick={onRefresh}>
              Retry
            </Button>
          ) : undefined
        }
      />
    );
  }

  const overMax = maxTotalKg != null && totalKg > maxTotalKg;

  return (
    <div className={styles.batchSelector}>
      <div className={styles.batchSelectorHeader}>
        <Text type="secondary">
          {batches.length} active batch{batches.length === 1 ? "" : "es"} · {registry}
        </Text>
        <Text strong className={overMax ? styles.batchSelectorOver : undefined}>
          Selected: {formatCredits(totalKg)}
        </Text>
      </div>

      {overMax && (
        <Alert
          type="warning"
          showIcon
          message={`Selected total exceeds limit of ${formatCredits(maxTotalKg)}`}
          className={styles.confirmAlert}
        />
      )}

      <Table
        rowKey="id"
        size="small"
        columns={columns}
        dataSource={batches}
        pagination={false}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="No active credit batches available"
            />
          ),
        }}
      />
    </div>
  );
}
