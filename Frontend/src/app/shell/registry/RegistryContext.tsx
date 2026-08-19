"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { getPuroStatus, type PuroConnectionStatus } from "@/app/services/api/puroAPI";
import { getRegistryAdapter } from "./adapters";
import { getRegistryManifest, listRegistryManifests } from "./manifests";
import {
  REGISTRY_PROJECT_STORAGE_KEY,
  REGISTRY_STORAGE_KEY,
  isRegistryId,
  type RegistryId,
  type RegistryManifest,
  type RegistryProject,
} from "./types";

export type RegistryConnectionState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "integrated"; facilityCount: number | null; message: string }
  | { kind: "not_connected"; message: string }
  | { kind: "disabled"; message: string }
  | { kind: "error"; message: string };

interface RegistryContextValue {
  registry: RegistryId;
  setRegistry: (id: RegistryId) => void;
  manifest: RegistryManifest;
  manifests: RegistryManifest[];
  projects: RegistryProject[];
  projectsLoading: boolean;
  projectsError: string | null;
  connection: RegistryConnectionState;
  refreshProjects: () => Promise<void>;
  selectedProjectId: string | null;
  setSelectedProjectId: (id: string | null) => void;
  selectedProject: RegistryProject | null;
}

const RegistryContext = createContext<RegistryContextValue | null>(null);

function readStoredRegistry(): RegistryId {
  if (typeof window === "undefined") return "isometric";
  try {
    const raw = localStorage.getItem(REGISTRY_STORAGE_KEY);
    if (isRegistryId(raw) && getRegistryManifest(raw).enabled) return raw;
  } catch {
    /* ignore */
  }
  return "isometric";
}

function readStoredProjectId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(REGISTRY_PROJECT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function connectionFromPuroStatus(data: PuroConnectionStatus | undefined): RegistryConnectionState {
  if (!data) {
    return { kind: "error", message: "Could not read Puro connection status" };
  }
  if (!data.enabled) {
    return {
      kind: "disabled",
      message: data.message || "Puro integration is disabled on the server",
    };
  }
  if (data.connected) {
    return {
      kind: "integrated",
      facilityCount: data.facilityCount,
      message: data.message || "Connected to Puro.earth",
    };
  }
  return {
    kind: "not_connected",
    message: data.message || "Puro.earth is not connected yet",
  };
}

export function RegistryProvider({ children }: { children: React.ReactNode }) {
  const [registry, setRegistryState] = useState<RegistryId>("isometric");
  const [projects, setProjects] = useState<RegistryProject[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [connection, setConnection] = useState<RegistryConnectionState>({ kind: "idle" });
  const [selectedProjectId, setSelectedProjectIdState] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setRegistryState(readStoredRegistry());
    setSelectedProjectIdState(readStoredProjectId());
    setHydrated(true);
  }, []);

  const setRegistry = useCallback((id: RegistryId) => {
    const manifest = getRegistryManifest(id);
    if (!manifest.enabled) return;
    setRegistryState(id);
    setSelectedProjectIdState(null);
    setConnection({ kind: "idle" });
    try {
      localStorage.setItem(REGISTRY_STORAGE_KEY, id);
      localStorage.removeItem(REGISTRY_PROJECT_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const setSelectedProjectId = useCallback((id: string | null) => {
    setSelectedProjectIdState(id);
    try {
      if (id) localStorage.setItem(REGISTRY_PROJECT_STORAGE_KEY, id);
      else localStorage.removeItem(REGISTRY_PROJECT_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const refreshProjects = useCallback(async () => {
    setProjectsLoading(true);
    setProjectsError(null);
    try {
      if (registry === "puro") {
        setConnection({ kind: "loading" });
        try {
          const statusRes = await getPuroStatus({ live: true });
          setConnection(connectionFromPuroStatus(statusRes?.data));
        } catch (err) {
          setConnection({
            kind: "error",
            message: err instanceof Error ? err.message : "Puro status check failed",
          });
        }
      } else {
        setConnection({ kind: "idle" });
      }

      const adapter = getRegistryAdapter(registry);
      const list = await adapter.listProjects();
      setProjects(list);
      if (registry === "puro" && list.length > 0) {
        setConnection((prev) =>
          prev.kind === "integrated"
            ? prev
            : {
                kind: "integrated",
                facilityCount: list.length,
                message: `Connected to Puro.earth — ${list.length} facilit${
                  list.length === 1 ? "y" : "ies"
                } visible.`,
              },
        );
      }
    } catch (err) {
      setProjects([]);
      setProjectsError(err instanceof Error ? err.message : "Failed to load registry projects");
    } finally {
      setProjectsLoading(false);
    }
  }, [registry]);

  useEffect(() => {
    if (!hydrated) return;
    void refreshProjects();
  }, [hydrated, refreshProjects]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  const value = useMemo<RegistryContextValue>(
    () => ({
      registry,
      setRegistry,
      manifest: getRegistryManifest(registry),
      manifests: listRegistryManifests(),
      projects,
      projectsLoading,
      projectsError,
      connection,
      refreshProjects,
      selectedProjectId,
      setSelectedProjectId,
      selectedProject,
    }),
    [
      registry,
      setRegistry,
      projects,
      projectsLoading,
      projectsError,
      connection,
      refreshProjects,
      selectedProjectId,
      setSelectedProjectId,
      selectedProject,
    ],
  );

  return <RegistryContext.Provider value={value}>{children}</RegistryContext.Provider>;
}

export function useRegistry() {
  const ctx = useContext(RegistryContext);
  if (!ctx) {
    throw new Error("useRegistry must be used within RegistryProvider");
  }
  return ctx;
}

/** Safe for components that may render outside provider (returns isometric defaults). */
export function useRegistryOptional(): RegistryContextValue | null {
  return useContext(RegistryContext);
}
