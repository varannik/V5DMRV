"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Spin, Table, Tooltip } from "antd";
import { ReloadOutlined } from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import type {
  AggregatePreview,
  AggregateResult,
  MonitoringBatch,
} from "@/app/services/api/monitoringBatchAPI";
import { getBatchAggregates } from "@/app/services/api/monitoringBatchAPI";
import Sparkline from "./Sparkline";
import styles from "../monitoringData.module.css";

const AGGREGATION_LABELS: Record<string, string> = {
  sum: "Sum",
  mean: "Average",
  median: "Median",
  min: "Minimum",
  max: "Maximum",
  first: "First",
  last: "Last",
  delta: "Last − first",
  integrate_over_time: "Integrated over time",
  weighted_mean: "Weighted average",
  count: "Count",
  constant: "Constant",
};

function formatValue(n: number | null | undefined) {
  if (n === null || n === undefined) return "—";
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e9 || abs < 1e-4)) return n.toExponential(3);
  return n.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

interface AggregateReviewStageProps {
  localProjectId: string;
  batch: MonitoringBatch;
  onCount: (count: number | null) => void;
  onContinue: () => void;
  onBack: () => void;
}

export default function AggregateReviewStage({
  localProjectId,
  batch,
  onCount,
  onContinue,
  onBack,
}: AggregateReviewStageProps) {
  const [preview, setPreview] = useState<AggregatePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getBatchAggregates(localProjectId, batch.id)
      .then((res) => {
        if (cancelled) return;
        setPreview(res?.data || null);
        onCount(res?.data?.results.filter((r) => r.status === "ready").length ?? null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not compute totals");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // onCount is a stable setState from the parent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localProjectId, batch.id, reloadToken]);

  const blocking = useMemo(
    () => (preview?.results || []).filter((r) => r.status !== "ready"),
    [preview],
  );
  const ready = useMemo(
    () => (preview?.results || []).filter((r) => r.status === "ready"),
    [preview],
  );

  const columns: ColumnsType<AggregateResult> = [
    {
      title: "Component input",
      key: "input",
      render: (_, r) => (
        <div>
          <div style={{ fontWeight: 600, color: "#0a1622" }}>{r.displayName}</div>
          <div className={styles.mapColStats}>{r.componentName}</div>
        </div>
      ),
    },
    {
      title: "From column",
      key: "source",
      width: 170,
      render: (_, r) => (
        <div>
          <div className={styles.mono}>{r.sourceColumn}</div>
          <div className={styles.mapColStats}>
            {AGGREGATION_LABELS[r.aggregation] || r.aggregation}
          </div>
        </div>
      ),
    },
    {
      title: "Shape of the data",
      key: "series",
      width: 150,
      render: (_, r) => (
        <Tooltip
          title={
            r.rowsUsed
              ? `${r.rowsUsed} readings · min ${formatValue(r.min)} · avg ${formatValue(
                  r.mean,
                )} · max ${formatValue(r.max)}`
              : "No readings"
          }
        >
          <span>
            <Sparkline
              points={r.series}
              ariaLabel={`${r.displayName}: ${r.rowsUsed} readings`}
            />
          </span>
        </Tooltip>
      ),
    },
    {
      title: "Rows",
      dataIndex: "rowsUsed",
      width: 70,
      align: "right",
      render: (n: number) => <span className={styles.aggStats}>{n.toLocaleString()}</span>,
    },
    {
      title: "Computed value",
      key: "value",
      width: 210,
      align: "right",
      render: (_, r) => {
        if (r.status !== "ready") {
          return (
            <Tooltip title={r.message || ""}>
              <span style={{ color: "#991b1b", fontWeight: 600, fontSize: 12 }}>
                {r.status === "no_data" ? "No data in period" : "Cannot compute"}
              </span>
            </Tooltip>
          );
        }
        return (
          <div>
            <span className={styles.aggValue}>{formatValue(r.value)}</span>
            {r.unit ? <span className={styles.aggUnit}>{r.unit}</span> : null}
            {r.conversionFactor !== null && r.conversionFactor !== 1 ? (
              <div style={{ marginTop: 4 }}>
                <Tooltip
                  title={`${r.sourceUnit} → ${r.unit}, multiplied by ${r.conversionFactor}`}
                >
                  <span className={`${styles.chip} ${styles.chipConverted}`}>
                    converted ×{r.conversionFactor}
                  </span>
                </Tooltip>
              </div>
            ) : null}
          </div>
        );
      },
    },
  ];

  if (loading) {
    return (
      <div className={styles.panel}>
        <Spin />
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h3 className={styles.panelTitle}>Review the computed totals</h3>
          <p className={styles.panelHint}>
            These are the exact values applied to the GHG entry — nothing is recomputed after this
            step. Each sparkline shows the raw series behind its number.
          </p>
        </div>
        <Button icon={<ReloadOutlined />} onClick={() => setReloadToken((n) => n + 1)}>
          Recompute
        </Button>
      </div>

      {error ? (
        <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />
      ) : null}

      {blocking.length ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message={`${blocking.length} input${blocking.length === 1 ? "" : "s"} could not be computed`}
          description="Those inputs stay empty, so their components will not sync to Isometric. Fix the mapping or the period, or enter them manually on the Components tab."
        />
      ) : null}

      <Table
        rowKey={(r) => `${r.componentId}-${r.inputKey}`}
        columns={columns}
        dataSource={preview?.results || []}
        size="small"
        pagination={false}
        rowClassName={(r) => (r.status !== "ready" ? styles.mapRowIgnored : "")}
      />

      {preview?.componentReadiness.length ? (
        <div className={styles.readinessFooter}>
          <span className={styles.sectionLabel} style={{ margin: 0 }}>
            Component readiness
          </span>
          {preview.componentReadiness.map((c) => {
            const complete = c.required > 0 && c.filled >= c.required;
            return (
              <Tooltip
                key={c.componentId}
                title={
                  complete
                    ? "Every input is filled — this component will sync"
                    : `Still empty: ${c.missingInputs.join(", ") || "unknown"}`
                }
              >
                <span
                  className={`${styles.readinessChip} ${
                    complete
                      ? styles.readinessChipComplete
                      : c.filled > 0
                        ? styles.readinessChipPartial
                        : ""
                  }`}
                >
                  {c.componentName} {c.filled}/{c.required}
                </span>
              </Tooltip>
            );
          })}
        </div>
      ) : null}

      <div className={styles.stageActions}>
        <Button onClick={onBack}>Back to validation</Button>
        <span className={styles.stageActionsSpacer} />
        <Button type="primary" disabled={ready.length === 0} onClick={onContinue}>
          Apply {ready.length} input{ready.length === 1 ? "" : "s"} to the entry
        </Button>
      </div>
    </div>
  );
}
