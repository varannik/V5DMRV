"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert, Card, Table, Tag, Typography } from "antd";
import { listPuroModels } from "@/app/services/api/puroAPI";
import { PuroPeriodSwitcher, usePuroPeriod } from "./PuroPeriodContext";
import styles from "@/app/projects/projects.module.css";

const { Title, Text } = Typography;

export default function PuroQuantificationPage({ facilityId }: { facilityId: string }) {
  const { periodId, setPeriodId, periods, loading: periodsLoading, refresh } =
    usePuroPeriod(facilityId);
  const [models, setModels] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!periodId) {
      setModels([]);
      return;
    }
    setLoading(true);
    try {
      const res = await listPuroModels(periodId);
      setModels(res.list || []);
    } catch {
      setModels([]);
    } finally {
      setLoading(false);
    }
  }, [periodId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className={styles.page}>
      <Title level={3}>Quantification</Title>
      <Text type="secondary">
        LCA & CORC models attached to this monitoring period. Formula customization is out of scope
        for this release — use templates via Setup.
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
        {!periodId && <Alert type="warning" showIcon message="Select a monitoring period" />}
        <Table
          style={{ marginTop: 12 }}
          rowKey={(r) => String(r.id)}
          loading={loading}
          dataSource={models}
          pagination={false}
          columns={[
            {
              title: "Model",
              render: (_: unknown, r) => String(r.label || r.name || r.id),
            },
            {
              title: "Status",
              dataIndex: "status",
              render: (s: string) => <Tag>{String(s || "attached")}</Tag>,
            },
            { title: "Id", dataIndex: "id" },
          ]}
          locale={{ emptyText: "No models — run Setup → Frameworks & models" }}
        />
      </Card>
    </div>
  );
}
