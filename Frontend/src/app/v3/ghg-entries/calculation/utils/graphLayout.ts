import dagre from "@dagrejs/dagre";
import type { Edge, Node } from "@xyflow/react";
import type {
  CalculationEdge,
  CalculationGraphNodeData,
  CalculationNode,
} from "../types/calculation";

const NODE_WIDTH = 220;
const NODE_HEIGHT = 88;

/** Logical edges flow into the result; display edges flow parent→child top-down. */
export function toDisplayEdges(edges: CalculationEdge[]): CalculationEdge[] {
  return edges.map((e) => ({
    source: e.target,
    target: e.source,
    operator: e.operator,
  }));
}

export function collectVisibleNodeIds(
  nodes: CalculationNode[],
  collapsed: Set<string>,
): Set<string> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const roots = nodes.filter((n) => n.type === "result");
  const start = roots.length > 0 ? roots : nodes.filter((n) => !nodes.some((o) => o.children?.includes(n.id)));
  const visible = new Set<string>();

  const walk = (id: string) => {
    if (visible.has(id)) return;
    visible.add(id);
    const node = byId.get(id);
    if (!node || collapsed.has(id)) return;
    for (const childId of node.children || []) {
      walk(childId);
    }
  };

  for (const root of start) walk(root.id);

  // Fallback: if nothing rooted, show aggregations + result
  if (visible.size === 0) {
    for (const n of nodes) {
      if (n.type === "result" || n.type === "aggregation") visible.add(n.id);
    }
  }
  return visible;
}

export function layoutCalculationGraph(
  calcNodes: CalculationNode[],
  calcEdges: CalculationEdge[],
  collapsed: Set<string>,
  handlers: {
    onToggle: (id: string) => void;
    onSelect: (id: string) => void;
  },
): { nodes: Node<CalculationGraphNodeData>[]; edges: Edge[] } {
  const visibleIds = collectVisibleNodeIds(calcNodes, collapsed);
  const displayEdges = toDisplayEdges(calcEdges).filter(
    (e) => visibleIds.has(e.source) && visibleIds.has(e.target),
  );

  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: "TB",
    nodesep: 48,
    ranksep: 72,
    marginx: 24,
    marginy: 24,
  });

  const rfNodes: Node<CalculationGraphNodeData>[] = calcNodes
    .filter((n) => visibleIds.has(n.id))
    .map((n) => {
      const hasChildren = Boolean(n.children?.length);
      return {
        id: n.id,
        type: "calculation",
        position: { x: 0, y: 0 },
        data: {
          label: n.label,
          value: n.value,
          unit: n.unit,
          nodeType: n.type,
          collapsed: collapsed.has(n.id),
          hasChildren,
          isComplete:
            (n.type === "activity" ||
              n.type === "sequestration" ||
              n.type === "calculation") &&
            n.value != null &&
            !Number.isNaN(Number(n.value)) &&
            Number(n.value) !== 0,
          meta: n.meta,
          onToggle: handlers.onToggle,
          onSelect: handlers.onSelect,
        },
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      };
    });

  for (const n of rfNodes) {
    g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const e of displayEdges) {
    g.setEdge(e.source, e.target);
  }

  dagre.layout(g);

  const positioned = rfNodes.map((n) => {
    const pos = g.node(n.id);
    return {
      ...n,
      position: {
        x: (pos?.x || 0) - NODE_WIDTH / 2,
        y: (pos?.y || 0) - NODE_HEIGHT / 2,
      },
    };
  });

  const rfEdges: Edge[] = displayEdges.map((e, i) => ({
    id: `e-${e.source}-${e.target}-${i}`,
    source: e.source,
    target: e.target,
    type: "calculation",
    animated: true,
    data: { operator: e.operator },
  }));

  return { nodes: positioned, edges: rfEdges };
}
