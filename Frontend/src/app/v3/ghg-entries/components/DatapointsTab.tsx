"use client";

import React, { useMemo, useState } from "react";
import type { ColumnsType } from "antd/es/table";
import { Button, Empty, Modal, Select, Spin, Typography, message } from "antd";
import V3DataTable from "../../components/V3DataTable";
import V3StatusBadge from "../../components/V3StatusBadge";
import type { RemovalDatapoint, RemovalSource } from "../types";
import { getRegistryAdapter } from "@/app/shell/registry/adapters";
import { useEntryProvenance } from "../../monitoring-data/hooks/useEntryProvenance";
import ProvenanceChip from "../../monitoring-data/components/ProvenanceChip";
import styles from "../../v3.module.css";

interface DatapointsTabProps {
  datapoints: RemovalDatapoint[];
  loading: boolean;
  projectSources?: RemovalSource[];
  canLinkSources?: boolean;
  removalId?: string;
  localProjectId?: string | null;
  onChanged?: () => Promise<void>;
}

export default function DatapointsTab({
  datapoints,
  loading,
  projectSources = [],
  canLinkSources = false,
  removalId,
  localProjectId,
  onChanged,
}: DatapointsTabProps) {
  const [messageApi, contextHolder] = message.useMessage();
  const [editing, setEditing] = useState<RemovalDatapoint | null>(null);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const sourceNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of projectSources) {
      map.set(s.id, s.name || s.filename || s.id);
    }
    return map;
  }, [projectSources]);

  const { byDatapoint } = useEntryProvenance(localProjectId ?? null, removalId ?? null);

  const columns: ColumnsType<RemovalDatapoint> = [
    { title: "Datapoint ID", dataIndex: "id", key: "id", render: (id) => <code>{id}</code> },
    { title: "Name", dataIndex: "name", key: "name" },
    {
      title: "Value",
      dataIndex: "value",
      key: "value",
      render: (value, row) => {
        const prov = byDatapoint.get(row.id);
        return (
          <span className={styles.datapointValueCell}>
            <span>{value}</span>
            {prov ? <ProvenanceChip record={prov} compact /> : null}
          </span>
        );
      },
    },
    { title: "Component", dataIndex: "componentName", key: "component" },
    {
      title: "Sources",
      key: "sources",
      render: (_, row) => {
        const ids = row.sourceIds || [];
        if (ids.length === 0) return <Typography.Text type="secondary">None</Typography.Text>;
        return ids
          .map((id) => sourceNameById.get(id) || row.sourceName || id)
          .filter(Boolean)
          .join(", ");
      },
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (status: RemovalDatapoint["status"]) => (
        <V3StatusBadge
          label={status === "complete" ? "Complete" : "Missing"}
          variant={status === "complete" ? "verified" : "missing"}
        />
      ),
    },
  ];

  if (canLinkSources) {
    columns.push({
      title: "",
      key: "actions",
      width: 110,
      render: (_, row) => (
        <Button
          size="small"
          type="link"
          onClick={() => {
            setEditing(row);
            setSelectedSourceIds(row.sourceIds || []);
          }}
        >
          Edit sources
        </Button>
      ),
    });
  }

  const handleSaveSources = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const adapter = getRegistryAdapter("isometric");
      if (adapter.updateMeasuredValueEvidence) {
        await adapter.updateMeasuredValueEvidence(editing.id, selectedSourceIds);
      } else {
        throw new Error("Evidence linking is not supported for this registry");
      }
      messageApi.success("Sources updated");
      setEditing(null);
      await onChanged?.();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed to update sources");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.loadingCenter}>
        <Spin />
      </div>
    );
  }

  return (
    <div className={styles.entryTabPanel}>
      {contextHolder}
      <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
        Measured values used in this entry&apos;s calculations. Each datapoint should reference
        evidence sources for verification. Values marked <em>Raw data</em> were derived from an
        uploaded reading series that passed the data quality check.
      </Typography.Paragraph>
      {datapoints.length === 0 ? (
        <Empty description="No datapoints linked to this GHG entry" />
      ) : (
        <V3DataTable<RemovalDatapoint>
          rowKey="id"
          columns={columns}
          dataSource={datapoints}
        />
      )}

      <Modal
        title={`Edit sources — ${editing?.name || ""}`}
        open={Boolean(editing)}
        onCancel={() => setEditing(null)}
        onOk={() => void handleSaveSources()}
        confirmLoading={saving}
        okText="Save"
      >
        <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
          Select evidence sources that support this measured value.
        </Typography.Paragraph>
        <Select
          mode="multiple"
          style={{ width: "100%" }}
          placeholder="Select sources"
          value={selectedSourceIds}
          onChange={setSelectedSourceIds}
          options={projectSources.map((s) => ({
            value: s.id,
            label: s.name || s.filename || s.id,
          }))}
          notFoundContent="No synced sources — sync documents in Evidence first"
        />
      </Modal>
    </div>
  );
}
