"use client";

import React, { useMemo } from "react";
import { Progress, Tag } from "antd";
import { RightOutlined } from "@ant-design/icons";
import type { PreflightRun, PreflightViolation } from "@/app/services/api/preflightAPI";
import styles from "../monitoringData.module.css";

/** Scores arrive as 0..1 or 0..100 depending on the lane. */
export function toPercent(score: number | null | undefined): number | null {
  if (score === null || score === undefined || Number.isNaN(Number(score))) return null;
  const n = Number(score);
  return n <= 1 ? Math.round(n * 100) : Math.round(Math.min(100, n));
}

export function scoreColor(percent: number) {
  if (percent >= 80) return "#389e0d";
  if (percent >= 50) return "#d48806";
  return "#cf1322";
}

const SEVERITY_ORDER = ["critical", "high", "medium", "low"] as const;

const SEVERITY_TAG: Record<string, string> = {
  critical: "error",
  high: "error",
  medium: "warning",
  low: "default",
};

interface DqResultPanelProps {
  run: PreflightRun;
  onViolationClick?: (violation: PreflightViolation) => void;
}

export default function DqResultPanel({ run, onViolationClick }: DqResultPanelProps) {
  const readiness = toPercent(run.readinessScore);
  const dimensions = useMemo(() => {
    const out: Array<{ name: string; percent: number }> = [];
    for (const [key, value] of Object.entries(run.dimensionScores || {})) {
      const pct = toPercent(value as number);
      if (pct === null) continue;
      out.push({ name: key.replace(/_/g, " "), percent: pct });
    }
    return out.sort((a, b) => a.percent - b.percent);
  }, [run.dimensionScores]);

  const grouped = useMemo(() => {
    const violations = Array.isArray(run.violations) ? run.violations : [];
    const map = new Map<string, PreflightViolation[]>();
    for (const v of violations) {
      const sev = String(v.severity || "low").toLowerCase();
      const key = SEVERITY_ORDER.includes(sev as (typeof SEVERITY_ORDER)[number])
        ? sev
        : "low";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(v);
    }
    return map;
  }, [run.violations]);

  const isLocal = run.source !== "datasentinel";

  return (
    <div>
      <div className={styles.dqKpiRow}>
        <div className={styles.dqKpi}>
          <span className={styles.dqKpiLabel}>Readiness</span>
          {readiness === null ? (
            <span className={styles.dqKpiValue}>—</span>
          ) : (
            <Progress
              type="circle"
              percent={readiness}
              size={72}
              strokeColor={scoreColor(readiness)}
            />
          )}
        </div>
        <div className={styles.dqKpi}>
          <span className={styles.dqKpiLabel}>Gate</span>
          <span className={styles.dqKpiValue}>
            {run.gatePassed === true ? (
              <Tag color="success">Passed</Tag>
            ) : run.gatePassed === false ? (
              <Tag color="error">Blocked</Tag>
            ) : (
              "—"
            )}
          </span>
          <span className={styles.panelHint}>
            {run.gatePassed === false
              ? "Critical and high findings block applying to the entry."
              : "No blocking findings in this batch."}
          </span>
        </div>
        <div className={styles.dqKpi}>
          <span className={styles.dqKpiLabel}>Findings</span>
          <span className={styles.dqKpiValue}>{run.totalViolations ?? 0}</span>
          <span className={styles.panelHint}>
            {run.criticalViolationCount ?? 0} critical · {run.highViolationCount ?? 0} high
          </span>
        </div>
      </div>

      {dimensions.length ? (
        <>
          <p className={styles.sectionLabel}>Quality dimensions</p>
          <div className={styles.dqDimensionGrid}>
            {dimensions.map((d) => (
              <div key={d.name} className={styles.dqDimension}>
                <div className={styles.dqDimensionName}>{d.name}</div>
                <div
                  className={styles.dqDimensionValue}
                  style={{ color: scoreColor(d.percent) }}
                >
                  {d.percent}%
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {grouped.size === 0 ? (
        <p className={styles.panelHint}>
          No findings — every check passed on the readings in this batch.
        </p>
      ) : (
        SEVERITY_ORDER.filter((sev) => grouped.has(sev)).map((sev) => {
          const list = grouped.get(sev)!;
          return (
            <div key={sev}>
              <p className={styles.sectionLabel}>
                {sev} ({list.length})
              </p>
              <div className={styles.violationList}>
                {list.map((v, i) => {
                  const rowCount = Number(v.record_count ?? 0);
                  const canDrill =
                    Boolean(onViolationClick) &&
                    Array.isArray((v as { row_numbers?: number[] }).row_numbers) &&
                    ((v as { row_numbers?: number[] }).row_numbers?.length ?? 0) > 0;
                  return (
                    <button
                      key={v.id || `${sev}-${i}`}
                      type="button"
                      className={`${styles.violationItem} ${
                        canDrill ? styles.violationItemClickable : ""
                      }`}
                      onClick={canDrill ? () => onViolationClick?.(v) : undefined}
                      disabled={!canDrill}
                    >
                      <Tag color={SEVERITY_TAG[sev]}>{sev}</Tag>
                      <div className={styles.violationBody}>
                        <div className={styles.violationName}>
                          {v.rule_name || v.rule_id || "Data quality finding"}
                        </div>
                        <div className={styles.violationMeta}>
                          {[
                            v.dimension,
                            v.affected_field,
                            rowCount ? `${rowCount} row${rowCount === 1 ? "" : "s"}` : null,
                            typeof v.violation_detail?.message === "string"
                              ? v.violation_detail.message
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </div>
                      {canDrill ? <RightOutlined style={{ opacity: 0.35 }} /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span
          className={`${styles.laneBadge} ${
            isLocal ? styles.laneBadgeLocal : styles.laneBadgeRemote
          }`}
        >
          {isLocal ? "Local rules" : "DataSentinel"}
        </span>
        {isLocal ? (
          <span className={styles.panelHint}>
            Connect DataSentinel in settings for the full rule library and cross-period checks.
          </span>
        ) : null}
      </div>
    </div>
  );
}
