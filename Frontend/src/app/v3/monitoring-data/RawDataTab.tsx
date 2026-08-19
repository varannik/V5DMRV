"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Spin } from "antd";
import { PlusOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import type { PreflightRun } from "@/app/services/api/preflightAPI";
import type { MonitoringBatch } from "@/app/services/api/monitoringBatchAPI";
import V3StatusBadge from "../components/V3StatusBadge";
import BatchPipeline from "./components/BatchPipeline";
import UploadStage from "./components/UploadStage";
import MappingStage from "./components/MappingStage";
import ValidationStage from "./components/ValidationStage";
import AggregateReviewStage from "./components/AggregateReviewStage";
import ApplyStage from "./components/ApplyStage";
import useMonitoringBatches from "./hooks/useMonitoringBatches";
import {
  buildPipelineNodes,
  isStageReachable,
  stageFromStatus,
  type PipelineStage,
} from "./stages";
import styles from "./monitoringData.module.css";

const STATUS_LABELS: Record<string, { label: string; variant: "draft" | "verified" | "submitted" | "missing" | "default" }> = {
  uploaded: { label: "Uploaded", variant: "draft" },
  mapped: { label: "Mapped", variant: "draft" },
  validating: { label: "Validating", variant: "default" },
  validated: { label: "Validated", variant: "verified" },
  applied: { label: "Applied", variant: "submitted" },
  failed: { label: "Failed", variant: "missing" },
};

interface RawDataTabProps {
  entryId: string;
  projectId: string | null;
  localProjectId: string | null;
  onEntryChanged: () => Promise<void>;
}

export default function RawDataTab({
  entryId,
  projectId,
  localProjectId,
  onEntryChanged,
}: RawDataTabProps) {
  const {
    batches,
    active,
    activeId,
    setActiveId,
    loading,
    error,
    refresh,
    patchBatch,
    reloadBatch,
  } = useMonitoringBatches({ localProjectId, entryId });

  const [stage, setStage] = useState<PipelineStage>("upload");
  const [startingNew, setStartingNew] = useState(false);
  const [dqRun, setDqRun] = useState<PreflightRun | null>(null);
  const [aggregateCount, setAggregateCount] = useState<number | null>(null);

  // Follow the batch's own progress whenever a different batch becomes active.
  useEffect(() => {
    if (!active) {
      setStage("upload");
      setDqRun(null);
      return;
    }
    setStage(stageFromStatus(active.status));
    setDqRun(null);
    setAggregateCount(null);
  }, [activeId, active?.status]);

  const nodes = useMemo(
    () =>
      buildPipelineNodes({
        batch: startingNew ? null : active,
        activeStage: stage,
        violationCount: dqRun?.totalViolations ?? null,
        aggregateCount,
        datapointCount: active?.appliedInputCount ?? null,
        dqRunning: ["queued", "running", "preparing", "uploading", "seeding"].includes(
          String(dqRun?.status || "").toLowerCase(),
        ),
        gatePassed: dqRun?.gatePassed ?? null,
      }),
    [active, stage, dqRun, aggregateCount, startingNew],
  );

  if (!localProjectId) {
    return (
      <Alert
        type="info"
        showIcon
        message="A linked MinRV project is required to upload raw monitoring data."
      />
    );
  }

  if (loading && batches.length === 0) {
    return (
      <div className={styles.wrap}>
        <Spin />
      </div>
    );
  }

  const showUpload = startingNew || !active;

  const handleUploaded = async (batch: MonitoringBatch) => {
    patchBatch(batch);
    setStartingNew(false);
    setStage("upload");
  };

  const handleSelectStage = (next: PipelineStage) => {
    if (startingNew) return;
    if (!isStageReachable(next, active)) return;
    setStage(next);
  };

  return (
    <div className={styles.wrap}>
      {error ? <Alert type="error" showIcon message={error} /> : null}

      {batches.length === 0 && !startingNew ? null : (
        <BatchPipeline nodes={nodes} onSelect={handleSelectStage} />
      )}

      {batches.length > 1 || (batches.length === 1 && startingNew) ? (
        <div className={styles.panel}>
          <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
            <div>
              <h3 className={styles.panelTitle}>Uploads for this entry</h3>
              <p className={styles.panelHint}>
                The most recent upload feeds the entry. Older ones stay for audit.
              </p>
            </div>
          </div>
          <div className={styles.batchList}>
            {batches.map((b) => {
              const status = STATUS_LABELS[b.status] || STATUS_LABELS.uploaded;
              return (
                <button
                  key={b.id}
                  type="button"
                  className={`${styles.batchItem} ${
                    b.id === activeId && !startingNew ? styles.batchItemActive : ""
                  }`}
                  onClick={() => {
                    setStartingNew(false);
                    setActiveId(b.id);
                  }}
                >
                  <div className={styles.batchItemBody}>
                    <div className={styles.batchItemName}>{b.filename || "upload.csv"}</div>
                    <div className={styles.batchItemMeta}>
                      {b.rowCount.toLocaleString()} rows · uploaded{" "}
                      {dayjs(b.createdAt).format("D MMM YYYY HH:mm")}
                      {b.appliedInputCount ? ` · ${b.appliedInputCount} inputs applied` : ""}
                    </div>
                  </div>
                  {b.supersededBy ? (
                    <V3StatusBadge label="Superseded" variant="default" />
                  ) : null}
                  <V3StatusBadge label={status.label} variant={status.variant} />
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {showUpload ? (
        <UploadStage
          localProjectId={localProjectId}
          isometricProjectId={projectId}
          entryId={entryId}
          batch={null}
          onUploaded={handleUploaded}
          onDeleted={() => void refresh()}
          onContinue={() => setStage("map")}
        />
      ) : null}

      {active && !showUpload ? (
        <>
          {stage === "upload" ? (
            <UploadStage
              localProjectId={localProjectId}
              isometricProjectId={projectId}
              entryId={entryId}
              batch={active}
              onUploaded={handleUploaded}
              onDeleted={() => void refresh()}
              onContinue={() => setStage("map")}
            />
          ) : null}

          {stage === "map" ? (
            <MappingStage
              localProjectId={localProjectId}
              batch={active}
              onSaved={async (batch) => {
                patchBatch(batch);
                setStage("validate");
              }}
              onBack={() => setStage("upload")}
            />
          ) : null}

          {stage === "validate" ? (
            <ValidationStage
              localProjectId={localProjectId}
              batch={active}
              onRunChange={setDqRun}
              onValidated={async () => {
                await reloadBatch(active.id);
                setStage("review");
              }}
              onBack={() => setStage("map")}
            />
          ) : null}

          {stage === "review" ? (
            <AggregateReviewStage
              localProjectId={localProjectId}
              batch={active}
              onCount={setAggregateCount}
              onContinue={() => setStage("apply")}
              onBack={() => setStage("validate")}
            />
          ) : null}

          {stage === "apply" ? (
            <ApplyStage
              localProjectId={localProjectId}
              batch={active}
              dqRun={dqRun}
              onApplied={async () => {
                await reloadBatch(active.id);
                await onEntryChanged();
              }}
              onBack={() => setStage("review")}
            />
          ) : null}
        </>
      ) : null}

      {batches.length > 0 && !startingNew ? (
        <div>
          <Button
            type="dashed"
            icon={<PlusOutlined />}
            onClick={() => {
              setStartingNew(true);
              setStage("upload");
            }}
          >
            Upload another file
          </Button>
        </div>
      ) : null}

      {startingNew ? (
        <div>
          <Button type="text" onClick={() => setStartingNew(false)}>
            Cancel new upload
          </Button>
        </div>
      ) : null}
    </div>
  );
}
