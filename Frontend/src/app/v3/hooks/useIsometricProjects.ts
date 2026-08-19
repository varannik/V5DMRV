"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getIsometricCertifyProjects,
  getIsometricProjectMappings,
} from "@/app/services/api/isometricAPI";
import { getTenantId } from "@/app/utils/localStorage";
import type { ImportedProject } from "../types/v3";

interface UseIsometricProjectsResult {
  projects: ImportedProject[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

function parseCertifyProjects(res: unknown): Record<string, unknown>[] {
  if (!res || typeof res !== "object") return [];
  const root = res as Record<string, unknown>;
  const data = root.data;
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === "object") {
    const inner = data as Record<string, unknown>;
    if (Array.isArray(inner.nodes)) return inner.nodes as Record<string, unknown>[];
  }
  if (Array.isArray(root.nodes)) return root.nodes as Record<string, unknown>[];
  return [];
}

function projectFromCertifyNode(
  node: Record<string, unknown>,
  mapping?: Record<string, unknown>,
): ImportedProject {
  const isoId = String(node.id || "");
  return {
    isometricProjectId: isoId,
    name: String(
      node.name ||
        mapping?.isometric_project_name ||
        mapping?.local_project_name ||
        isoId,
    ),
    status: String(node.status || mapping?.status || ""),
    localProjectId: mapping?.local_project_id
      ? String(mapping.local_project_id)
      : undefined,
    pathway: String(node.pathway || mapping?.pathway || ""),
  };
}

function projectsFromMappings(
  mappings: Record<string, unknown>[],
): ImportedProject[] {
  const seen = new Set<string>();
  const projects: ImportedProject[] = [];

  for (const mapping of mappings) {
    const isoId = mapping.isometric_project_id;
    if (!isoId || typeof isoId !== "string" || seen.has(isoId)) continue;
    seen.add(isoId);
    projects.push({
      isometricProjectId: isoId,
      name: String(
        mapping.isometric_project_name ||
          mapping.local_project_name ||
          mapping.name ||
          isoId,
      ),
      status: mapping.status ? String(mapping.status) : undefined,
      localProjectId: mapping.local_project_id
        ? String(mapping.local_project_id)
        : undefined,
      pathway: mapping.pathway ? String(mapping.pathway) : undefined,
    });
  }

  return projects.sort((a, b) => a.name.localeCompare(b.name));
}

export function useIsometricProjects(): UseIsometricProjectsResult {
  const [projects, setProjects] = useState<ImportedProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const tenantId = getTenantId() || "default";
      const [mappingsRes, certifyRes] = await Promise.all([
        getIsometricProjectMappings(tenantId).catch(() => null),
        getIsometricCertifyProjects({ first: 50 }).catch(() => null),
      ]);

      const mappings: Record<string, unknown>[] =
        mappingsRes?.success && Array.isArray(mappingsRes.data)
          ? mappingsRes.data
          : [];

      const mappingByIsoId = new Map<string, Record<string, unknown>>();
      for (const mapping of mappings) {
        const isoId = mapping.isometric_project_id;
        if (isoId) mappingByIsoId.set(String(isoId), mapping);
      }

      const certifyNodes = parseCertifyProjects(certifyRes);

      if (certifyNodes.length > 0) {
        const merged = certifyNodes
          .filter((node) => node.id)
          .map((node) =>
            projectFromCertifyNode(node, mappingByIsoId.get(String(node.id))),
          )
          .sort((a, b) => a.name.localeCompare(b.name));
        setProjects(merged);
        return;
      }

      // Certify list empty or unavailable — fall back to local mappings.
      const fromMappings = projectsFromMappings(mappings);
      if (fromMappings.length > 0) {
        setProjects(fromMappings);
        return;
      }

      if (!certifyRes?.success && mappings.length === 0) {
        setError("Could not load projects from Isometric.");
      }
      setProjects([]);
    } catch (err) {
      console.error("Failed to fetch Isometric projects:", err);
      setError("Could not load Isometric projects.");
      setProjects([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { projects, loading, error, refresh };
}
