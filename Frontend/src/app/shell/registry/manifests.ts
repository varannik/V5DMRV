import type { RegistryId, RegistryManifest } from "./types";

const ISOMETRIC_NAV = [
  { key: "overview" as const, label: "Overview", href: "overview", accent: false },
  { key: "monitoring" as const, label: "Monitoring", href: "monitoring", accent: false },
  { key: "quantification" as const, label: "Quantification", href: "quantification", accent: false },
  { key: "emissions" as const, label: "Emissions", href: "emissions", accent: false },
  { key: "evidence" as const, label: "Evidence", href: "evidence", accent: false },
  { key: "preflight" as const, label: "Pre-flight", href: "preflight", accent: true },
  { key: "statements" as const, label: "Statements", href: "statements", accent: false },
  { key: "submissions" as const, label: "Submissions", href: "submissions", accent: false },
];

export const ISOMETRIC_MANIFEST: RegistryManifest = {
  id: "isometric",
  label: "Isometric",
  enabled: true,
  terminology: {
    entry: "GHG entry",
    entries: "GHG entries",
    statement: "GHG statement",
    statements: "GHG statements",
    finding: "VVB finding",
    findings: "VVB findings",
    quantification: "LCA",
    evidence: "Source",
    measuredValue: "Datapoint",
  },
  lifecycleStages: [
    "draft",
    "pre_screen",
    "vvb_review",
    "validated",
    "awaiting_verification",
    "verified",
    "issued",
  ],
  nav: ISOMETRIC_NAV,
  supports: {
    webhooks: true,
    sandbox: true,
    documentSync: true,
    datapointSourceLink: true,
    signedUrlUpload: true,
  },
};

/** Puro.earth dMRV Connect — enabled when ENABLE_PURO_INTEGRATION is on server-side; UI always offers nav. */
export const PURO_MANIFEST: RegistryManifest = {
  id: "puro",
  label: "Puro.earth",
  enabled: true,
  comingSoon: false,
  terminology: {
    entry: "Monitoring record",
    entries: "Monitoring records",
    statement: "Audit package",
    statements: "Audit packages",
    finding: "Finding",
    findings: "Findings",
    quantification: "LCA & CORC",
    evidence: "Evidence file",
    measuredValue: "Field value",
  },
  lifecycleStages: ["draft", "in_review", "verified", "issued"],
  nav: [
    { key: "overview", label: "Overview", href: "overview" },
    { key: "setup", label: "Setup", href: "setup" },
    { key: "monitoring", label: "Monitoring", href: "monitoring" },
    { key: "quantification", label: "Quantification", href: "quantification" },
    { key: "evidence", label: "Evidence", href: "evidence" },
    { key: "preflight", label: "Pre-flight", href: "preflight", accent: true },
    { key: "submissions", label: "Submissions", href: "submissions" },
  ],
  supports: {
    webhooks: false,
    sandbox: false,
    documentSync: false,
    datapointSourceLink: false,
    signedUrlUpload: false,
  },
};

/** Stub — enabled=false until Verra adapter ships. */
export const VERRA_MANIFEST: RegistryManifest = {
  id: "verra",
  label: "Verra",
  enabled: false,
  comingSoon: true,
  terminology: {
    entry: "Monitoring data",
    entries: "Monitoring data",
    statement: "Verification report",
    statements: "Verification reports",
    finding: "Finding",
    findings: "Findings",
    quantification: "Quantification",
    evidence: "Evidence",
    measuredValue: "Data value",
  },
  lifecycleStages: ["draft", "under_validation", "registered", "issued"],
  nav: [
    { key: "overview", label: "Overview", href: "overview" },
    { key: "monitoring", label: "Monitoring", href: "monitoring" },
    { key: "evidence", label: "Evidence", href: "evidence" },
    { key: "submissions", label: "Submissions", href: "submissions" },
  ],
  supports: {
    webhooks: false,
    sandbox: false,
    documentSync: false,
    datapointSourceLink: false,
    signedUrlUpload: false,
  },
};

const MANIFESTS: Record<RegistryId, RegistryManifest> = {
  isometric: ISOMETRIC_MANIFEST,
  puro: PURO_MANIFEST,
  verra: VERRA_MANIFEST,
};

export function getRegistryManifest(registryId: RegistryId = "isometric"): RegistryManifest {
  return MANIFESTS[registryId] ?? ISOMETRIC_MANIFEST;
}

export function listRegistryManifests(): RegistryManifest[] {
  return [ISOMETRIC_MANIFEST, PURO_MANIFEST, VERRA_MANIFEST];
}
