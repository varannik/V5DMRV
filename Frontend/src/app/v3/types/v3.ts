export const V3_TABS = [
  "project-emissions",
  "ghg-entries",
  "ghg-statements",
  "lca",
  "submissions",
] as const;

export type V3Tab = (typeof V3_TABS)[number];

export const V3_TAB_LABELS: Record<V3Tab, string> = {
  "project-emissions": "Project Emissions",
  "ghg-entries": "GHG Entry Data",
  "ghg-statements": "GHG Statements",
  lca: "LCA",
  submissions: "Submissions",
};

export const DEFAULT_V3_TAB: V3Tab = "project-emissions";

export const V3_ACTIVE_REGISTRY = "isometric" as const;

export type GhgEntryView =
  | "raw-data"
  | "components"
  | "calculation"
  | "datapoints"
  | "sources";

export type GhgStatementView =
  | "details"
  | "entries"
  | "monitoring"
  | "emissions"
  | "sensitivity"
  | "submissions";

export interface ImportedProject {
  isometricProjectId: string;
  name: string;
  status?: string;
  localProjectId?: string;
  pathway?: string;
}

export interface IsometricRemoval {
  id: string;
  project_id?: string;
  project?: { id?: string };
  co2e_net_removed_kg?: number | null;
  co2e_net_removed_without_discount_kg?: number | null;
  ghg_statement_id?: string | null;
  started_on?: string | null;
  completed_on?: string | null;
  type?: string | null;
  supplier_reference_id?: string | null;
  status?: string | null;
}

export function isDraftRemoval(removal: IsometricRemoval): boolean {
  return !removal.ghg_statement_id;
}

export function isV3Tab(value: string | null | undefined): value is V3Tab {
  return V3_TABS.includes(value as V3Tab);
}

export function v3NavTab(tab: V3Tab): V3Tab {
  return tab;
}
