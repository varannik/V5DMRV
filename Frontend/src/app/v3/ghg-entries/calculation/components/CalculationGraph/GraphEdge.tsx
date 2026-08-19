"use client";

import React, { memo } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type EdgeProps,
} from "@xyflow/react";
import styles from "../calculation.module.css";

function GraphEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
  style,
}: EdgeProps) {
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 12,
  });

  const operator = (data as { operator?: string } | undefined)?.operator;

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{
          ...style,
          stroke: "rgba(10, 22, 34, 0.35)",
          strokeWidth: 1.5,
        }}
        className={styles.edgeAnimated}
      />
      {operator ? (
        <EdgeLabelRenderer>
          <div
            className={styles.edgeOperator}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            {operator}
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

export default memo(GraphEdgeComponent);
