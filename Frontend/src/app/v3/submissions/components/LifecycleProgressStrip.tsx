"use client";

import React from "react";
import { Progress } from "antd";
import { STAGE_LABELS, STAGE_ORDER, type LifecycleResponse } from "@/app/services/api/parityAPI";
import styles from "../../v3.module.css";

interface LifecycleProgressStripProps {
  lifecycle: LifecycleResponse | null;
}

function ringPct(complete: number, total: number): number {
  if (!total) return 0;
  return Math.round((Math.min(complete, total) / total) * 100);
}

export default function LifecycleProgressStrip({ lifecycle }: LifecycleProgressStripProps) {
  if (!lifecycle) return null;

  const { state } = lifecycle;
  const currentStage = state.stage;
  const rings = [
    { key: "draft", label: "Draft", pct: ringPct(state.draft_complete, state.draft_total) },
    {
      key: "pre_screen",
      label: "Pre-screen",
      pct: ringPct(state.pre_screen_complete, state.pre_screen_total),
    },
    {
      key: "vvb_review",
      label: "VVB review",
      pct: ringPct(state.vvb_complete, state.vvb_total),
    },
    {
      key: "validated",
      label: "Validated",
      pct:
        STAGE_ORDER.indexOf(currentStage) >= STAGE_ORDER.indexOf("validated") ? 100 : 0,
    },
  ];

  return (
    <section className={styles.lifecycleStrip}>
      <div className={styles.lifecycleHeader}>
        <h2 className={styles.sectionTitle}>Lifecycle progress</h2>
        <span className={styles.lifecycleCurrent}>{STAGE_LABELS[currentStage]}</span>
      </div>
      <div className={styles.lifecycleRings}>
        {rings.map((ring) => (
          <div key={ring.key} className={styles.lifecycleRingCard}>
            <Progress type="circle" percent={ring.pct} size={72} />
            <span>{ring.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
