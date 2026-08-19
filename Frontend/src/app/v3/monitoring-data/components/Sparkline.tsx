"use client";

import React, { useMemo } from "react";
import styles from "../monitoringData.module.css";

interface SparklineProps {
  points: Array<{ t: string; v: number }>;
  width?: number;
  height?: number;
  ariaLabel?: string;
}

/**
 * Shows the shape of the raw series behind a computed total, so the number is
 * visibly traceable to the data rather than appearing from nowhere.
 */
export default function Sparkline({
  points,
  width = 120,
  height = 28,
  ariaLabel,
}: SparklineProps) {
  const path = useMemo(() => {
    if (points.length < 2) return null;

    const values = points.map((p) => p.v);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const pad = 2;
    const usableH = height - pad * 2;

    const coords = points.map((p, i) => {
      const x = (i / (points.length - 1)) * width;
      const y = pad + usableH - ((p.v - min) / span) * usableH;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    });

    return {
      line: `M${coords.join("L")}`,
      area: `M0,${height}L${coords.join("L")}L${width},${height}Z`,
    };
  }, [points, width, height]);

  if (!path) {
    return <span className={styles.sparklineEmpty}>{points.length === 1 ? "1 point" : "—"}</span>;
  }

  return (
    <svg
      className={styles.sparkline}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={ariaLabel || `Series of ${points.length} readings`}
    >
      <path className={styles.sparklineFill} d={path.area} />
      <path className={styles.sparklineStroke} d={path.line} />
    </svg>
  );
}
