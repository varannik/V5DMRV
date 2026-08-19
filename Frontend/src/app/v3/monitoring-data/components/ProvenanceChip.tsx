"use client";

import React from "react";
import { Tooltip } from "antd";
import {
  CheckCircleFilled,
  ExclamationCircleFilled,
  LineChartOutlined,
} from "@ant-design/icons";
import type { ProvenanceRecord } from "@/app/services/api/monitoringBatchAPI";
import styles from "../monitoringData.module.css";

const AGGREGATION_LABELS: Record<string, string> = {
  sum: "summed",
  mean: "averaged",
  median: "median of",
  min: "minimum of",
  max: "maximum of",
  first: "first of",
  last: "last of",
  delta: "last minus first of",
  integrate_over_time: "integrated over time from",
  weighted_mean: "time-weighted average of",
  count: "counted across",
  constant: "constant, not derived from",
};

interface ProvenanceChipProps {
  record: ProvenanceRecord;
  /** Compact renders the icon only, for dense table cells. */
  compact?: boolean;
}

/**
 * Marks a value as derived from a raw-data batch rather than typed in, and
 * whether the DQ run behind it passed. Verifiers look for exactly this.
 */
export default function ProvenanceChip({ record, compact = false }: ProvenanceChipProps) {
  const overridden = Boolean(record.overrideReason);
  const passed = record.dqGatePassed === true && !overridden;
  const how = AGGREGATION_LABELS[record.aggregation || ""] || record.aggregation || "derived from";

  const tooltip = (
    <div>
      <div>
        {record.value !== null ? `${record.value} ${record.unit || ""} — ` : ""}
        {how} {record.rowsUsed} reading{record.rowsUsed === 1 ? "" : "s"}
      </div>
      {record.batchFilename ? <div>File: {record.batchFilename}</div> : null}
      <div>
        Data quality:{" "}
        {overridden
          ? "gate overridden"
          : record.dqGatePassed === true
            ? "passed"
            : record.dqGatePassed === false
              ? "failed"
              : "no verdict"}
      </div>
      {overridden ? <div>Reason: {record.overrideReason}</div> : null}
      <div>Applied {new Date(record.appliedAt).toLocaleString()}</div>
    </div>
  );

  return (
    <Tooltip title={tooltip}>
      <span
        className={`${styles.provChip} ${
          passed ? styles.provChipPass : styles.provChipWarn
        }`}
      >
        {passed ? <CheckCircleFilled /> : overridden ? <ExclamationCircleFilled /> : <LineChartOutlined />}
        {compact ? null : <span>{overridden ? "Raw data · override" : "Raw data"}</span>}
      </span>
    </Tooltip>
  );
}
