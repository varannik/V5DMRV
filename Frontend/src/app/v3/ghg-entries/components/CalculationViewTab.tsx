"use client";

import React, { useEffect } from "react";
import { Alert, Button, Empty, Spin } from "antd";
import { ReloadOutlined } from "@ant-design/icons";
import { useCalculationGraph } from "../calculation/hooks/useCalculationGraph";
import Graph from "../calculation/components/CalculationGraph/Graph";
import calcStyles from "../calculation/components/calculation.module.css";

interface CalculationViewTabProps {
  removalId: string;
  /** @deprecated graph is fetched from Certify calculation endpoint */
  components?: unknown;
  loading?: boolean;
  /** Bump when components/inputs change so the graph refetches. */
  refreshToken?: number | string;
}

export default function CalculationViewTab({
  removalId,
  loading: parentLoading,
  refreshToken,
}: CalculationViewTabProps) {
  const { graph, loading, error, refresh } = useCalculationGraph(removalId);
  const busy = loading || Boolean(parentLoading && !graph);

  useEffect(() => {
    if (refreshToken != null) void refresh();
  }, [refreshToken, refresh]);

  if (busy && !graph) {
    return (
      <div className={calcStyles.skeletonCanvas}>
        <Spin tip="Loading calculation graph…" />
      </div>
    );
  }

  if (error && !graph) {
    return (
      <div className={calcStyles.errorBox}>
        <p>{error}</p>
        <Button type="primary" icon={<ReloadOutlined />} onClick={() => void refresh()}>
          Retry
        </Button>
      </div>
    );
  }

  if (!graph || graph.nodes.length === 0 || (graph.meta?.componentCount === 0 && !graph.nodes.some((n) => n.id.startsWith("comp:")))) {
    return <Empty description="No calculation graph available." />;
  }

  return (
    <div>
      {error ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message={error}
          action={
            <Button size="small" onClick={() => void refresh()}>
              Retry
            </Button>
          }
        />
      ) : null}
      <div className={calcStyles.toolbar}>
        <span className={calcStyles.toolbarHint}>
          Net CO₂e Removed = Sequestrations − Activities · Click a node for details · Use ▲/▼ to
          expand
        </span>
        <Button icon={<ReloadOutlined />} onClick={() => void refresh()} loading={loading}>
          Refresh
        </Button>
      </div>
      <Graph graph={graph} onRefresh={() => void refresh()} />
    </div>
  );
}
