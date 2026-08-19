"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Upload,
  message,
} from "antd";
import { UploadOutlined } from "@ant-design/icons";
import {
  createPuroBatch,
  createPuroExpectedFieldValue,
  listPuroBatchItems,
  listPuroEvidenceRequests,
  listPuroExpectedFields,
  updatePuroEvidenceRequest,
  uploadPuroEvidence,
} from "@/app/services/api/puroAPI";
import { PuroPeriodSwitcher, usePuroPeriod } from "./PuroPeriodContext";
import styles from "@/app/projects/projects.module.css";

const STATUS_COLOR: Record<string, string> = {
  PENDING: "orange",
  READY_FOR_REVIEW: "green",
  SKIPPED: "default",
};

export default function PuroEvidencePage({ facilityId }: { facilityId: string }) {
  const { periodId, setPeriodId, periods, loading: periodsLoading, refresh } =
    usePuroPeriod(facilityId);
  const [requests, setRequests] = useState<Record<string, unknown>[]>([]);
  const [fields, setFields] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();
  const [skipOpen, setSkipOpen] = useState<string | null>(null);
  const [skipReason, setSkipReason] = useState("");
  const [valueModal, setValueModal] = useState<Record<string, unknown> | null>(null);
  const [batchItems, setBatchItems] = useState<Record<string, unknown>[]>([]);
  const [valueForm] = Form.useForm();

  const load = useCallback(async () => {
    if (!periodId) {
      setRequests([]);
      return;
    }
    setLoading(true);
    try {
      const [er, ef] = await Promise.all([
        listPuroEvidenceRequests({ monitoringPeriodId: periodId }),
        listPuroExpectedFields({ monitoringPeriodId: periodId }),
      ]);
      setRequests(er.list || []);
      setFields(ef.list || []);
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed to load evidence");
    } finally {
      setLoading(false);
    }
  }, [periodId, messageApi]);

  useEffect(() => {
    void load();
  }, [load]);

  const markReady = async (id: string) => {
    try {
      await updatePuroEvidenceRequest(id, { status: "READY_FOR_REVIEW" });
      messageApi.success("Marked READY_FOR_REVIEW");
      await load();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Update failed");
    }
  };

  const markSkipped = async () => {
    if (!skipOpen) return;
    if (!skipReason.trim()) {
      messageApi.warning("Reason is required when skipping");
      return;
    }
    try {
      await updatePuroEvidenceRequest(skipOpen, {
        status: "SKIPPED",
        reasonSkipped: skipReason.trim(),
      });
      messageApi.success("Marked SKIPPED");
      setSkipOpen(null);
      setSkipReason("");
      await load();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Update failed");
    }
  };

  const openValues = async (row: Record<string, unknown>) => {
    setValueModal(row);
    valueForm.resetFields();
    if (String(row.type || "").toUpperCase() === "BATCH") {
      try {
        const items = await listPuroBatchItems(String(row.id));
        setBatchItems(items.list || []);
      } catch {
        setBatchItems([]);
      }
    } else {
      setBatchItems([]);
    }
  };

  const submitValue = async () => {
    if (!valueModal?.id) return;
    const values = await valueForm.validateFields();
    try {
      await createPuroExpectedFieldValue(String(valueModal.id), {
        expectedFieldId: values.expectedFieldId,
        value: values.value,
        batchItemId: values.batchItemId,
      });
      messageApi.success("Field value submitted");
      setValueModal(null);
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Value failed");
    }
  };

  return (
    <div className={styles.page}>
      {contextHolder}
      <h2 style={{ marginBottom: 4 }}>Evidence</h2>
      <p style={{ color: "#666", marginTop: 0 }}>
        Upload files and field values for Puro evidence requests. Status chips reflect MyPuro.
      </p>

      <Card style={{ borderRadius: 16 }}>
        <PuroPeriodSwitcher
          facilityId={facilityId}
          periodId={periodId}
          periods={periods}
          loading={periodsLoading}
          onChange={setPeriodId}
          onRefresh={refresh}
        />
        {!periodId && (
          <Alert type="warning" showIcon message="Select a monitoring period" />
        )}
        <div style={{ marginBottom: 12 }}>
          <Space>
            <Button onClick={() => void load()} loading={loading}>
              Refresh
            </Button>
            <Button
              disabled={!periodId}
              onClick={async () => {
                if (!periodId) return;
                try {
                  await createPuroBatch(periodId);
                  messageApi.success("Batch created on period");
                } catch (err) {
                  messageApi.error(err instanceof Error ? err.message : "Batch failed");
                }
              }}
            >
              Create batch
            </Button>
          </Space>
        </div>

        <Table
          rowKey={(r) => String(r.id)}
          loading={loading}
          dataSource={requests}
          pagination={false}
          columns={[
            {
              title: "Request",
              dataIndex: "label",
              render: (_: unknown, r) => String(r.label || r.name || r.id),
            },
            {
              title: "Type",
              dataIndex: "type",
              width: 100,
            },
            {
              title: "Status",
              dataIndex: "status",
              width: 160,
              render: (s: string) => (
                <Tag color={STATUS_COLOR[String(s || "").toUpperCase()] || "blue"}>
                  {String(s || "—")}
                </Tag>
              ),
            },
            {
              title: "Actions",
              render: (_: unknown, r) => (
                <Space wrap>
                  <Upload
                    showUploadList={false}
                    beforeUpload={async (file) => {
                      try {
                        const res = await uploadPuroEvidence(String(r.id), file as File);
                        const errors =
                          (res as { data?: { validationErrors?: unknown } })?.data
                            ?.validationErrors ||
                          (res as { validationErrors?: unknown })?.validationErrors;
                        if (errors) {
                          messageApi.warning(`Uploaded with validation errors: ${JSON.stringify(errors)}`);
                        } else {
                          messageApi.success("Evidence uploaded");
                        }
                        await load();
                      } catch (err) {
                        messageApi.error(err instanceof Error ? err.message : "Upload failed");
                      }
                      return false;
                    }}
                  >
                    <Button size="small" icon={<UploadOutlined />}>
                      Upload
                    </Button>
                  </Upload>
                  <Button size="small" onClick={() => void openValues(r)}>
                    Values
                  </Button>
                  <Button size="small" type="primary" onClick={() => void markReady(String(r.id))}>
                    Ready
                  </Button>
                  <Button size="small" onClick={() => setSkipOpen(String(r.id))}>
                    Skip
                  </Button>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        title="Skip evidence request"
        open={Boolean(skipOpen)}
        onCancel={() => setSkipOpen(null)}
        onOk={() => void markSkipped()}
      >
        <Input.TextArea
          rows={3}
          placeholder="reasonSkipped (required)"
          value={skipReason}
          onChange={(e) => setSkipReason(e.target.value)}
        />
      </Modal>

      <Modal
        title="Submit field value"
        open={Boolean(valueModal)}
        onCancel={() => setValueModal(null)}
        onOk={() => void submitValue()}
      >
        <Form form={valueForm} layout="vertical">
          <Form.Item name="expectedFieldId" label="Expected field" rules={[{ required: true }]}>
            <Select
              options={fields.map((f) => ({
                value: String(f.id),
                label: String(f.label || f.name || f.id),
              }))}
            />
          </Form.Item>
          {String(valueModal?.type || "").toUpperCase() === "BATCH" && (
            <Form.Item name="batchItemId" label="Batch item" rules={[{ required: true }]}>
              <Select
                options={batchItems.map((b) => ({
                  value: String(b.id),
                  label: String(b.label || b.id),
                }))}
              />
            </Form.Item>
          )}
          <Form.Item name="value" label="Value" rules={[{ required: true }]}>
            <InputNumber style={{ width: "100%" }} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
