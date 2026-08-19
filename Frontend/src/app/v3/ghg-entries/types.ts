export interface RemovalComponentInput {
  inputKey: string;
  displayName?: string;
  datapointId?: string | null;
  currentValue?: { magnitude: number; unit: string } | null;
}

export interface RemovalComponent {
  id: string;
  displayName: string;
  blueprintKey: string;
  scope: "stored" | "emitted";
  groupKey: string;
  co2eKg: number | null;
  tags: string[];
  missingInputs: boolean;
  inputs: RemovalComponentInput[];
  attributionId?: string;
  description?: string;
}

export interface RemovalDatapoint {
  id: string;
  name: string;
  value: string;
  componentName: string;
  componentId: string;
  sourceName: string;
  sourceIds?: string[];
  status: "complete" | "missing";
}

export interface RemovalSource {
  id: string;
  name: string;
  filename?: string;
  contentType?: string;
  uploadedAt?: string;
}

export interface CalculationTreeNode {
  id: string;
  label: string;
  valueKg: number | null;
  children?: CalculationTreeNode[];
}

export interface ComponentTreeGroup {
  key: string;
  label: string;
  totalKg: number;
  children: ComponentTreeSubgroup[];
}

export interface ComponentTreeSubgroup {
  key: string;
  label: string;
  totalKg: number;
  components: RemovalComponent[];
}
