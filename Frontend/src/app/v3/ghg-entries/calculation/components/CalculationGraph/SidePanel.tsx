"use client";

import React from "react";
import { Drawer, Descriptions, Empty, Tag } from "antd";
import type { CalculationNode } from "../../types/calculation";
import styles from "../calculation.module.css";

interface SidePanelProps {
  open: boolean;
  node: CalculationNode | null;
  onClose: () => void;
}

export default function SidePanel({ open, node, onClose }: SidePanelProps) {
  return (
    <Drawer
      title={node?.label || "Node details"}
      open={open}
      onClose={onClose}
      width={420}
      destroyOnClose
    >
      {!node ? (
        <Empty description="Select a node" />
      ) : (
        <div className={styles.sidePanel}>
          <div className={styles.sidePanelHero}>
            <Tag color="orange">{node.type}</Tag>
            <div className={styles.sidePanelValue}>
              {node.value.toLocaleString(undefined, { maximumFractionDigits: 3 })}{" "}
              <span>{node.unit}</span>
            </div>
          </div>

          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="Name">{node.label}</Descriptions.Item>
            <Descriptions.Item label="Description">
              {node.meta?.description || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Formula">
              <code className={styles.sidePanelCode}>
                {node.meta?.formula || "—"}
              </code>
            </Descriptions.Item>
            <Descriptions.Item label="Blueprint">
              {node.meta?.blueprintKey || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Component ID">
              {node.meta?.componentId || node.meta?.parentComponentId || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Source">
              {node.meta?.source || "Isometric Certify"}
            </Descriptions.Item>
            <Descriptions.Item label="Dataset">
              {node.meta?.dataset || node.meta?.groupKey || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Last updated">
              {node.meta?.lastUpdated
                ? String(node.meta.lastUpdated)
                : "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Attribution factor">
              {node.meta?.attributionFactor != null
                ? String(node.meta.attributionFactor)
                : "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Children">
              {(node.children || []).length}
            </Descriptions.Item>
          </Descriptions>

          {Array.isArray(node.meta?.inputs) && node.meta!.inputs!.length > 0 ? (
            <div className={styles.sidePanelSection}>
              <h4>Inputs</h4>
              <ul className={styles.sidePanelList}>
                {(node.meta!.inputs as Record<string, unknown>[]).map((inp, i) => (
                  <li key={String(inp.input_key || inp.inputKey || i)}>
                    {String(inp.display_name || inp.displayName || inp.input_key || "Input")}
                    {inp.datapoint_id || inp.datapointId
                      ? ` · ${String(inp.datapoint_id || inp.datapointId)}`
                      : " · unset"}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className={styles.sidePanelSection}>
            <h4>Audit</h4>
            <p className={styles.sidePanelMuted}>
              Values are sourced from Isometric Certify component calculations and
              blueprint formulas. Expand child nodes to trace each input and factor.
            </p>
          </div>
        </div>
      )}
    </Drawer>
  );
}
