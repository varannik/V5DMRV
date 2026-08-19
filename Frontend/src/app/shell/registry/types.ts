export type RegistryId = "isometric" | "puro" | "verra";

export type RegistryNavKey =
  | "overview"
  | "setup"
  | "monitoring"
  | "quantification"
  | "emissions"
  | "evidence"
  | "preflight"
  | "statements"
  | "submissions";

export interface RegistryNavItem {
  key: RegistryNavKey;
  label: string;
  href: string;
  accent?: boolean;
}

export interface RegistryManifest {
  id: RegistryId;
  label: string;
  enabled: boolean;
  comingSoon?: boolean;
  terminology: {
    entry: string;
    entries: string;
    statement: string;
    statements: string;
    finding: string;
    findings: string;
    quantification: string;
    /** Evidence artifact label (Isometric: Source, Puro: Evidence file) */
    evidence: string;
    /** Measured value label (Isometric: Datapoint, Puro: Field value) */
    measuredValue: string;
  };
  lifecycleStages: string[];
  nav: RegistryNavItem[];
  supports: {
    webhooks: boolean;
    sandbox: boolean;
    documentSync: boolean;
    /** Attach evidence artifacts to measured values (Certify source_ids). */
    datapointSourceLink: boolean;
    /** Signed-URL document upload to registry sources. */
    signedUrlUpload: boolean;
  };
}

export interface RegistryProject {
  id: string;
  name: string;
  status?: string;
  pathway?: string;
  registry: RegistryId;
}

/** Canonical evidence artifact (Isometric source / Puro upload). */
export interface RegistryEvidenceArtifact {
  id: string;
  displayName: string;
  filename?: string;
  contentType?: string;
  projectId?: string;
  createdAt?: string;
}

/** Canonical measured value (Isometric datapoint / Puro field value). */
export interface RegistryMeasuredValue {
  id: string;
  displayName: string;
  valueLabel: string;
  evidenceIds: string[];
  projectId?: string;
}

export interface CreateMeasuredValueInput {
  projectId: string;
  displayName: string;
  description?: string;
  magnitude: number;
  unit: string;
  evidenceIds: string[];
  type?: string;
  quantityKind?: string;
  measuredAt?: string;
  supplierReferenceId?: string;
}

export interface RegistryAdapter {
  id: RegistryId;
  listProjects: () => Promise<RegistryProject[]>;
  getProject?: (projectId: string) => Promise<RegistryProject | null>;
  listEvidenceArtifacts?: (projectId: string) => Promise<RegistryEvidenceArtifact[]>;
  listMeasuredValues?: (projectId: string) => Promise<RegistryMeasuredValue[]>;
  createMeasuredValue?: (input: CreateMeasuredValueInput) => Promise<RegistryMeasuredValue>;
  updateMeasuredValueEvidence?: (
    valueId: string,
    evidenceIds: string[],
  ) => Promise<RegistryMeasuredValue | null>;
}

export const REGISTRY_STORAGE_KEY = "selectedRegistry";
export const REGISTRY_PROJECT_STORAGE_KEY = "selectedRegistryProjectId";

export const REGISTRY_IDS: RegistryId[] = ["isometric", "puro", "verra"];

export function isRegistryId(value: string | null | undefined): value is RegistryId {
  return value === "isometric" || value === "puro" || value === "verra";
}
