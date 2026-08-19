"use client";

import React from "react";
import { Alert, Card, Typography } from "antd";
import { useRouter } from "next/navigation";
import { Button } from "antd";
import { registryProjectPath } from "@/app/shell/types";
import { PuroPeriodSwitcher, usePuroPeriod } from "./PuroPeriodContext";
import styles from "@/app/projects/projects.module.css";

const { Title, Text } = Typography;

export default function PuroMonitoringPage({ facilityId }: { facilityId: string }) {
  const router = useRouter();
  const { periodId, setPeriodId, periods, loading, refresh } = usePuroPeriod(facilityId);

  return (
    <div className={styles.page}>
      <Title level={3}>Monitoring</Title>
      <Text type="secondary">
        Puro monitoring is organized by monitoring period — use Setup and Evidence rather than GHG
        entry graphs.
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
        <Alert
          type="info"
          showIcon
          message="Continue in Setup or Evidence"
          description="Create periods, attach frameworks/models, then collect evidence and field values."
          action={
            <Button
              type="primary"
              size="small"
              disabled={!periodId}
              onClick={() =>
                router.push(
                  `${registryProjectPath("puro", facilityId, "setup")}?period=${periodId}`,
                )
              }
            >
              Open setup
            </Button>
          }
        />
      </Card>
    </div>
  );
}
