"use client";

import React from "react";
import { CheckOutlined, ExclamationOutlined, LoadingOutlined } from "@ant-design/icons";
import styles from "../monitoringData.module.css";
import type { PipelineStage } from "../stages";

export interface PipelineNode {
  stage: PipelineStage;
  label: string;
  count?: string | null;
  state: "todo" | "active" | "done" | "blocked" | "running";
}

interface BatchPipelineProps {
  nodes: PipelineNode[];
  onSelect?: (stage: PipelineStage) => void;
}

function dotClass(state: PipelineNode["state"]) {
  if (state === "done") return styles.pipelineDotDone;
  if (state === "active" || state === "running") return styles.pipelineDotActive;
  if (state === "blocked") return styles.pipelineDotBlocked;
  return "";
}

function nodeClass(state: PipelineNode["state"], clickable: boolean) {
  const classes = [styles.pipelineNode];
  if (state === "done") classes.push(styles.pipelineNodeDone);
  if (state === "active" || state === "running") classes.push(styles.pipelineNodeActive);
  if (clickable) classes.push(styles.pipelineNodeClickable);
  return classes.join(" ");
}

export default function BatchPipeline({ nodes, onSelect }: BatchPipelineProps) {
  return (
    <div className={styles.pipeline} role="list" aria-label="Raw data pipeline">
      {nodes.map((node, idx) => {
        const clickable = Boolean(onSelect) && (node.state === "done" || node.state === "active");
        return (
          <button
            key={node.stage}
            type="button"
            role="listitem"
            className={nodeClass(node.state, clickable)}
            onClick={clickable ? () => onSelect?.(node.stage) : undefined}
            disabled={!clickable}
            aria-current={node.state === "active" ? "step" : undefined}
          >
            <span className={`${styles.pipelineDot} ${dotClass(node.state)}`}>
              {node.state === "done" ? (
                <CheckOutlined />
              ) : node.state === "running" ? (
                <LoadingOutlined />
              ) : node.state === "blocked" ? (
                <ExclamationOutlined />
              ) : (
                idx + 1
              )}
            </span>
            <span
              className={`${styles.pipelineLabel} ${
                node.state === "active" || node.state === "done"
                  ? styles.pipelineLabelActive
                  : ""
              }`}
            >
              {node.label}
            </span>
            {node.count ? <span className={styles.pipelineCount}>{node.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
