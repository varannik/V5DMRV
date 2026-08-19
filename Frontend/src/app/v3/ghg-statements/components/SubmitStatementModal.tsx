"use client";

import React, { useState } from "react";
import { Alert, Button, Input, Modal, Space, message } from "antd";
import { generateAndSubmitGhg, generateGhgReport } from "@/app/services/api/parityAPI";
import type { GhgStatementRecord } from "../types";

interface SubmitStatementModalProps {
  open: boolean;
  statement: GhgStatementRecord | null;
  isometricProjectId: string;
  onClose: () => void;
  onSubmit: (statementId: string, reportUrl: string) => Promise<void>;
  onSubmitted: () => void;
}

export default function SubmitStatementModal({
  open,
  statement,
  isometricProjectId,
  onClose,
  onSubmit,
  onSubmitted,
}: SubmitStatementModalProps) {
  const [reportUrl, setReportUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [oneClickSubmitting, setOneClickSubmitting] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();

  const reset = () => {
    setReportUrl("");
    setSubmitting(false);
    setGenerating(false);
    setOneClickSubmitting(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleGenerate = async () => {
    if (!statement) return;
    setGenerating(true);
    try {
      const res = await generateGhgReport(statement.id);
      if (res?.report?.url) {
        setReportUrl(res.report.url);
        messageApi.success("Report generated — URL auto-filled");
      } else {
        messageApi.warning("Generated, but no URL returned");
      }
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Could not generate report");
    } finally {
      setGenerating(false);
    }
  };

  const handleOneClick = async () => {
    if (!statement) return;
    setOneClickSubmitting(true);
    try {
      const res = await generateAndSubmitGhg(statement.id, { projectId: isometricProjectId });
      messageApi.success("Report generated and statement submitted for verification");
      reset();
      onSubmitted();
      if (res?.report?.url) {
        messageApi.info(`Public report URL: ${res.report.url}`, 6);
      }
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setOneClickSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (!statement) return;
    if (!reportUrl.trim()) {
      messageApi.warning("Report URL is required by Isometric");
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(statement.id, reportUrl.trim());
      messageApi.success("Statement submitted for verification");
      reset();
      onSubmitted();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed to submit statement");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {contextHolder}
      <Modal
        title="Submit GHG statement"
        open={open}
        onCancel={handleClose}
        footer={[
          <Button key="cancel" onClick={handleClose}>
            Cancel
          </Button>,
          <Button
            key="oneclick"
            loading={oneClickSubmitting}
            onClick={handleOneClick}
          >
            Generate & submit
          </Button>,
          <Button key="submit" type="primary" loading={submitting} onClick={handleSubmit}>
            Submit
          </Button>,
        ]}
      >
        <Alert
          type="info"
          showIcon
          message="Isometric requires a public report URL when submitting."
          style={{ marginBottom: 16 }}
        />
        <Space direction="vertical" style={{ width: "100%" }} size="middle">
          <div>
            <div style={{ marginBottom: 8, fontWeight: 600 }}>Report URL</div>
            <Space.Compact style={{ width: "100%" }}>
              <Input
                value={reportUrl}
                onChange={(e) => setReportUrl(e.target.value)}
                placeholder="https://..."
              />
              <Button loading={generating} onClick={handleGenerate}>
                Auto-generate
              </Button>
            </Space.Compact>
          </div>
        </Space>
      </Modal>
    </>
  );
}
