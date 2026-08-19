"use client";

import React, { useEffect, useState } from "react";
import { Alert, Button, Input, Modal, Spin, Tooltip, message } from "antd";
import { CheckCircleOutlined, LinkOutlined, WarningOutlined } from "@ant-design/icons";
import type {
  AggregatePreview,
  ApplyResult,
  MonitoringBatch,
} from "@/app/services/api/monitoringBatchAPI";
import {
  applyBatch,
  getBatchAggregates,
  getBatchDqRun,
  syncBatchEvidence,
} from "@/app/services/api/monitoringBatchAPI";
import type { PreflightRun } from "@/app/services/api/preflightAPI";
import styles from "../monitoringData.module.css";

interface ApplyStageProps {
  localProjectId: string;
  batch: MonitoringBatch;
  dqRun: PreflightRun | null;
  onApplied: () => Promise<void>;
  onBack: () => void;
}

export default function ApplyStage({
  localProjectId,
  batch,
  dqRun,
  onApplied,
  onBack,
}: ApplyStageProps) {
  const [messageApi, contextHolder] = message.useMessage();
  const [preview, setPreview] = useState<AggregatePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  // Landing straight on this stage (e.g. reopening a validated batch) leaves the
  // parent without a run in memory, so recover it from the batch.
  const [fetchedRun, setFetchedRun] = useState<PreflightRun | null>(null);
  const [gateRejected, setGateRejected] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getBatchAggregates(localProjectId, batch.id)
      .then((res) => {
        if (!cancelled) setPreview(res?.data || null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load totals");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [localProjectId, batch.id]);

  useEffect(() => {
    if (dqRun || !batch.dqRunId) return;
    let cancelled = false;
    getBatchDqRun(localProjectId, batch.id, batch.dqRunId)
      .then((res) => {
        if (!cancelled) setFetchedRun(res?.data || null);
      })
      .catch(() => {
        /* the backend re-checks the gate on apply either way */
      });
    return () => {
      cancelled = true;
    };
  }, [dqRun, localProjectId, batch.id, batch.dqRunId]);

  const effectiveRun = dqRun || fetchedRun;
  const gateBlocked = effectiveRun?.gatePassed === false || gateRejected;

  const doApply = async (reason?: string) => {
    setApplying(true);
    setError(null);
    try {
      const res = await applyBatch(localProjectId, batch.id, {
        overrideReason: reason || undefined,
      });
      const data = res?.data;
      if (!data) throw new Error("Apply returned no result");
      setResult(data);
      setOverrideOpen(false);
      if (data.componentsSynced > 0) {
        messageApi.success(
          `Created ${data.datapointsCreated} datapoint${
            data.datapointsCreated === 1 ? "" : "s"
          } and synced ${data.componentsSynced} component${
            data.componentsSynced === 1 ? "" : "s"
          }`,
        );
      } else {
        messageApi.warning("Datapoints were created but no component had a complete input set");
      }
      await onApplied();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Apply failed";
      setError(msg);
      // The server re-checks the gate, so surface the override path when it refuses.
      if (/data quality gate did not pass/i.test(msg)) setGateRejected(true);
    } finally {
      setApplying(false);
    }
  };

  const doSyncEvidence = async () => {
    setSyncing(true);
    try {
      const res = await syncBatchEvidence(localProjectId, batch.id);
      messageApi.success(
        res?.data?.sourceId
          ? "Raw file attached to Isometric as an evidence source"
          : "Evidence sync finished",
      );
      await onApplied();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Evidence sync failed");
    } finally {
      setSyncing(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.panel}>
        <Spin />
      </div>
    );
  }

  const readiness = preview?.componentReadiness || [];
  const readyCount = (preview?.results || []).filter((r) => r.status === "ready").length;

  return (
    <div className={styles.panel}>
      {contextHolder}
      <div className={styles.panelHeader}>
        <div>
          <h3 className={styles.panelTitle}>Apply to the GHG entry</h3>
          <p className={styles.panelHint}>
            Each computed total becomes an Isometric datapoint. A component only syncs once every
            one of its inputs has a datapoint, because Certify overwrites the whole input set.
          </p>
        </div>
        <Tooltip
          title={
            batch.isometricSourceId
              ? "The raw file is already attached as an evidence source"
              : "Upload the raw file to Isometric and attach it to every derived datapoint"
          }
        >
          <Button
            icon={<LinkOutlined />}
            loading={syncing}
            disabled={Boolean(batch.isometricSourceId)}
            onClick={() => void doSyncEvidence()}
          >
            {batch.isometricSourceId ? "Evidence attached" : "Attach raw file as evidence"}
          </Button>
        </Tooltip>
      </div>

      {error ? (
        <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />
      ) : null}

      {gateBlocked && !result ? (
        <Alert
          type="error"
          showIcon
          icon={<WarningOutlined />}
          style={{ marginBottom: 16 }}
          message="The data quality gate did not pass"
          description={`${effectiveRun?.criticalViolationCount ?? 0} critical and ${
            effectiveRun?.highViolationCount ?? 0
          } high findings block this batch. Fix the data and re-run the check, or override with a recorded reason that verifiers will see.`}
        />
      ) : null}

      <p className={styles.sectionLabel}>Component readiness</p>
      <div className={styles.applyGrid}>
        {readiness.map((c) => {
          const complete = c.required > 0 && c.filled >= c.required;
          const pct = c.required > 0 ? Math.round((c.filled / c.required) * 100) : 0;
          return (
            <div
              key={c.componentId}
              className={`${styles.applyCard} ${complete ? styles.applyCardComplete : ""}`}
            >
              <div className={styles.applyCardName}>{c.componentName}</div>
              <div className={styles.applyCardCounts}>
                {complete ? (
                  <>
                    <CheckCircleOutlined style={{ color: "#15803d" }} /> {c.filled}/{c.required}{" "}
                    inputs · will sync
                  </>
                ) : (
                  <>
                    {c.filled}/{c.required} inputs · {c.derived} from raw data
                  </>
                )}
              </div>
              <div className={styles.applyCardBar}>
                <div className={styles.applyCardBarFill} style={{ width: `${pct}%` }} />
              </div>
              {!complete && c.missingInputs.length ? (
                <div className={styles.mapColStats} style={{ marginTop: 6 }}>
                  Still empty: {c.missingInputs.join(", ")}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {result ? (
        <Alert
          type={result.errors.length ? "warning" : "success"}
          showIcon
          style={{ marginBottom: 16 }}
          message="Applied to the entry"
          description={
            <div>
              <div>
                {result.datapointsCreated} datapoint
                {result.datapointsCreated === 1 ? "" : "s"} created
                {result.datapointsReused
                  ? `, ${result.datapointsReused} reused from a previous apply`
                  : ""}{" "}
                · {result.componentsSynced} component
                {result.componentsSynced === 1 ? "" : "s"} synced
              </div>
              {result.incompleteComponents.length ? (
                <div style={{ marginTop: 6 }}>
                  Still incomplete:{" "}
                  {result.incompleteComponents
                    .map((c) => `${c.componentName} (${c.filled}/${c.required})`)
                    .join(", ")}
                </div>
              ) : null}
              {result.errors.length ? (
                <div style={{ marginTop: 6 }}>
                  Errors: {result.errors.map((e) => `${e.inputKey}: ${e.message}`).join("; ")}
                </div>
              ) : null}
            </div>
          }
        />
      ) : null}

      <div className={styles.stageActions}>
        <Button onClick={onBack}>Back to review</Button>
        <span className={styles.stageActionsSpacer} />
        {gateBlocked ? (
          <Button danger loading={applying} onClick={() => setOverrideOpen(true)}>
            Override and apply
          </Button>
        ) : (
          <Button
            type="primary"
            loading={applying}
            disabled={readyCount === 0}
            onClick={() => void doApply()}
          >
            {result ? "Re-apply" : `Apply ${readyCount} input${readyCount === 1 ? "" : "s"}`}
          </Button>
        )}
      </div>

      <Modal
        title="Override the data quality gate"
        open={overrideOpen}
        onCancel={() => setOverrideOpen(false)}
        onOk={() => void doApply(overrideReason)}
        okText="Record reason and apply"
        okButtonProps={{ danger: true, disabled: overrideReason.trim().length < 10 }}
        confirmLoading={applying}
      >
        <p className={styles.panelHint} style={{ marginBottom: 10 }}>
          This reason is stored against every input this batch fills and is surfaced in
          Submissions, so a verifier can see why the findings were accepted. Be specific.
        </p>
        <Input.TextArea
          rows={4}
          maxLength={1000}
          showCount
          placeholder="e.g. The 12 out-of-period readings are the commissioning run and are excluded from the totals; the flow meter was recalibrated on 8 Jan, certificate attached as evidence."
          value={overrideReason}
          onChange={(e) => setOverrideReason(e.target.value)}
        />
      </Modal>
    </div>
  );
}
