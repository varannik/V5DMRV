import { registryProjectPath } from "@/app/shell/types";
import type { RegistryId } from "@/app/shell/registry/types";
import { isRegistryId } from "@/app/shell/registry/types";

function resolveRegistry(registry?: string | null): RegistryId {
  if (isRegistryId(registry)) return registry;
  if (typeof window !== "undefined") {
    try {
      const stored = localStorage.getItem("selectedRegistry");
      if (isRegistryId(stored)) return stored;
    } catch {
      /* ignore */
    }
  }
  return "isometric";
}

function resolveProjectId(
  registryProjectId?: string | null,
  fallbackLocal?: string | null,
): string | null {
  if (registryProjectId) return registryProjectId;
  if (fallbackLocal) return fallbackLocal;
  if (typeof window === "undefined") return null;
  try {
    return (
      localStorage.getItem("selectedRegistryProjectId") ||
      localStorage.getItem("isometricProjectId") ||
      localStorage.getItem("selectedProjectId")
    );
  } catch {
    return null;
  }
}

/** Prefer new registry workspace URLs. */
export function monitoringEntryHref(
  localProjectId: string | null | undefined,
  isometricProjectId: string,
  entryId: string,
  view = "components",
  registry?: RegistryId | null,
) {
  const reg = resolveRegistry(registry);
  const projectId = resolveProjectId(isometricProjectId, localProjectId);
  if (projectId) {
    return `${registryProjectPath(reg, projectId, "monitoring", entryId)}?view=${view}`;
  }
  return `/v3/ghg-entries/${entryId}?project=${isometricProjectId}&view=${view}`;
}

export function statementDetailHref(
  localProjectId: string | null | undefined,
  isometricProjectId: string,
  statementId: string,
  view = "details",
  registry?: RegistryId | null,
) {
  const reg = resolveRegistry(registry);
  const projectId = resolveProjectId(isometricProjectId, localProjectId);
  if (projectId) {
    return `${registryProjectPath(reg, projectId, "statements", statementId)}?view=${view}`;
  }
  return `/v3/ghg-statements/${statementId}?project=${isometricProjectId}&view=${view}`;
}

export function monitoringListHref(
  localProjectId: string | null | undefined,
  isometricProjectId: string | null,
  registry?: RegistryId | null,
) {
  const reg = resolveRegistry(registry);
  const projectId = resolveProjectId(isometricProjectId, localProjectId);
  if (projectId) return registryProjectPath(reg, projectId, "monitoring");
  return "/projects";
}

export function statementsListHref(
  localProjectId: string | null | undefined,
  isometricProjectId: string | null,
  registry?: RegistryId | null,
) {
  const reg = resolveRegistry(registry);
  const projectId = resolveProjectId(isometricProjectId, localProjectId);
  if (projectId) return registryProjectPath(reg, projectId, "statements");
  return "/projects";
}
