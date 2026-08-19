"use client";

import React, { useState } from "react";
import { Alert, Button, Spin } from "antd";
import { ReloadOutlined, SafetyCertificateOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import type { MonitoringBatch } from "@/app/services/api/monitoringBatchAPI";
import type { PreflightRun, PreflightViolation } from "@/app/services/api/preflightAPI";
import DqResultPanel from "./DqResultPanel";
import ViolationRowsDrawer from "./ViolationRowsDrawer";
import useBatchDqRun from "../hooks/useBatchDqRun";
import styles from "../monitoringData.module.css";

interface ValidationStageProps {
  localProjectId: string;
  batch: MonitoringBatch;
  onRunChange: (run: PreflightRun | null) => void;
  onValidated: () => Promise<void>;
  onBack: () => void;
}

export default function ValidationStage({
  localProjectId,
  batch,
  onRunChange,
  onValidated,
  onBack,
}: ValidationStageProps) {
  const { run, loading, starting, error, start, inFlight } = useBatchDqRun({
    localProjectId,
    batchId: batch.id,
    initialRunId: batch.dqRunId,
    onRunChange,
  });
  const [drilling, setDrilling] = useState<PreflightViolation | null>(null);

  const handleRun = async () => {
    const done = await start("auto");
    if (done?.gatePassed) {
      await onValidated();
    }
  };

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h3 className={styles.panelTitle}>Data quality check</h3>
          <p className={styles.panelHint}>
            Every mapped reading is checked before it can become a datapoint. Critical and high
            findings block the entry; medium and low are warnings you can accept.
          </p>
        </div>
        {run && !inFlight ? (
          <Button icon={<ReloadOutlined />} loading={starting} onClick={() => void handleRun()}>
            Re-run
          </Button>
        ) : null}
      </div>

      {error ? (
        <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />
      ) : null}

      {loading ? (
        <Spin />
      ) : inFlight || starting ? (
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "24px 0" }}>
          <Spin />
          <div>
            <div className={styles.panelTitle} style={{ marginBottom: 2 }}>
              Checking {batch.readingCount?.toLocaleString() || ""} readings…
            </div>
            <p className={styles.panelHint}>
              {run?.status === "uploading"
                ? "Uploading the readings dataset to DataSentinel."
                : "You can leave this tab — the run continues and the stage resumes where it left off."}
            </p>
          </div>
        </div>
      ) : run ? (
        <>
          <DqResultPanel run={run} onViolationClick={setDrilling} />
          {run.completedAt ? (
            <p className={styles.panelHint} style={{ marginTop: 12 }}>
              Checked {dayjs(run.completedAt).format("D MMM YYYY HH:mm")}
            </p>
          ) : null}
        </>
      ) : (
        <div style={{ padding: "8px 0 4px" }}>
          <p className={styles.panelHint} style={{ marginBottom: 14 }}>
            {batch.readingCount?.toLocaleString() || 0} readings across{" "}
            {batch.mappingRules.length} mapped column
            {batch.mappingRules.length === 1 ? "" : "s"} are ready to check.
          </p>
          <Button
            type="primary"
            icon={<SafetyCertificateOutlined />}
            loading={starting}
            onClick={() => void handleRun()}
          >
            Run data quality check
          </Button>
        </div>
      )}

      <div className={styles.stageActions}>
        <Button onClick={onBack}>Back to mapping</Button>
        <span className={styles.stageActionsSpacer} />
        {run && !inFlight ? (
          <Button type="primary" onClick={() => void onValidated()}>
            {run.gatePassed ? "Review totals" : "Review totals anyway"}
          </Button>
        ) : null}
      </div>

      <ViolationRowsDrawer
        open={Boolean(drilling)}
        localProjectId={localProjectId}
        batchId={batch.id}
        violation={drilling}
        onClose={() => setDrilling(null)}
      />
    </div>
  );
}
