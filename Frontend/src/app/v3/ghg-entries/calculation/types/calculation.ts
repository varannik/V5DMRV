export type CalculationNodeType =
  | "activity"
  | "measurement"
  | "emissionFactor"
  | "constant"
  | "formula"
  | "aggregation"
  | "calculation"
  | "result"
  | "sequestration"
  | "adjustment";

export interface CalculationNodeMeta {
  formula?: string | null;
  description?: string | null;
  source?: string | null;
  dataset?: string | null;
  lastUpdated?: string | null;
  componentId?: string | null;
  attributionId?: string | null;
  attributionFactor?: number | null;
  groupKey?: string | null;
  blueprintKey?: string | null;
  scope?: string | null;
  componentType?: string | null;
  inputs?: unknown[];
  parentComponentId?: string | null;
  inputKey?: string | null;
  datapointId?: string | null;
  removalId?: string | null;
  displayName?: string | null;
  [key: string]: unknown;
}

export interface CalculationNode {
  id: string;
  type: CalculationNodeType;
  label: string;
  value: number;
  unit: string;
  children?: string[];
  meta?: CalculationNodeMeta;
}

export interface CalculationEdge {
  source: string;
  target: string;
  operator?: "+" | "−" | "-" | "*" | "×" | "/" | "÷" | "=" | "±" | string;
}

export interface CalculationGraphPayload {
  nodes: CalculationNode[];
  edges: CalculationEdge[];
  meta?: {
    removalId?: string;
    componentCount?: number;
    generatedAt?: string;
  };
}

export interface CalculationGraphNodeData extends Record<string, unknown> {
  label: string;
  value: number;
  unit: string;
  nodeType: CalculationNodeType;
  collapsed: boolean;
  hasChildren: boolean;
  /** True when component/activity has a computed CO₂e value (inputs complete). */
  isComplete?: boolean;
  meta?: CalculationNodeMeta;
  onToggle?: (id: string) => void;
  onSelect?: (id: string) => void;
}
