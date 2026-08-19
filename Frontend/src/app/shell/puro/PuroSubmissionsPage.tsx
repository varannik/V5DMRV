"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Modal,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import {
  createPuroAuditPackage,
  getPuroAuditPackage,
  getPuroReadiness,
  listPuroLocalSubmissions,
} from "@/app/services/api/puroAPI";
import { PuroPeriodSwitcher, usePuroPeriod } from "./PuroPeriodContext";
import styles from "@/app/projects/projects.module.css";

const { Title, Text } = Typography;

interface Subject {
  id: string;
  type: string;
  label?: string;
}

export default function PuroSubmissionsPage({ facilityId }: { facilityId: string }) {
  const { periodId, setPeriodId, periods, loading: periodsLoading, refresh } =
    usePuroPeriod(facilityId);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [submissions, setSubmissions] = useState<Record<string, unknown>[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();

  const load = useCallback(async () => {
    if (!periodId) return;
    try {
      const [readiness, local] = await Promise.all([
        getPuroReadiness({ facilityId, monitoringPeriodId: periodId }),
        listPuroLocalSubmissions(facilityId),
      ]);
      const data = (readiness as { data?: { ready?: boolean; subjects?: Subject[] } })?.data;
      setReady(Boolean(data?.ready));
      setSubjects(data?.subjects || []);
      setSelected((data?.subjects || []).map((s) => s.id));
      setSubmissions(
        Array.isArray((local as { data?: unknown })?.data)
          ? ((local as { data: Record<string, unknown>[] }).data)
          : [],
      );
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed to load");
    }
  }, [facilityId, periodId, messageApi]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    setSubmitting(true);
    try {
      const payload = {
        monitoringPeriodId: periodId || undefined,
        subjects: subjects
          .filter((s) => selected.includes(s.id))
          .map((s) => ({ id: s.id, type: s.type })),
      };
      const res = await createPuroAuditPackage(facilityId, payload);
      const id =
        (res as { data?: { puro?: { id?: string }; local?: { audit_package_id?: string } } })
          ?.data?.puro?.id ||
        (res as { data?: { puro?: { id?: string } } })?.data?.puro?.id;
      messageApi.success("Audit package submitted to MyPuro production");
      setConfirmOpen(false);
      if (id) {
        await getPuroAuditPackage(String(id));
      }
      await load();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Submit failed");
    } finally {
      setSubmitting(false);
    }
  };

  const poll = async (id: string) => {
    try {
      const res = await getPuroAuditPackage(id);
      messageApi.info(
        `Status: ${String((res as { data?: { status?: string } })?.data?.status || "unknown")}`,
      );
      await load();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Poll failed");
    }
  };

  return (
    <div className={styles.page}>
      {contextHolder}
      <Title level={3}>Submissions</Title>
      <Text type="secondary">
        Submit an audit package (framework instances + models) to MyPuro production. There is no
        UAT environment for dMRV Connect.
      </Text>

      <Card style={{ marginTop: 20, borderRadius: 16 }}>
        <PuroPeriodSwitcher
          facilityId={facilityId}
          periodId={periodId}
          periods={periods}
          loading={periodsLoading}
          onChange={setPeriodId}
          onRefresh={refresh}
        />

        {!ready && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            message="Pre-flight incomplete"
            description="Resolve readiness checks before submitting. Soft-blocked until checklist passes."
          />
        )}

        <Title level={5}>Subjects</Title>
        <Checkbox.Group
          style={{ display: "flex", flexDirection: "column", gap: 8 }}
          value={selected}
          onChange={(v) => setSelected(v as string[])}
          options={subjects.map((s) => ({
            value: s.id,
            label: `${s.type}: ${s.label || s.id}`,
          }))}
        />

        <Button
          type="primary"
          danger
          style={{ marginTop: 20 }}
          disabled={!ready || selected.length === 0 || !periodId}
          onClick={() => setConfirmOpen(true)}
        >
          Submit audit package (production)
        </Button>

        <Alert
          style={{ marginTop: 16 }}
          type="info"
          showIcon
          message="Auditor comments"
          description={
            <span>
              Review VVB comments in{" "}
              <a href="https://portal.puro.earth" target="_blank" rel="noreferrer">
                MyPuro
              </a>
              .
            </span>
          }
        />
      </Card>

      <Card style={{ marginTop: 20, borderRadius: 16 }} title="Local submission history">
        <Table
          rowKey={(r) => String(r.id)}
          dataSource={submissions}
          pagination={false}
          columns={[
            { title: "Package", dataIndex: "audit_package_id" },
            {
              title: "Status",
              dataIndex: "status",
              render: (s: string) => <Tag>{String(s || "—")}</Tag>,
            },
            {
              title: "Created",
              dataIndex: "created_at",
              render: (v: string) => (v ? new Date(v).toLocaleString() : "—"),
            },
            {
              title: "",
              render: (_: unknown, r) =>
                r.audit_package_id ? (
                  <Button size="small" onClick={() => void poll(String(r.audit_package_id))}>
                    Refresh status
                  </Button>
                ) : null,
            },
          ]}
        />
      </Card>

      <Modal
        title="Confirm production submit"
        open={confirmOpen}
        onCancel={() => setConfirmOpen(false)}
        onOk={() => void submit()}
        okText="Submit to MyPuro production"
        okButtonProps={{ danger: true, loading: submitting }}
      >
        <Alert
          type="error"
          showIcon
          message="Writes to MyPuro production"
          description="dMRV Connect has no UAT. This creates a real audit package for the selected facility."
        />
      </Modal>
    </div>
  );
}
