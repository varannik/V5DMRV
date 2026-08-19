"use client";

import React, { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Select,
  Steps,
  Typography,
  message,
} from "antd";
import {
  createPuroDocumentInstance,
  createPuroEvidenceRequest,
  createPuroExpectedField,
  ensurePuroPeriodSetup,
  listPuroDocuments,
  listPuroFrameworks,
  listPuroModelTemplates,
} from "@/app/services/api/puroAPI";
import { PuroPeriodSwitcher, usePuroPeriod } from "./PuroPeriodContext";
import styles from "@/app/projects/projects.module.css";

const { Title, Text } = Typography;

const STEPS = [
  "Period",
  "Frameworks & models",
  "Documents",
  "Fields",
  "Evidence plan",
];

export default function PuroSetupPage({ facilityId }: { facilityId: string }) {
  const { periodId, setPeriodId, periods, loading, refresh } = usePuroPeriod(facilityId);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();
  const [fieldForm] = Form.useForm();
  const [docForm] = Form.useForm();
  const [erForm] = Form.useForm();
  const [docs, setDocs] = useState<Record<string, unknown>[]>([]);
  const [methodologyCode, setMethodologyCode] = useState("GSC2024");

  const runEnsureSetup = async () => {
    if (!periodId) return;
    setBusy(true);
    try {
      await ensurePuroPeriodSetup(periodId, methodologyCode);
      messageApi.success("Frameworks and models applied from methodology matrix");
      setStep(2);
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Setup failed");
    } finally {
      setBusy(false);
    }
  };

  const loadDocs = async () => {
    try {
      const res = await listPuroDocuments();
      setDocs(res.list || []);
    } catch {
      setDocs([]);
    }
  };

  const createDocInstance = async () => {
    if (!periodId) return;
    const values = await docForm.validateFields();
    setBusy(true);
    try {
      await createPuroDocumentInstance({
        monitoringPeriodId: periodId,
        documentId: values.documentId,
      });
      messageApi.success("Document instance created");
      docForm.resetFields();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const createField = async () => {
    if (!periodId) return;
    const values = await fieldForm.validateFields();
    setBusy(true);
    try {
      await createPuroExpectedField({
        monitoringPeriodId: periodId,
        label: values.label,
        type: values.type,
        ...values,
      });
      messageApi.success("Expected field created");
      fieldForm.resetFields();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const createEvidencePlan = async () => {
    if (!periodId) return;
    const values = await erForm.validateFields();
    setBusy(true);
    try {
      await createPuroEvidenceRequest({
        monitoringPeriodId: periodId,
        type: values.type || "STANDARD",
        label: values.label,
        documentInstanceId: values.documentInstanceId,
      });
      messageApi.success("Evidence request created");
      erForm.resetFields();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      {contextHolder}
      <Title level={3}>Period setup</Title>
      <Text type="secondary">
        Configure frameworks, documents, fields, and evidence requests for this monitoring period.
        Writes go to MyPuro production.
      </Text>

      <Card style={{ marginTop: 20, borderRadius: 16 }}>
        <PuroPeriodSwitcher
          facilityId={facilityId}
          periodId={periodId}
          periods={periods}
          loading={loading}
          onChange={setPeriodId}
          onRefresh={refresh}
        />
        {!periodId && (
          <Alert type="warning" showIcon message="Select or create a monitoring period first" />
        )}
        <Steps
          current={step}
          onChange={setStep}
          items={STEPS.map((title) => ({ title }))}
          style={{ marginTop: 20, marginBottom: 24 }}
          size="small"
        />

        {step === 0 && (
          <Alert
            type="info"
            showIcon
            message="Use Duplicate period when repeating a prior audit window, or create a new period above."
          />
        )}

        {step === 1 && (
          <div>
            <Form layout="vertical" style={{ maxWidth: 360 }}>
              <Form.Item label="Methodology code">
                <Select
                  value={methodologyCode}
                  onChange={setMethodologyCode}
                  options={[
                    { value: "GSC2024", label: "GSC2024 (Geologically Stored Carbon)" },
                    { value: "C03202501", label: "Biochar 2025" },
                    { value: "C03000000", label: "Biochar 2022" },
                    { value: "C06000000", label: "Terrestrial Storage of Biomass" },
                    { value: "C09000000", label: "Carbonated materials" },
                    { value: "M03202501", label: "Microalgae" },
                  ]}
                />
              </Form.Item>
            </Form>
            <Button
              type="primary"
              disabled={!periodId}
              loading={busy}
              onClick={() => void runEnsureSetup()}
            >
              Apply Facility / Output / PA + LCA & CORC
            </Button>
            <div style={{ marginTop: 12 }}>
              <Button
                size="small"
                onClick={async () => {
                  await listPuroFrameworks();
                  await listPuroModelTemplates();
                  messageApi.info("Catalogs fetched (see network)");
                }}
              >
                Refresh catalogs
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <Button onClick={() => void loadDocs()} style={{ marginBottom: 12 }}>
              Load document catalog
            </Button>
            <Form form={docForm} layout="vertical" style={{ maxWidth: 420 }}>
              <Form.Item name="documentId" label="Document" rules={[{ required: true }]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={docs.map((d) => ({
                    value: String(d.id),
                    label: String(d.label || d.name || d.id),
                  }))}
                />
              </Form.Item>
              <Button type="primary" loading={busy} onClick={() => void createDocInstance()}>
                Create document instance
              </Button>
            </Form>
          </div>
        )}

        {step === 3 && (
          <Form form={fieldForm} layout="vertical" style={{ maxWidth: 420 }}>
            <Form.Item name="label" label="Field label" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="type" label="Type" initialValue="NUMERIC" rules={[{ required: true }]}>
              <Select
                options={["NUMERIC", "TEXT", "DATE", "BOOLEAN"].map((v) => ({
                  value: v,
                  label: v,
                }))}
              />
            </Form.Item>
            <Button type="primary" loading={busy} onClick={() => void createField()}>
              Create expected field
            </Button>
          </Form>
        )}

        {step === 4 && (
          <Form form={erForm} layout="vertical" style={{ maxWidth: 420 }}>
            <Form.Item name="label" label="Evidence request label" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="type" label="Type" initialValue="STANDARD">
              <Select
                options={[
                  { value: "STANDARD", label: "STANDARD" },
                  { value: "BATCH", label: "BATCH" },
                ]}
              />
            </Form.Item>
            <Form.Item name="documentInstanceId" label="Document instance ID">
              <Input placeholder="Optional" />
            </Form.Item>
            <Button type="primary" loading={busy} onClick={() => void createEvidencePlan()}>
              Create evidence request
            </Button>
          </Form>
        )}

        <div style={{ marginTop: 24, display: "flex", gap: 8 }}>
          <Button disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            Back
          </Button>
          <Button
            type="default"
            disabled={step >= STEPS.length - 1}
            onClick={() => setStep((s) => s + 1)}
          >
            Next
          </Button>
        </div>
      </Card>
    </div>
  );
}
