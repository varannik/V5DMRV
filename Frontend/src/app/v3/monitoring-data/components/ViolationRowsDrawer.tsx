"use client";

import React, { useEffect, useState } from "react";
import { Alert, Drawer, Spin, Table, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import type { PreflightViolation } from "@/app/services/api/preflightAPI";
import type { ViolationRow } from "@/app/services/api/monitoringBatchAPI";
import { getViolationRows } from "@/app/services/api/monitoringBatchAPI";
import styles from "../monitoringData.module.css";

interface ViolationRowsDrawerProps {
  open: boolean;
  localProjectId: string;
  batchId: string;
  violation: PreflightViolation | null;
  onClose: () => void;
}

export default function ViolationRowsDrawer({
  open,
  localProjectId,
  batchId,
  violation,
  onClose,
}: ViolationRowsDrawerProps) {
  const [rows, setRows] = useState<ViolationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !violation?.id) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    getViolationRows(localProjectId, batchId, String(violation.id))
      .then((res) => {
        if (cancelled) return;
        setRows(res?.data?.rows || []);
        setTotal(res?.data?.total || 0);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load rows");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, localProjectId, batchId, violation?.id]);

  const affected = violation?.affected_field || null;

  const columns: ColumnsType<ViolationRow> = [
    {
      title: "File row",
      dataIndex: "rowNumber",
      width: 90,
      render: (n: number) => <span className={styles.mono}>{n}</span>,
    },
    {
      title: "Measured at",
      dataIndex: "measuredAt",
      width: 180,
      render: (v: string) => (v ? dayjs(v).format("D MMM YYYY HH:mm") : "—"),
    },
    {
      title: "Parameter",
      dataIndex: "parameter",
      render: (p: string) => (
        <span className={styles.mono} style={affected === p ? { fontWeight: 700 } : undefined}>
          {p}
        </span>
      ),
    },
    {
      title: "Value",
      dataIndex: "value",
      width: 140,
      align: "right",
      render: (v: number | null, record) => {
        const isCulprit = !affected || affected === record.parameter;
        return (
          <span
            style={
              isCulprit
                ? {
                    fontWeight: 700,
                    color: "#991b1b",
                    background: "#fee2e2",
                    padding: "1px 6px",
                    borderRadius: 4,
                  }
                : undefined
            }
          >
            {v === null ? "blank" : v.toLocaleString(undefined, { maximumFractionDigits: 6 })}
            {record.unit ? ` ${record.unit}` : ""}
          </span>
        );
      },
    },
    {
      title: "Flags",
      key: "flags",
      width: 160,
      render: (_, record) => (
        <>
          {record.qualityFlag ? <Tag>{record.qualityFlag}</Tag> : null}
          {!record.inPeriod ? <Tag color="warning">outside period</Tag> : null}
        </>
      ),
    },
  ];

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={720}
      title={violation?.rule_name || violation?.rule_id || "Affected rows"}
    >
      {error ? <Alert type="error" showIcon message={error} /> : null}

      <p className={styles.panelHint} style={{ marginBottom: 14 }}>
        {total > rows.length
          ? `Showing the first ${rows.length} of ${total} affected rows.`
          : `${rows.length} affected row${rows.length === 1 ? "" : "s"}.`}{" "}
        Row numbers match the uploaded file, counting the header as row 1.
      </p>

      {typeof violation?.violation_detail?.message === "string" ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 14 }}
          message={violation.violation_detail.message}
        />
      ) : null}

      {loading ? (
        <Spin />
      ) : (
        <Table
          rowKey={(r) => `${r.rowNumber}-${r.parameter}`}
          columns={columns}
          dataSource={rows}
          size="small"
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
        />
      )}
    </Drawer>
  );
}
