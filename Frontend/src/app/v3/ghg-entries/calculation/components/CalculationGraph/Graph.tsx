"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node,
  type NodeTypes,
  type EdgeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type {
  CalculationGraphNodeData,
  CalculationGraphPayload,
  CalculationNode,
} from "../../types/calculation";
import { layoutCalculationGraph } from "../../utils/graphLayout";
import GraphNode from "./GraphNode";
import GraphEdge from "./GraphEdge";
import Controls from "./Controls";
import SidePanel from "./SidePanel";
import styles from "../calculation.module.css";

const nodeTypes: NodeTypes = {
  calculation: GraphNode as NodeTypes[string],
};

const edgeTypes: EdgeTypes = {
  calculation: GraphEdge as EdgeTypes[string],
};

type FlowNode = Node<CalculationGraphNodeData>;
type FlowEdge = Edge<{ operator?: string }>;

function defaultCollapsed(nodes: CalculationNode[]): Set<string> {
  const collapsed = new Set<string>();
  for (const n of nodes) {
    if (
      n.type === "activity" ||
      n.type === "sequestration" ||
      n.type === "adjustment" ||
      n.type === "formula"
    ) {
      collapsed.add(n.id);
    }
  }
  return collapsed;
}

interface GraphInnerProps {
  graph: CalculationGraphPayload;
  onRefresh?: () => void;
}

function GraphInner({ graph, onRefresh }: GraphInnerProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() =>
    defaultCollapsed(graph.nodes),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>([]);

  const byId = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );

  const selectedNode = selectedId ? byId.get(selectedId) || null : null;

  const onToggle = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const onSelect = useCallback((id: string) => {
    setSelectedId(id);
  }, []);

  useEffect(() => {
    setCollapsed((prev) => {
      if (prev.size === 0) return defaultCollapsed(graph.nodes);
      const ids = new Set(graph.nodes.map((n) => n.id));
      const next = new Set<string>();
      for (const id of prev) {
        if (ids.has(id)) next.add(id);
      }
      return next;
    });
  }, [graph]);

  useEffect(() => {
    const laid = layoutCalculationGraph(graph.nodes, graph.edges, collapsed, {
      onToggle,
      onSelect,
    });
    setNodes(laid.nodes as FlowNode[]);
    setEdges(laid.edges as FlowEdge[]);
  }, [graph, collapsed, onToggle, onSelect, setNodes, setEdges]);

  return (
    <div className={styles.graphShell}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        minZoom={0.2}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        onPaneClick={() => setSelectedId(null)}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={18}
          size={1}
          color="rgba(10,22,34,0.12)"
        />
        <MiniMap pannable zoomable nodeStrokeWidth={2} className={styles.minimap} />
        <Controls onRefresh={onRefresh} />
      </ReactFlow>

      <SidePanel
        open={Boolean(selectedNode)}
        node={selectedNode}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}

export default function Graph({
  graph,
  onRefresh,
}: {
  graph: CalculationGraphPayload;
  onRefresh?: () => void;
}) {
  return (
    <ReactFlowProvider>
      <GraphInner graph={graph} onRefresh={onRefresh} />
    </ReactFlowProvider>
  );
}
