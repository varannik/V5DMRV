"use client";

import React from "react";
import { Button } from "antd";
import styles from "../../v3.module.css";

interface LCANetNegativityBarProps {
  netTonnes: number;
  removalEfficiencyPct: number;
  lcaEmissionsTonnes: number;
  onShowBreakdown?: () => void;
}

export default function LCANetNegativityBar({
  netTonnes,
  removalEfficiencyPct,
  lcaEmissionsTonnes,
  onShowBreakdown,
}: LCANetNegativityBarProps) {
  const netLabel = `${netTonnes.toFixed(3)} tCO₂e`;
  const isPositive = netTonnes > 0;

  return (
    <div className={styles.netNegativityBar}>
      <div>
        <div className={styles.netNegativityLabel}>Net Negativity</div>
        <div
          className={`${styles.netNegativityValue} ${
            isPositive ? styles.netNegativityPositive : styles.netNegativityNegative
          }`}
        >
          {netLabel}
        </div>
      </div>
      <div className={styles.netNegativityMeta}>
        <span>Removal efficiency: {removalEfficiencyPct.toFixed(1)}%</span>
        <span>LCA emissions: {lcaEmissionsTonnes.toFixed(3)} tCO₂e</span>
      </div>
      {onShowBreakdown ? (
        <Button type="link" onClick={onShowBreakdown}>
          Show full breakdown
        </Button>
      ) : null}
    </div>
  );
}
