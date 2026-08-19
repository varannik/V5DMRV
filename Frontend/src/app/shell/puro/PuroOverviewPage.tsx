"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, Spin, Tag, Typography } from "antd";
import { useRouter } from "next/navigation";
import { getPuroFacility, getPuroReadiness } from "@/app/services/api/puroAPI";
import { registryProjectPath } from "@/app/shell/types";
import { PuroPeriodSwitcher, usePuroPeriod } from "./PuroPeriodContext";
import styles from "@/app/projects/projects.module.css";

const { Title, Text } = Typography;

export default function PuroOverviewPage({
  facilityId,
  facilityName,
}: {
  facilityId: string;
  facilityName: string;
}) {
  const router = useRouter();
  const { periodId, setPeriodId, periods, loading: periodsLoading, refresh } =
    usePuroPeriod(facilityId);
  const [facility, setFacility] = useState<Record<string, unknown> | null>(null);
  const [ready, setReady] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [fac, readiness] = await Promise.all([
        getPuroFacility(facilityId).catch(() => null),
        periodId
          ? getPuroReadiness({ facilityId, monitoringPeriodId: periodId }).catch(() => null)
          : Promise.resolve(null),
      ]);
      setFacility((fac as { data?: Record<string, unknown> })?.data || null);
      setReady(
        readiness && typeof readiness === "object" && "data" in readiness
          ? Boolean((readiness as { data?: { ready?: boolean } }).data?.ready)
          : null,
      );
    } finally {
      setLoading(false);
    }
  }, [facilityId, periodId]);

  useEffect(() => {
    void load();
  }, [load]);

  const name = String(facility?.label || facility?.name || facilityName || facilityId);

  if (loading && periodsLoading) {
    return (
      <div className={styles.page}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <Title level={3} style={{ marginBottom: 4 }}>
        {name}
      </Title>
      <Text type="secondary">Puro.earth facility · production dMRV Connect</Text>

      <Card style={{ marginTop: 20, borderRadius: 16 }}>
        <Title level={5}>Monitoring period</Title>
        <PuroPeriodSwitcher
          facilityId={facilityId}
          periodId={periodId}
          periods={periods}
          loading={periodsLoading}
          onChange={setPeriodId}
          onRefresh={refresh}
        />
        {periodId ? (
          <Alert
            type={ready ? "success" : "info"}
            showIcon
            style={{ marginTop: 12 }}
            message={ready ? "Setup looks ready for audit package" : "Continue setup or open evidence"}
            action={
              <Tag color={ready ? "green" : "orange"}>{ready ? "Ready" : "In progress"}</Tag>
            }
          />
        ) : (
          <Alert type="warning" showIcon message="Create or select a monitoring period to continue" />
        )}
        <div style={{ marginTop: 16, display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Button
            type="primary"
            disabled={!periodId}
            onClick={() =>
              router.push(
                `${registryProjectPath("puro", facilityId, "setup")}?period=${periodId}`,
              )
            }
          >
            Continue setup
          </Button>
          <Button
            disabled={!periodId}
            onClick={() =>
              router.push(
                `${registryProjectPath("puro", facilityId, "evidence")}?period=${periodId}`,
              )
            }
          >
            Open evidence
          </Button>
          <Button
            disabled={!periodId}
            onClick={() =>
              router.push(
                `${registryProjectPath("puro", facilityId, "submissions")}?period=${periodId}`,
              )
            }
          >
            Submissions
          </Button>
        </div>
      </Card>
    </div>
  );
}
