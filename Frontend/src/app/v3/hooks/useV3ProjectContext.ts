"use client";

import { useCallback, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { ImportedProject } from "../types/v3";

const STORAGE_KEY = "isometricProjectId";

export interface V3ProjectContext {
  isometricProjectId: string | null;
  localProjectId: string | null;
  projectName: string;
  isLoading: boolean;
  setProject: (id: string) => void;
}

export function useV3ProjectContext(
  projects: ImportedProject[],
  projectsLoading: boolean,
): V3ProjectContext {
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlProjectId = searchParams.get("project");

  const resolvedProjectId = useMemo(() => {
    if (urlProjectId) return urlProjectId;
    if (typeof window === "undefined") return null;
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored || null;
  }, [urlProjectId]);

  const activeProject = useMemo(
    () => projects.find((p) => p.isometricProjectId === resolvedProjectId) ?? null,
    [projects, resolvedProjectId],
  );

  const setProject = useCallback(
    (id: string) => {
      if (typeof window !== "undefined") {
        localStorage.setItem(STORAGE_KEY, id);
      }
      const params = new URLSearchParams(searchParams.toString());
      params.set("project", id);
      params.set("registry", "isometric");
      router.replace(`/v3?${params.toString()}`);
    },
    [router, searchParams],
  );

  return {
    isometricProjectId: activeProject?.isometricProjectId ?? resolvedProjectId,
    localProjectId: activeProject?.localProjectId ?? null,
    projectName: activeProject?.name ?? "",
    isLoading: projectsLoading,
    setProject,
  };
}
