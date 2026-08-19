"use client";

import React, { useMemo } from "react";
import dayjs from "dayjs";
import styles from "../monitoringData.module.css";

interface PeriodFitBarProps {
  periodStart: string | null;
  periodEnd: string | null;
  dataStart: string | null;
  dataEnd: string | null;
}

export interface PeriodFit {
  /** Fraction of the entry period covered by the uploaded data, 0..1. */
  coverage: number;
  hasOverlap: boolean;
  startsBefore: boolean;
  endsAfter: boolean;
  valid: boolean;
}

/**
 * How the uploaded data's time span lines up with the GHG entry period.
 * Exported so the upload stage can warn without re-deriving the geometry.
 */
export function computePeriodFit({
  periodStart,
  periodEnd,
  dataStart,
  dataEnd,
}: PeriodFitBarProps): PeriodFit {
  const ps = periodStart ? dayjs(periodStart).startOf("day") : null;
  const pe = periodEnd ? dayjs(periodEnd).endOf("day") : null;
  const ds = dataStart ? dayjs(dataStart) : null;
  const de = dataEnd ? dayjs(dataEnd) : null;

  if (!ps || !pe || !ds || !de || !pe.isAfter(ps)) {
    return { coverage: 0, hasOverlap: false, startsBefore: false, endsAfter: false, valid: false };
  }

  const periodMs = pe.valueOf() - ps.valueOf();
  const overlapStart = Math.max(ps.valueOf(), ds.valueOf());
  const overlapEnd = Math.min(pe.valueOf(), de.valueOf());
  const overlapMs = Math.max(0, overlapEnd - overlapStart);

  return {
    coverage: periodMs > 0 ? overlapMs / periodMs : 0,
    hasOverlap: overlapMs > 0,
    startsBefore: ds.isBefore(ps),
    endsAfter: de.isAfter(pe),
    valid: true,
  };
}

export default function PeriodFitBar(props: PeriodFitBarProps) {
  const { periodStart, periodEnd, dataStart, dataEnd } = props;
  const fit = useMemo(() => computePeriodFit(props), [props]);

  const geometry = useMemo(() => {
    if (!fit.valid) return null;
    const ps = dayjs(periodStart).startOf("day").valueOf();
    const pe = dayjs(periodEnd).endOf("day").valueOf();
    const ds = dayjs(dataStart).valueOf();
    const de = dayjs(dataEnd).valueOf();

    // The track spans the union of period and data so out-of-period data is visible.
    const axisStart = Math.min(ps, ds);
    const axisEnd = Math.max(pe, de);
    const span = axisEnd - axisStart || 1;
    const pct = (v: number) => ((v - axisStart) / span) * 100;

    const segments: Array<{ left: number; width: number; outside: boolean }> = [];
    if (ds < ps) {
      segments.push({ left: pct(ds), width: pct(Math.min(de, ps)) - pct(ds), outside: true });
    }
    if (fit.hasOverlap) {
      const inStart = Math.max(ds, ps);
      const inEnd = Math.min(de, pe);
      segments.push({ left: pct(inStart), width: pct(inEnd) - pct(inStart), outside: false });
    }
    if (de > pe) {
      segments.push({ left: pct(Math.max(ds, pe)), width: pct(de) - pct(Math.max(ds, pe)), outside: true });
    }

    return {
      periodLeft: pct(ps),
      periodWidth: pct(pe) - pct(ps),
      segments,
      axisStart,
      axisEnd,
    };
  }, [fit, periodStart, periodEnd, dataStart, dataEnd]);

  if (!fit.valid || !geometry) {
    return (
      <div className={styles.periodFit}>
        <p className={styles.panelHint}>
          {!periodStart || !periodEnd
            ? "This GHG entry has no reporting period set, so coverage cannot be checked."
            : "No timestamps were detected in the file, so coverage cannot be checked."}
        </p>
      </div>
    );
  }

  const coveragePct = Math.round(fit.coverage * 100);

  return (
    <div className={styles.periodFit}>
      <p className={styles.sectionLabel}>Coverage of the entry period</p>
      <div
        className={styles.periodFitTrack}
        role="img"
        aria-label={`Uploaded data covers ${coveragePct} percent of the entry period`}
      >
        {/* The entry period itself is the neutral band. */}
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${geometry.periodLeft}%`,
            width: `${geometry.periodWidth}%`,
            background: "rgba(10, 22, 34, 0.08)",
            borderLeft: "1px solid rgba(10, 22, 34, 0.18)",
            borderRight: "1px solid rgba(10, 22, 34, 0.18)",
          }}
        />
        {geometry.segments.map((seg, i) => (
          <div
            key={`${seg.left}-${i}`}
            className={seg.outside ? styles.periodFitOutside : styles.periodFitCoverage}
            style={{ left: `${seg.left}%`, width: `${Math.max(seg.width, 0.5)}%` }}
          />
        ))}
      </div>

      <div className={styles.periodFitAxis}>
        <span>{dayjs(geometry.axisStart).format("D MMM YYYY")}</span>
        <span>{dayjs(geometry.axisEnd).format("D MMM YYYY")}</span>
      </div>

      <div className={styles.periodFitReadout}>
        <span>
          Data covers <span className={styles.periodFitStrong}>{coveragePct}%</span> of the entry
          period ({dayjs(periodStart).format("D MMM")} – {dayjs(periodEnd).format("D MMM YYYY")}).
        </span>
        {fit.startsBefore || fit.endsAfter ? (
          <span>
            Some readings fall{" "}
            {fit.startsBefore && fit.endsAfter
              ? "before and after"
              : fit.startsBefore
                ? "before"
                : "after"}{" "}
            the period.
          </span>
        ) : null}
        {!fit.hasOverlap ? (
          <span className={styles.periodFitStrong}>
            No readings fall inside the entry period.
          </span>
        ) : null}
      </div>

      <div className={styles.periodFitLegend}>
        <span className={styles.periodFitLegendItem}>
          <span className={`${styles.periodFitSwatch} ${styles.periodFitSwatchPeriod}`} />
          Entry period
        </span>
        <span className={styles.periodFitLegendItem}>
          <span className={`${styles.periodFitSwatch} ${styles.periodFitSwatchIn}`} />
          Readings in period
        </span>
        {fit.startsBefore || fit.endsAfter ? (
          <span className={styles.periodFitLegendItem}>
            <span className={`${styles.periodFitSwatch} ${styles.periodFitSwatchOut}`} />
            Outside period
          </span>
        ) : null}
      </div>
    </div>
  );
}
