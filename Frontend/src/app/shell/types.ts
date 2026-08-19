import type { RegistryId, RegistryNavKey } from "./registry/types";
import { getRegistryManifest } from "./registry/manifests";

/** @deprecated Prefer manifest.nav from useRegistry() */
export const PROJECT_NAV_ITEMS = getRegistryManifest("isometric").nav;

export type ProjectNavKey = RegistryNavKey;

export const V3_TAB_TO_NAV: Record<string, ProjectNavKey> = {
  "project-emissions": "emissions",
  "ghg-entries": "monitoring",
  "ghg-statements": "statements",
  lca: "quantification",
  submissions: "submissions",
};

export function registryProjectPath(
  registry: RegistryId,
  projectId: string,
  surface: string,
  extra?: string,
) {
  const base = `/r/${encodeURIComponent(registry)}/p/${encodeURIComponent(projectId)}/${surface}`;
  return extra ? `${base}/${encodeURIComponent(extra)}` : base;
}

/** Legacy helper — defaults to isometric. Prefer registryProjectPath. */
export function projectPath(projectId: string, surface: string, extra?: string) {
  return registryProjectPath("isometric", projectId, surface, extra);
}
