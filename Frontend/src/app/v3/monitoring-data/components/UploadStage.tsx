"use client";

import React, { useState } from "react";
import { Alert, Button, Radio, Spin, Upload, message } from "antd";
import {
  CloudUploadOutlined,
  DeleteOutlined,
  FileTextOutlined,
  InboxOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import type { MonitoringBatch, PeriodPolicy } from "@/app/services/api/monitoringBatchAPI";
import {
  deleteMonitoringBatch,
  setBatchPeriodPolicy,
  uploadMonitoringBatch,
} from "@/app/services/api/monitoringBatchAPI";
import PeriodFitBar, { computePeriodFit } from "./PeriodFitBar";
import styles from "../monitoringData.module.css";

const ACCEPT = ".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MAX_BYTES = 50 * 1024 * 1024;

function formatBytes(bytes: number | null | undefined) {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface UploadStageProps {
  localProjectId: string;
  isometricProjectId: string | null;
  entryId: string;
  batch: MonitoringBatch | null;
  onUploaded: (batch: MonitoringBatch) => void;
  onDeleted: () => void;
  onContinue: () => void;
}

export default function UploadStage({
  localProjectId,
  isometricProjectId,
  entryId,
  batch,
  onUploaded,
  onDeleted,
  onContinue,
}: UploadStageProps) {
  const [messageApi, contextHolder] = message.useMessage();
  const [uploading, setUploading] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policy, setPolicy] = useState<PeriodPolicy>(batch?.periodPolicy || "exclude");

  const handleUpload = async (file: File) => {
    if (file.size > MAX_BYTES) {
      messageApi.error(`File is larger than ${formatBytes(MAX_BYTES)}`);
      return false;
    }
    setUploading(true);
    try {
      const res = await uploadMonitoringBatch(localProjectId, entryId, file, {
        isometricProjectId,
      });
      const data = res?.data;
      if (!data?.batch) throw new Error("Upload returned no batch");
      if (data.truncated) {
        messageApi.warning(
          `File was large — only the first ${data.batch.rowCount.toLocaleString()} rows were kept.`,
        );
      } else {
        messageApi.success(
          `Parsed ${data.batch.rowCount.toLocaleString()} rows across ${data.batch.columnCount} columns`,
        );
      }
      setPolicy(data.batch.periodPolicy || "exclude");
      onUploaded(data.batch);
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
    return false;
  };

  const handleDelete = async () => {
    if (!batch) return;
    try {
      await deleteMonitoringBatch(localProjectId, batch.id);
      messageApi.success("Upload discarded");
      onDeleted();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Could not discard the upload");
    }
  };

  const handlePolicyChange = async (next: PeriodPolicy) => {
    if (!batch) return;
    setPolicy(next);
    setSavingPolicy(true);
    try {
      const res = await setBatchPeriodPolicy(localProjectId, batch.id, next);
      if (res?.data) onUploaded(res.data);
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Could not save the choice");
    } finally {
      setSavingPolicy(false);
    }
  };

  if (!batch) {
    return (
      <div className={styles.panel}>
        {contextHolder}
        <div className={styles.panelHeader}>
          <div>
            <h3 className={styles.panelTitle}>Upload raw readings</h3>
            <p className={styles.panelHint}>
              Drop the sensor export, lab sheet or log covering this GHG entry period. Keep one
              timestamp column and one column per measured parameter — MinRV computes the period
              totals after the data quality check.
            </p>
          </div>
        </div>

        <Spin spinning={uploading} tip="Parsing file…">
          <div className={styles.dropzone}>
            <Upload.Dragger
              accept={ACCEPT}
              showUploadList={false}
              multiple={false}
              disabled={uploading}
              beforeUpload={(file) => {
                void handleUpload(file as unknown as File);
                return false;
              }}
            >
              <div className={styles.dropzoneInner}>
                <InboxOutlined className={styles.dropzoneIcon} />
                <p className={styles.dropzoneTitle}>Drop a CSV or Excel file here</p>
                <p className={styles.dropzoneHint}>
                  or click to browse · up to {formatBytes(MAX_BYTES)}
                </p>
              </div>
            </Upload.Dragger>
          </div>
        </Spin>
      </div>
    );
  }

  const fit = computePeriodFit({
    periodStart: batch.periodStart,
    periodEnd: batch.periodEnd,
    dataStart: batch.dataStart,
    dataEnd: batch.dataEnd,
  });
  const hasOutside = fit.valid && (fit.startsBefore || fit.endsAfter);
  const numericColumns = batch.columnProfile.filter((c) => c.type === "numeric").length;

  return (
    <div className={styles.panel}>
      {contextHolder}
      <div className={styles.panelHeader}>
        <div>
          <h3 className={styles.panelTitle}>Uploaded file</h3>
          <p className={styles.panelHint}>
            Check the shape and coverage before mapping columns to component inputs.
          </p>
        </div>
        <Upload
          accept={ACCEPT}
          showUploadList={false}
          beforeUpload={(file) => {
            void handleUpload(file as unknown as File);
            return false;
          }}
        >
          <Button icon={<CloudUploadOutlined />} loading={uploading}>
            Replace file
          </Button>
        </Upload>
      </div>

      <div className={styles.fileCard}>
        <span className={styles.fileIcon}>
          <FileTextOutlined />
        </span>
        <div className={styles.fileBody}>
          <p className={styles.fileName}>{batch.filename || "upload.csv"}</p>
          <div className={styles.fileMetaRow}>
            <span className={styles.fileMetaItem}>
              Rows
              <span className={styles.fileMetaValue}>{batch.rowCount.toLocaleString()}</span>
            </span>
            <span className={styles.fileMetaItem}>
              Columns
              <span className={styles.fileMetaValue}>{batch.columnCount}</span>
            </span>
            <span className={styles.fileMetaItem}>
              Numeric
              <span className={styles.fileMetaValue}>{numericColumns}</span>
            </span>
            <span className={styles.fileMetaItem}>
              Size
              <span className={styles.fileMetaValue}>{formatBytes(batch.byteSize)}</span>
            </span>
            <span className={styles.fileMetaItem}>
              Timestamp column
              <span className={styles.fileMetaValue}>
                {batch.timestampColumn || "not detected"}
              </span>
            </span>
            {batch.dataStart && batch.dataEnd ? (
              <span className={styles.fileMetaItem}>
                Range
                <span className={styles.fileMetaValue}>
                  {dayjs(batch.dataStart).format("D MMM")} –{" "}
                  {dayjs(batch.dataEnd).format("D MMM YYYY")}
                </span>
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {!batch.timestampColumn ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginTop: 16 }}
          message="No timestamp column detected"
          description="Time-based rules (sum over the period, rate integration, gap checks) need timestamps. Add a column named timestamp, datetime or measured_at and upload again."
        />
      ) : null}

      <PeriodFitBar
        periodStart={batch.periodStart}
        periodEnd={batch.periodEnd}
        dataStart={batch.dataStart}
        dataEnd={batch.dataEnd}
      />

      {hasOutside ? (
        <div style={{ marginTop: 16 }}>
          <p className={styles.sectionLabel}>Readings outside the entry period</p>
          <Radio.Group
            value={policy}
            onChange={(e) => void handlePolicyChange(e.target.value as PeriodPolicy)}
            disabled={savingPolicy}
            optionType="button"
            buttonStyle="solid"
            size="small"
          >
            <Radio.Button value="exclude">Exclude them</Radio.Button>
            <Radio.Button value="include">Include them</Radio.Button>
            <Radio.Button value="clamp">Clamp to period edges</Radio.Button>
          </Radio.Group>
          <p className={styles.panelHint} style={{ marginTop: 8 }}>
            {policy === "exclude"
              ? "Only readings inside the period feed the totals. This is the safe default for registry reporting."
              : policy === "include"
                ? "Every reading feeds the totals, even those outside the period. The data quality check will flag this."
                : "Readings outside the period are pulled to the nearest period edge, keeping their values."}
          </p>
        </div>
      ) : null}

      <div className={styles.stageActions}>
        <Button danger type="text" icon={<DeleteOutlined />} onClick={() => void handleDelete()}>
          Discard
        </Button>
        <span className={styles.stageActionsSpacer} />
        <Button type="primary" onClick={onContinue}>
          Map columns
        </Button>
      </div>
    </div>
  );
}
