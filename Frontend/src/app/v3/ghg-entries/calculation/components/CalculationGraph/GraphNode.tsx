"use client";

import React, { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  ApartmentOutlined,
  ExperimentOutlined,
  FunctionOutlined,
  ThunderboltOutlined,
  TrophyOutlined,
  ClusterOutlined,
  DotChartOutlined,
  NumberOutlined,
  SwapOutlined,
} from "@ant-design/icons";
import type { CalculationGraphNodeData, CalculationNodeType } from "../../types/calculation";
import styles from "../calculation.module.css";

const ICONS: Partial<Record<CalculationNodeType, React.ReactNode>> = {
  result: <TrophyOutlined />,
  aggregation: <ClusterOutlined />,
  sequestration: <ExperimentOutlined />,
  activity: <ThunderboltOutlined />,
  formula: <FunctionOutlined />,
  emissionFactor: <ApartmentOutlined />,
  measurement: <DotChartOutlined />,
  constant: <NumberOutlined />,
  adjustment: <SwapOutlined />,
  calculation: <FunctionOutlined />,
};

function formatValue(value: number, unit: string) {
  if (value == null || Number.isNaN(value)) return `— ${unit}`;
  const abs = Math.abs(value);
  const formatted =
    abs >= 1000
      ? value.toLocaleString(undefined, { maximumFractionDigits: 1 })
      : value.toLocaleString(undefined, { maximumFractionDigits: 3 });
  return `${formatted} ${unit}`;
}

function GraphNodeComponent({ id, data, selected }: NodeProps & { data: CalculationGraphNodeData }) {
  const tipParts = [
    data.meta?.formula ? `Formula: ${data.meta.formula}` : null,
    data.meta?.description ? String(data.meta.description) : null,
    data.meta?.source ? `Source: ${data.meta.source}` : null,
    data.meta?.blueprintKey ? `Blueprint: ${data.meta.blueprintKey}` : null,
    data.meta?.lastUpdated ? `Updated: ${data.meta.lastUpdated}` : null,
  ].filter(Boolean);

  return (
    <div
      className={`${styles.node} ${styles[`node_${data.nodeType}`] || ""} ${
        data.isComplete ? styles.nodeComplete : ""
      } ${selected ? styles.nodeSelected : ""}`}
      title={tipParts.join("\n")}
      onClick={(e) => {
        e.stopPropagation();
        data.onSelect?.(id);
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") data.onSelect?.(id);
      }}
    >
      <Handle type="target" position={Position.Top} className={styles.handle} />
      <div className={styles.nodeHeader}>
        <span className={styles.nodeIcon}>{ICONS[data.nodeType] || <ClusterOutlined />}</span>
        <span className={styles.nodeTitle}>{data.label}</span>
        {data.hasChildren ? (
          <button
            type="button"
            className={styles.nodeToggle}
            aria-label={data.collapsed ? "Expand" : "Collapse"}
            onClick={(e) => {
              e.stopPropagation();
              data.onToggle?.(id);
            }}
          >
            {data.collapsed ? "▼" : "▲"}
          </button>
        ) : null}
      </div>
      <div className={styles.nodeValue}>{formatValue(data.value, data.unit)}</div>
      <span className={styles.nodeTypeTag}>{data.nodeType}</span>
      <Handle type="source" position={Position.Bottom} className={styles.handle} />
    </div>
  );
}

export default memo(GraphNodeComponent);
