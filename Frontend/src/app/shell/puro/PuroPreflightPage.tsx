"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, List, Tag, Typography } from "antd";
import { CheckCircleOutlined, CloseCircleOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import { getPuroReadiness } from "@/app/services/api/puroAPI";
import { registryProjectPath } from "@/app/shell/types";
import { PuroPeriodSwitcher, usePuroPeriod } from "./PuroPeriodContext";
import styles from "@/app/projects/projects.module.css";

const { Title, Text } = Typography;

interface Check {
  id: string;
  label: string;
  passed: boolean;
  detail?: string;
}

export default function PuroPreflightPage({ facilityId }: { facilityId: string }) {
  const router = useRouter();
  const { periodId, setPeriodId, periods, loading: periodsLoading, refresh } =
    usePuroPeriod(facilityId);
  const [checks, setChecks] = useState<Check[]>([]);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!periodId) {
      setChecks([]);
      setReady(false);
      return;
    }
    setLoading(true);
    try {
      const res = await getPuroReadiness({
        facilityId,
        monitoringPeriodId: periodId,
      });
      const data = (res as { data?: { ready?: boolean; checks?: Check[] } })?.data;
      setChecks(data?.checks || []);
      setReady(Boolean(data?.ready));
    } catch {
      setChecks([]);
      setReady(false);
    } finally {
      setLoading(false);
    }
  }, [facilityId, periodId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className={styles.page}>
      <Title level={3}>Pre-flight</Title>
      <Text type="secondary">
        Puro consistency checklist before submitting an audit package to production MyPuro.
      </Text>
      <Card style={{ marginTop: 20, borderRadius: 16 }} loading={loading}>
        <PuroPeriodSwitcher
          facilityId={facilityId}
          periodId={periodId}
          periods={periods}
          loading={periodsLoading}
          onChange={setPeriodId}
          onRefresh={refresh}
        />
        <Alert
          style={{ marginBottom: 16 }}
          type={ready ? "success" : "warning"}
          showIcon
          message={ready ? "Ready to submit audit package" : "Resolve checklist items before submit"}
        />
        <List
          dataSource={checks}
          renderItem={(item) => (
            <List.Item>
              <List.Item.Meta
                avatar={
                  item.passed ? (
                    <CheckCircleOutlined style={{ color: "#52c41a", fontSize: 18 }} />
                  ) : (
                    <CloseCircleOutlined style={{ color: "#faad14", fontSize: 18 }} />
                  )
                }
                title={item.label}
                description={item.detail}
              />
              <Tag color={item.passed ? "green" : "orange"}>
                {item.passed ? "Pass" : "Fail"}
              </Tag>
            </List.Item>
          )}
          locale={{ emptyText: "Select a period to run readiness" }}
        />
        <Button
          type="primary"
          style={{ marginTop: 16 }}
          disabled={!ready || !periodId}
          onClick={() =>
            router.push(
              `${registryProjectPath("puro", facilityId, "submissions")}?period=${periodId}`,
            )
          }
        >
          Go to submissions
        </Button>
        <Button style={{ marginTop: 16, marginLeft: 8 }} onClick={() => void load()}>
          Re-check
        </Button>
      </Card>
    </div>
  );
}
