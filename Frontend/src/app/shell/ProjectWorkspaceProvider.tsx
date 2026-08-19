"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { getRegistryAdapter } from "./registry/adapters";
import { useRegistryOptional } from "./registry/RegistryContext";
import type { RegistryId } from "./registry/types";
import { isRegistryId } from "./registry/types";

export interface WorkspaceProject {
  /** Registry project id (e.g. prj_…) — primary workspace key */
  registryProjectId: string;
  /** @deprecated Alias of registryProjectId for Certify pages that still expect localProjectId */
  localProjectId: string;
  isometricProjectId: string | null;
  name: string;
  status?: string;
  registry: RegistryId;
}

interface ProjectWorkspaceContextValue {
  localProjectId: string;
  registryProjectId: string;
  isometricProjectId: string | null;
  projectName: string;
  registry: RegistryId;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const ProjectWorkspaceContext = createContext<ProjectWorkspaceContextValue | null>(null);

export function ProjectWorkspaceProvider({
  projectId,
  registry: registryProp,
  children,
}: {
  projectId: string;
  registry?: string;
  children: React.ReactNode;
}) {
  const registryCtx = useRegistryOptional();
  const registry: RegistryId = isRegistryId(registryProp)
    ? registryProp
    : registryCtx?.registry ?? "isometric";

  const [project, setProject] = useState<WorkspaceProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const fromList = registryCtx?.projects.find((p) => p.id === projectId);
      let name = fromList?.name || projectId;
      let status = fromList?.status;

      if (!fromList) {
        const adapter = getRegistryAdapter(registry);
        const detail = adapter.getProject ? await adapter.getProject(projectId) : null;
        if (detail) {
          name = detail.name;
          status = detail.status;
        }
      }

      if (typeof window !== "undefined") {
        localStorage.setItem("selectedRegistry", registry);
        localStorage.setItem("selectedRegistryProjectId", projectId);
        if (registry === "isometric") {
          localStorage.setItem("isometricProjectId", projectId);
        }
        // Keep legacy key for older helpers; value is registry project id.
        localStorage.setItem("selectedProjectId", projectId);
      }

      registryCtx?.setSelectedProjectId(projectId);

      setProject({
        registryProjectId: projectId,
        localProjectId: projectId,
        isometricProjectId: registry === "isometric" ? projectId : null,
        name,
        status,
        registry,
      });
    } catch (err) {
      console.error(err);
      setError("Could not load project context.");
      setProject({
        registryProjectId: projectId,
        localProjectId: projectId,
        isometricProjectId: registry === "isometric" ? projectId : null,
        name: projectId,
        registry,
      });
    } finally {
      setLoading(false);
    }
  }, [projectId, registry, registryCtx]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<ProjectWorkspaceContextValue>(
    () => ({
      localProjectId: project?.localProjectId ?? projectId,
      registryProjectId: project?.registryProjectId ?? projectId,
      isometricProjectId: project?.isometricProjectId ?? null,
      projectName: project?.name ?? "",
      registry: project?.registry ?? registry,
      loading,
      error,
      refresh,
    }),
    [project, projectId, registry, loading, error, refresh],
  );

  return (
    <ProjectWorkspaceContext.Provider value={value}>
      {children}
    </ProjectWorkspaceContext.Provider>
  );
}

export function useProjectWorkspace() {
  const ctx = useContext(ProjectWorkspaceContext);
  if (!ctx) {
    throw new Error("useProjectWorkspace must be used within ProjectWorkspaceProvider");
  }
  return ctx;
}
