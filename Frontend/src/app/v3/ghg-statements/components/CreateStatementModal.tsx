"use client";

import React, { useMemo, useState } from "react";
import { Alert, Button, Modal, Spin } from "antd";
import V3DateRangePicker, { defaultMonthRange } from "../../components/V3DateRangePicker";
import V3DataTable from "../../components/V3DataTable";
import { useIsometricRemovals } from "../../hooks/useIsometricRemovals";
import { formatDateRange, formatTonnes } from "../../utils/format";
import type { Dayjs } from "dayjs";
import type { ColumnsType } from "antd/es/table";
import type { IsometricRemoval } from "../../types/v3";
import styles from "../../v3.module.css";

interface CreateStatementModalProps {
  open: boolean;
  isometricProjectId: string;
  onClose: () => void;
  onCreate: (input: { startOn: string; endOn: string }) => Promise<{
    success: boolean;
    statementId?: string;
    error?: string;
  }>;
  onCreated: (statementId?: string) => void;
}

export default function CreateStatementModal({
  open,
  isometricProjectId,
  onClose,
  onCreate,
  onCreated,
}: CreateStatementModalProps) {
  const [dateRange, setDateRange] = useState<[Dayjs | null, Dayjs | null]>(() =>
    defaultMonthRange(),
  );
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { filteredRemovals, totalTonnes, loading } = useIsometricRemovals({
    isometricProjectId,
    dateRange,
  });

  const previewColumns: ColumnsType<IsometricRemoval> = useMemo(
    () => [
      {
        title: "Entry ID",
        dataIndex: "id",
        key: "id",
        render: (id: string) => <code className={styles.entryId}>{id}</code>,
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
    ],
    [],
  );

  const handleConfirm = async () => {
    const [start, end] = dateRange;
    if (!start || !end) {
      setError("Select a start and end date for the statement period.");
      return;
    }
    setCreating(true);
    setError(null);
    const result = await onCreate({
      startOn: start.format("YYYY-MM-DD"),
      endOn: end.format("YYYY-MM-DD"),
    });
    setCreating(false);
    if (result.success) {
      onCreated(result.statementId);
    } else {
      setError(result.error || "Failed to create statement.");
    }
  };

  return (
    <Modal
      title="Choose a statement period"
      open={open}
      onCancel={onClose}
      width={720}
      footer={[
        <Button key="cancel" onClick={onClose}>
          Cancel
        </Button>,
        <Button
          key="create"
          type="primary"
          loading={creating}
          onClick={handleConfirm}
          disabled={!dateRange[0] || !dateRange[1]}
        >
          Create statement
        </Button>,
      ]}
    >
      <p className={styles.modalIntro}>
        Select the reporting period. Entries overlapping this range will be included in the
        statement preview.
      </p>

      <V3DateRangePicker value={dateRange} onChange={setDateRange} />

      <div className={styles.previewSummary}>
        <strong>{filteredRemovals.length}</strong> GHG{" "}
        {filteredRemovals.length === 1 ? "entry" : "entries"} in period ·{" "}
        <strong>{totalTonnes.toFixed(3)} tCO₂e</strong> total removed
      </div>

      {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} /> : null}

      {loading ? (
        <div className={styles.loadingCenter}>
          <Spin />
        </div>
      ) : filteredRemovals.length === 0 ? (
        <Alert
          type="warning"
          showIcon
          message="No GHG entries in this period"
          description="You can still create a draft statement, but it may have zero removals until entries are added."
        />
      ) : (
        <V3DataTable
          rowKey="id"
          size="small"
          pagination={false}
          columns={previewColumns}
          dataSource={filteredRemovals}
        />
      )}
    </Modal>
  );
}
